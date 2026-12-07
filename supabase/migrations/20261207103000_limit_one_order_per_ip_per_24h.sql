create schema if not exists private;

create table if not exists private.order_ip_rate_limits (
  ip_hash text primary key,
  last_order_at timestamptz not null default now()
);

alter table private.order_ip_rate_limits enable row level security;
revoke all on schema private from public, anon, authenticated;
revoke all on table private.order_ip_rate_limits from public, anon, authenticated;

create or replace function private.enforce_one_order_per_ip_24h()
returns trigger
language plpgsql
security definer
set search_path = pg_catalog, private
as $$
declare
  v_role text;
  v_headers jsonb;
  v_ip text;
  v_ip_hash text;
  v_last_order_at timestamptz;
begin
  v_role := coalesce(
    nullif(current_setting('request.jwt.claim.role', true), ''),
    nullif((nullif(current_setting('request.jwt.claims', true), '')::jsonb)->>'role', ''),
    nullif(current_setting('role', true), '')
  );

  if v_role <> 'anon' then
    return new;
  end if;

  v_headers := coalesce(nullif(current_setting('request.headers', true), '')::jsonb, '{}'::jsonb);
  v_ip := coalesce(
    nullif(btrim(v_headers->>'cf-connecting-ip'), ''),
    nullif(btrim(split_part(coalesce(v_headers->>'x-forwarded-for', ''), ',', 1)), ''),
    nullif(btrim(v_headers->>'x-real-ip'), '')
  );

  if v_ip is null then
    raise exception 'আপনার IP ঠিকানা যাচাই করা যাচ্ছে না। অনুগ্রহ করে কিছুক্ষণ পর আবার চেষ্টা করুন।';
  end if;

  begin
    v_ip := host(v_ip::inet);
  exception when others then
    raise exception 'আপনার IP ঠিকানা যাচাই করা যাচ্ছে না। অনুগ্রহ করে আবার চেষ্টা করুন।';
  end;

  v_ip_hash := md5(v_ip);
  perform pg_advisory_xact_lock(hashtext(v_ip_hash)::bigint);

  select last_order_at into v_last_order_at
  from private.order_ip_rate_limits
  where ip_hash = v_ip_hash;

  if v_last_order_at is not null and v_last_order_at > now() - interval '24 hours' then
    raise exception 'একই IP ঠিকানা থেকে ২৪ ঘণ্টার মধ্যে একবারই অর্ডার করা যাবে।';
  end if;

  insert into private.order_ip_rate_limits (ip_hash, last_order_at)
  values (v_ip_hash, now())
  on conflict (ip_hash) do update set last_order_at = excluded.last_order_at;

  return new;
end;
$$;

revoke all on function private.enforce_one_order_per_ip_24h() from public, anon, authenticated;

drop trigger if exists trg_one_order_per_ip_24h on public.orders;
create trigger trg_one_order_per_ip_24h
before insert on public.orders
for each row
execute function private.enforce_one_order_per_ip_24h();
