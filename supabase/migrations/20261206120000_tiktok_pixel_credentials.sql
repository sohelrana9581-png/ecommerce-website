-- TikTok Pixel / Events API credentials are encrypted in Supabase Vault.
-- The Edge Function accesses these RPCs with the service role only.

create or replace function public.get_tiktok_pixel_credentials_internal()
returns jsonb
language plpgsql
security definer
set search_path = public
as $function$
declare v_secret text;
begin
  select decrypted_secret into v_secret
  from vault.decrypted_secrets
  where name = 'easyshop_tiktok_pixel_credentials'
  limit 1;
  if v_secret is null then return null; end if;
  return v_secret::jsonb;
end;
$function$;

create or replace function public.save_tiktok_pixel_credentials_internal(p_pixel_id text, p_access_token text)
returns boolean
language plpgsql
security definer
set search_path = public
as $function$
declare v_id uuid;
begin
  if coalesce(trim(p_pixel_id),'') = '' or coalesce(trim(p_access_token),'') = '' then
    raise exception 'TikTok Pixel ID and access token are required';
  end if;
  select id into v_id from vault.secrets
  where name = 'easyshop_tiktok_pixel_credentials'
  limit 1;
  if v_id is null then
    perform vault.create_secret(
      jsonb_build_object('pixel_id',trim(p_pixel_id),'access_token',trim(p_access_token))::text,
      'easyshop_tiktok_pixel_credentials',
      'Easy Shop TikTok Pixel and Events API credentials'
    );
  else
    perform vault.update_secret(
      v_id,
      jsonb_build_object('pixel_id',trim(p_pixel_id),'access_token',trim(p_access_token))::text,
      'easyshop_tiktok_pixel_credentials',
      'Easy Shop TikTok Pixel and Events API credentials'
    );
  end if;
  return true;
end;
$function$;

revoke all on function public.get_tiktok_pixel_credentials_internal() from public, anon, authenticated;
revoke all on function public.save_tiktok_pixel_credentials_internal(text,text) from public, anon, authenticated;
grant execute on function public.get_tiktok_pixel_credentials_internal() to service_role;
grant execute on function public.save_tiktok_pixel_credentials_internal(text,text) to service_role;
