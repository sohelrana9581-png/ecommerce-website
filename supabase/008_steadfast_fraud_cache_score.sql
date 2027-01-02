alter table public.steadfast_fraud_cache
  add column if not exists cancelled_rate numeric,
  add column if not exists parcel_volume text,
  add column if not exists total_reports integer;
