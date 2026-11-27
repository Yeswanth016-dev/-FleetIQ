-- FleetIQ Multi-City Schema Migration (Non-destructive & Idempotent)
-- Run in Supabase SQL Editor after 0001_init.sql.

-- 1. Cities table
create table if not exists cities (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade default auth.uid(),
  city_name text not null,
  state text not null,
  country text not null default 'India',
  latitude numeric not null check (latitude between -90 and 90),
  longitude numeric not null check (longitude between -180 and 180),
  timezone text not null default 'Asia/Kolkata',
  description text,
  is_active boolean not null default true,
  is_demo boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (user_id, city_name, state)
);

-- 2. Depots table (each depot belongs to a city and user)
create table if not exists depots (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade default auth.uid(),
  city_id uuid not null references cities(id) on delete cascade,
  name text not null,
  address text,
  latitude numeric not null check (latitude between -90 and 90),
  longitude numeric not null check (longitude between -180 and 180),
  is_active boolean not null default true,
  is_demo boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (user_id, city_id, name)
);

-- 3. Connect operational tables to cities & depots (nullable first for safe backfill, RESTRICT delete on city)
alter table vehicles
  add column if not exists city_id uuid references cities(id) on delete restrict,
  add column if not exists depot_id uuid references depots(id) on delete set null;

alter table drivers
  add column if not exists city_id uuid references cities(id) on delete restrict;

alter table deliveries
  add column if not exists city_id uuid references cities(id) on delete restrict;

alter table optimization_runs
  add column if not exists city_id uuid references cities(id) on delete set null;

-- 4. Indexes for multi-city queries
create index if not exists idx_cities_user_active on cities(user_id, is_active);
create index if not exists idx_depots_user_city on depots(user_id, city_id);
create index if not exists idx_vehicles_user_city on vehicles(user_id, city_id);
create index if not exists idx_drivers_user_city on drivers(user_id, city_id);
create index if not exists idx_deliveries_user_city on deliveries(user_id, city_id);
create index if not exists idx_runs_user_city on optimization_runs(user_id, city_id, created_at desc);

-- 5. Updated_at triggers & RLS policies on new tables
do $$
begin
  if not exists (select 1 from pg_trigger where tgname = 'trg_cities_updated') then
    create trigger trg_cities_updated before update on cities for each row execute function set_updated_at();
  end if;
  if not exists (select 1 from pg_trigger where tgname = 'trg_depots_updated') then
    create trigger trg_depots_updated before update on depots for each row execute function set_updated_at();
  end if;
end $$;

alter table cities enable row level security;
alter table depots enable row level security;

do $$
begin
  if not exists (select 1 from pg_policies where tablename = 'cities' and policyname = 'cities_own') then
    create policy "cities_own" on cities for all to authenticated
      using (user_id = auth.uid()) with check (user_id = auth.uid());
  end if;
  if not exists (select 1 from pg_policies where tablename = 'depots' and policyname = 'depots_own') then
    create policy "depots_own" on depots for all to authenticated
      using (user_id = auth.uid()) with check (user_id = auth.uid());
  end if;
end $$;

-- 6. Strengthen cross-tenant & cross-city integrity
create or replace function check_same_owner() returns trigger language plpgsql as $$
declare
  v_city uuid;
  d_city uuid;
  dep_city uuid;
begin
  if tg_table_name = 'depots' then
    if not exists (select 1 from cities where id = new.city_id and user_id = new.user_id) then
      raise exception 'city belongs to another user';
    end if;
  elsif tg_table_name = 'vehicles' then
    if new.city_id is not null and not exists (select 1 from cities where id = new.city_id and user_id = new.user_id) then
      raise exception 'city belongs to another user';
    end if;
    if new.depot_id is not null then
      select city_id into dep_city from depots where id = new.depot_id and user_id = new.user_id;
      if dep_city is null then
        raise exception 'depot belongs to another user';
      end if;
      if new.city_id is not null and dep_city <> new.city_id then
        raise exception 'depot belongs to a different city';
      end if;
    end if;
  elsif tg_table_name = 'drivers' then
    if new.city_id is not null and not exists (select 1 from cities where id = new.city_id and user_id = new.user_id) then
      raise exception 'city belongs to another user';
    end if;
    if new.assigned_vehicle_id is not null then
      select city_id into v_city from vehicles where id = new.assigned_vehicle_id and user_id = new.user_id;
      if not found then
        raise exception 'vehicle belongs to another user';
      end if;
      if new.city_id is not null and v_city is not null and new.city_id <> v_city then
        raise exception 'cannot assign driver to a vehicle in a different city';
      end if;
    end if;
  elsif tg_table_name = 'deliveries' then
    if new.city_id is not null and not exists (select 1 from cities where id = new.city_id and user_id = new.user_id) then
      raise exception 'city belongs to another user';
    end if;
    if new.assigned_vehicle_id is not null then
      select city_id into v_city from vehicles where id = new.assigned_vehicle_id and user_id = new.user_id;
      if not found then
        raise exception 'vehicle belongs to another user';
      end if;
      if new.city_id is not null and v_city is not null and new.city_id <> v_city then
        raise exception 'assigned vehicle belongs to a different city';
      end if;
    end if;
    if new.assigned_driver_id is not null then
      select city_id into d_city from drivers where id = new.assigned_driver_id and user_id = new.user_id;
      if not found then
        raise exception 'driver belongs to another user';
      end if;
      if new.city_id is not null and d_city is not null and new.city_id <> d_city then
        raise exception 'assigned driver belongs to a different city';
      end if;
    end if;
  elsif tg_table_name = 'optimization_runs' then
    if new.city_id is not null and not exists (select 1 from cities where id = new.city_id and user_id = new.user_id) then
      raise exception 'city belongs to another user';
    end if;
  end if;
  return new;
end $$;

do $$
begin
  if not exists (select 1 from pg_trigger where tgname = 'trg_depots_owner') then
    create trigger trg_depots_owner before insert or update on depots for each row execute function check_same_owner();
  end if;
  if not exists (select 1 from pg_trigger where tgname = 'trg_vehicles_owner') then
    create trigger trg_vehicles_owner before insert or update on vehicles for each row execute function check_same_owner();
  end if;
  if not exists (select 1 from pg_trigger where tgname = 'trg_runs_owner') then
    create trigger trg_runs_owner before insert or update on optimization_runs for each row execute function check_same_owner();
  end if;
end $$;

-- 7. Non-destructive backfill: preserve existing Hyderabad records under each user's Hyderabad city
do $$
declare
  u record;
  hyd_id uuid;
  v record;
  dep_id uuid;
begin
  for u in (
    select distinct user_id from vehicles where city_id is null
    union
    select distinct user_id from drivers where city_id is null
    union
    select distinct user_id from deliveries where city_id is null
  ) loop
    insert into cities(user_id, city_name, state, country, latitude, longitude, timezone, description, is_active, is_demo)
    values (
      u.user_id, 'Hyderabad', 'Telangana', 'India', 17.4126, 78.4482, 'Asia/Kolkata',
      'Primary Telangana logistics and urban delivery corridor.', true, false
    )
    on conflict (user_id, city_name, state) do nothing;

    select id into hyd_id from cities
    where user_id = u.user_id and city_name = 'Hyderabad' and state = 'Telangana'
    limit 1;

    update vehicles set city_id = hyd_id where user_id = u.user_id and city_id is null;
    update drivers set city_id = hyd_id where user_id = u.user_id and city_id is null;
    update deliveries set city_id = hyd_id where user_id = u.user_id and city_id is null;

    for v in (
      select distinct round(depot_lat::numeric, 4) as lat, round(depot_lng::numeric, 4) as lng
      from vehicles where user_id = u.user_id and city_id = hyd_id and depot_id is null
    ) loop
      insert into depots(user_id, city_id, name, address, latitude, longitude, is_active, is_demo)
      values (
        u.user_id, hyd_id,
        'Hyderabad Hub (' || v.lat::text || ', ' || v.lng::text || ')',
        'Hyderabad Operational Hub',
        v.lat, v.lng, true, false
      )
      on conflict (user_id, city_id, name) do nothing;

      select id into dep_id from depots
      where user_id = u.user_id and city_id = hyd_id
        and round(latitude::numeric, 4) = v.lat and round(longitude::numeric, 4) = v.lng
      limit 1;

      update vehicles set depot_id = dep_id
      where user_id = u.user_id and city_id = hyd_id and depot_id is null
        and round(depot_lat::numeric, 4) = v.lat and round(depot_lng::numeric, 4) = v.lng;
    end loop;
  end loop;
end $$;
