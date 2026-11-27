-- FleetIQ schema. Run in Supabase SQL editor or via `supabase db push`.
create extension if not exists "pgcrypto";

create or replace function set_updated_at() returns trigger language plpgsql as $$
begin new.updated_at = now(); return new; end $$;

create table profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  full_name text, role text not null default 'admin' check (role in ('admin','dispatcher','viewer')),
  created_at timestamptz not null default now(), updated_at timestamptz not null default now());

create table vehicles (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade default auth.uid(),
  registration_number text not null, name text not null,
  vehicle_type text not null check (vehicle_type in ('Bike','Van','Mini Truck','Truck')),
  capacity_kg numeric not null check (capacity_kg > 0),
  fuel_type text not null check (fuel_type in ('Petrol','Diesel','CNG','Electric')),
  fuel_efficiency_kmpl numeric not null check (fuel_efficiency_kmpl > 0),
  status text not null default 'Available' check (status in ('Available','On Route','Maintenance','Broken Down')),
  depot_lat numeric not null check (depot_lat between -90 and 90),
  depot_lng numeric not null check (depot_lng between -180 and 180),
  is_demo boolean not null default false,
  created_at timestamptz not null default now(), updated_at timestamptz not null default now(),
  unique (user_id, registration_number));

create table drivers (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade default auth.uid(),
  full_name text not null, phone text not null, email text,
  license_number text not null,
  assigned_vehicle_id uuid references vehicles(id) on delete set null,
  availability text not null default 'Available' check (availability in ('Available','On Duty','Off Duty','On Leave')),
  is_demo boolean not null default false,
  created_at timestamptz not null default now(), updated_at timestamptz not null default now(),
  unique (user_id, license_number));
-- one driver per vehicle (a vehicle cannot have two drivers assigned)
create unique index drivers_one_per_vehicle on drivers(assigned_vehicle_id) where assigned_vehicle_id is not null;

create table deliveries (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade default auth.uid(),
  reference text not null,
  pickup_location text not null, pickup_lat numeric not null check (pickup_lat between -90 and 90),
  pickup_lng numeric not null check (pickup_lng between -180 and 180),
  destination text not null, dest_lat numeric not null check (dest_lat between -90 and 90),
  dest_lng numeric not null check (dest_lng between -180 and 180),
  weight_kg numeric not null check (weight_kg > 0),
  priority text not null default 'Medium' check (priority in ('High','Medium','Low')),
  deadline timestamptz,
  assigned_vehicle_id uuid references vehicles(id) on delete set null,
  assigned_driver_id uuid references drivers(id) on delete set null,
  status text not null default 'Pending' check (status in ('Pending','Assigned','In Transit','Completed','Cancelled')),
  completed_at timestamptz, is_demo boolean not null default false,
  created_at timestamptz not null default now(), updated_at timestamptz not null default now(),
  unique (user_id, reference));

create table optimization_runs (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade default auth.uid(),
  kind text not null check (kind in ('allocation','routing','quantum','reoptimize')),
  is_simulation boolean not null default false,
  input jsonb not null, result jsonb not null,
  total_distance_km numeric, baseline_distance_km numeric, runtime_s numeric,
  created_at timestamptz not null default now(), updated_at timestamptz not null default now());

create table routes (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade default auth.uid(),
  run_id uuid not null references optimization_runs(id) on delete cascade,
  vehicle_id uuid references vehicles(id) on delete set null,
  distance_km numeric not null, duration_min integer, fuel_liters numeric, cost numeric,
  geometry jsonb, created_at timestamptz not null default now(), updated_at timestamptz not null default now());

create table route_stops (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade default auth.uid(),
  route_id uuid not null references routes(id) on delete cascade,
  delivery_id uuid references deliveries(id) on delete set null,
  sequence integer not null check (sequence > 0), arrival_minute integer,
  created_at timestamptz not null default now(), updated_at timestamptz not null default now(),
  unique (route_id, sequence));

create table vehicle_assignments (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade default auth.uid(),
  run_id uuid references optimization_runs(id) on delete cascade,
  vehicle_id uuid not null references vehicles(id) on delete cascade,
  driver_id uuid references drivers(id) on delete set null,
  delivery_id uuid not null references deliveries(id) on delete cascade,
  created_at timestamptz not null default now(), updated_at timestamptz not null default now());

create table app_settings (
  user_id uuid primary key references auth.users(id) on delete cascade default auth.uid(),
  fuel_price_per_liter numeric not null default 100 check (fuel_price_per_liter > 0),
  avg_speed_kmph numeric not null default 30 check (avg_speed_kmph > 0),
  service_minutes integer not null default 10 check (service_minutes >= 0),
  currency text not null default 'INR',
  created_at timestamptz not null default now(), updated_at timestamptz not null default now());

create index on vehicles(user_id, status); create index on drivers(user_id, availability);
create index on deliveries(user_id, status); create index on deliveries(user_id, priority);
create index on deliveries(assigned_vehicle_id); create index on optimization_runs(user_id, created_at desc);
create index on routes(run_id); create index on route_stops(route_id); create index on vehicle_assignments(run_id);

-- updated_at triggers + RLS on every table
do $$ declare t text; begin
  foreach t in array array['profiles','vehicles','drivers','deliveries','optimization_runs','routes','route_stops','vehicle_assignments','app_settings'] loop
    execute format('create trigger trg_%1$s_updated before update on %1$s for each row execute function set_updated_at()', t);
    execute format('alter table %I enable row level security', t);
  end loop;
  foreach t in array array['vehicles','drivers','deliveries','optimization_runs','routes','route_stops','vehicle_assignments','app_settings'] loop
    execute format('create policy "%1$s_own" on %1$s for all to authenticated using (user_id = auth.uid()) with check (user_id = auth.uid())', t);
  end loop;
end $$;
create policy "profiles_own" on profiles for all to authenticated using (id = auth.uid()) with check (id = auth.uid());

-- cross-tenant integrity: referenced vehicle/driver must belong to the same user
create or replace function check_same_owner() returns trigger language plpgsql as $$
begin
  if tg_table_name = 'deliveries' then
    if new.assigned_vehicle_id is not null and not exists (select 1 from vehicles where id = new.assigned_vehicle_id and user_id = new.user_id) then
      raise exception 'vehicle belongs to another user'; end if;
    if new.assigned_driver_id is not null and not exists (select 1 from drivers where id = new.assigned_driver_id and user_id = new.user_id) then
      raise exception 'driver belongs to another user'; end if;
  elsif tg_table_name = 'drivers' then
    if new.assigned_vehicle_id is not null and not exists (select 1 from vehicles where id = new.assigned_vehicle_id and user_id = new.user_id) then
      raise exception 'vehicle belongs to another user'; end if;
  end if; return new; end $$;
create trigger trg_deliveries_owner before insert or update on deliveries for each row execute function check_same_owner();
create trigger trg_drivers_owner before insert or update on drivers for each row execute function check_same_owner();

-- auto-create profile + default settings on signup
create or replace function handle_new_user() returns trigger language plpgsql security definer set search_path = public as $$
begin
  insert into profiles(id, full_name) values (new.id, coalesce(new.raw_user_meta_data->>'full_name', new.email));
  insert into app_settings(user_id) values (new.id);
  return new; end $$;
create trigger on_auth_user_created after insert on auth.users for each row execute function handle_new_user();
