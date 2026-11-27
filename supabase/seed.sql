-- ============ MULTI-CITY DEMO DATA (is_demo = true). Simulated Hyderabad & Visakhapatnam scenarios. ============
-- Usage (while signed in, e.g. via the app's "Load Hyderabad & Vizag Demo Data" button, which calls this RPC):
--   select seed_demo_data();
-- Idempotent: removes ONLY the caller's previous demo rows (is_demo = true) first. Preserves all user-created records.
create or replace function seed_demo_data() returns void language plpgsql security invoker as $$
declare
  uid uuid := auth.uid();
  i int;
  idx int;
  vid uuid;
  hyd_city_id uuid;
  viz_city_id uuid;
  hyd_depots uuid[] := array[]::uuid[];
  viz_depots uuid[] := array[]::uuid[];
  dep_id uuid;

  -- Hyderabad Depots (4 hubs)
  hyd_dep_names text[] := array[
    'Central Warehouse (Nampally)', 'HITEC City West Hub',
    'Uppal Industrial East Hub', 'Kukatpally North Logistics Park'
  ];
  hyd_dep_lat numeric[] := array[17.3850, 17.4450, 17.3450, 17.4948];
  hyd_dep_lng numeric[] := array[78.4867, 78.4067, 78.5567, 78.3996];

  -- Hyderabad Fleet (10 vehicles, 10 drivers, 30 deliveries)
  v_names text[] := array[
    'Tata Ace Gold', 'Mahindra Bolero Pickup', 'Ashok Leyland Dost', 'Eicher Pro 2049',
    'Maruti Super Carry', 'Tata 407 City', 'Honda Activa Cargo', 'TVS XL Cargo',
    'Tata Intra V30', 'Mahindra Jeeto Plus'
  ];
  v_types text[] := array['Mini Truck','Van','Mini Truck','Truck','Van','Truck','Bike','Bike','Van','Mini Truck'];
  v_cap numeric[] := array[750, 1000, 1250, 3000, 650, 2500, 40, 35, 1100, 700];
  v_fuel text[] := array['Diesel','Diesel','Diesel','Diesel','CNG','Diesel','Petrol','Petrol','Diesel','CNG'];
  v_eff numeric[] := array[20, 15, 13, 9, 22, 10, 45, 50, 14, 24];
  v_stat text[] := array[
    'Available','Available','Available','Available','Available',
    'Available','Available','Available','Maintenance','Broken Down'
  ];
  v_depot_idx int[] := array[1, 2, 3, 1, 2, 3, 1, 4, 2, 3];
  d_names text[] := array[
    'Ravi Kumar','Srinivas Reddy','Mohammed Imran','Anil Varma','Suresh Babu',
    'Venkatesh Goud','Naveen Yadav','Prakash Rao','Sai Teja','Karthik Naidu'
  ];
  areas text[] := array[
    'Gachibowli Financial District','Madhapur Cyber Towers','Kukatpally Housing Board',
    'Secunderabad Clock Tower','Uppal Ring Road','LB Nagar Cross Roads',
    'Banjara Hills Road No. 12','Begumpet Airport Hub','Dilsukhnagar Metro',
    'Miyapur X Roads','Charminar Old City','Mehdipatnam Rythu Bazaar',
    'Hitec City Mindspace','Kondapur Botanical Garden','Ameerpet Metro Interchange'
  ];
  area_lat numeric[] := array[
    17.4401, 17.4483, 17.4849, 17.4399, 17.4058,
    17.3457, 17.4156, 17.4436, 17.3688, 17.4969,
    17.3616, 17.3950, 17.4435, 17.4622, 17.4375
  ];
  area_lng numeric[] := array[
    78.3489, 78.3915, 78.4138, 78.4983, 78.5591,
    78.5522, 78.4347, 78.4611, 78.5247, 78.3614,
    78.4747, 78.4395, 78.3772, 78.3568, 78.4482
  ];

  -- Visakhapatnam (Vizag) Depots (3 hubs)
  viz_dep_names text[] := array[
    'Vizag Port & Gajuwaka Logistics Hub',
    'Maddilapalem & MVP City Hub',
    'Madhurawada IT Corridor Hub'
  ];
  viz_dep_lat numeric[] := array[17.6889, 17.7412, 17.8104];
  viz_dep_lng numeric[] := array[83.2087, 83.3323, 83.3562];

  -- Visakhapatnam Fleet (6 vehicles, 6 drivers, 15 deliveries)
  viz_v_names text[] := array[
    'Vizag Tata Ace EV', 'Coastal Bolero Pickup', 'AP31 Dost Express',
    'Steel City Eicher 2049', 'MVP Super Carry CNG', 'Rushikonda Activa Cargo'
  ];
  viz_v_types text[] := array['Mini Truck', 'Van', 'Mini Truck', 'Truck', 'Van', 'Bike'];
  viz_v_cap numeric[] := array[750, 1000, 1250, 2800, 650, 45];
  viz_v_fuel text[] := array['Electric', 'Diesel', 'Diesel', 'Diesel', 'CNG', 'Petrol'];
  viz_v_eff numeric[] := array[25, 15, 14, 9.5, 22, 46];
  viz_v_stat text[] := array['Available', 'Available', 'Available', 'Available', 'Maintenance', 'Broken Down'];
  viz_depot_idx int[] := array[1, 2, 1, 3, 2, 3];
  viz_d_names text[] := array[
    'Satya Narayana', 'Bala Krishna', 'Harish Varma', 'Kiran Kumar', 'Ramesh Babu', 'Chaitanya Raju'
  ];
  viz_areas text[] := array[
    'Gajuwaka Industrial Estate', 'NAD X Roads Junction', 'Dwaraka Nagar Bus Complex',
    'MVP Colony Sector 4', 'RK Beach Road', 'Madhurawada IT SEZ',
    'Rushikonda Beach Hub', 'Pendurthi Market Yard', 'Seethammadhara North',
    'Siripuram Junction', 'Gopalapatnam Depot', 'Simhachalam Foothills',
    'Scindia Naval Dockyard', 'Anakapalle NH16 Corridor', 'Bheemili Coastal Road'
  ];
  viz_area_lat numeric[] := array[
    17.6904, 17.7445, 17.7289, 17.7442, 17.7143,
    17.8129, 17.7825, 17.7985, 17.7420, 17.7215,
    17.7495, 17.7663, 17.6852, 17.6896, 17.8902
  ];
  viz_area_lng numeric[] := array[
    83.2096, 83.2314, 83.3065, 83.3372, 83.3236,
    83.3568, 83.3852, 83.2099, 83.3144, 83.3168,
    83.2250, 83.2504, 83.2681, 83.0038, 83.4526
  ];

  pr text[] := array['High','Medium','Low'];
begin
  if uid is null then
    raise exception 'must be signed in';
  end if;

  -- Clean up ONLY previous demo records for this user (never deletes user-created records)
  delete from optimization_runs where user_id = uid and (input->>'is_demo')::boolean is true;
  delete from optimization_runs where user_id = uid and (input->>'demo')::boolean is true;
  delete from deliveries where user_id = uid and is_demo;
  delete from drivers where user_id = uid and is_demo;
  delete from vehicles where user_id = uid and is_demo;
  delete from depots where user_id = uid and is_demo;
  delete from cities where user_id = uid and is_demo;

  -- 1. Ensure Hyderabad City exists
  select id into hyd_city_id from cities
  where user_id = uid and lower(city_name) = 'hyderabad' and lower(state) = 'telangana'
  limit 1;

  if hyd_city_id is null then
    insert into cities(user_id, city_name, state, country, latitude, longitude, timezone, description, is_active, is_demo)
    values (
      uid, 'Hyderabad', 'Telangana', 'India', 17.4126, 78.4482, 'Asia/Kolkata',
      'Primary Telangana logistics hub covering Nampally, HITEC City, Uppal, and Kukatpally.', true, true
    )
    returning id into hyd_city_id;
  end if;

  -- Hyderabad Depots
  for i in 1..4 loop
    select id into dep_id from depots
    where user_id = uid and city_id = hyd_city_id and name = hyd_dep_names[i]
    limit 1;
    if dep_id is null then
      insert into depots(user_id, city_id, name, address, latitude, longitude, is_active, is_demo)
      values (uid, hyd_city_id, hyd_dep_names[i], hyd_dep_names[i] || ', Hyderabad', hyd_dep_lat[i], hyd_dep_lng[i], true, true)
      returning id into dep_id;
    end if;
    hyd_depots := array_append(hyd_depots, dep_id);
  end loop;

  -- Hyderabad Vehicles & Drivers
  for i in 1..10 loop
    insert into vehicles(
      user_id, city_id, depot_id, registration_number, name, vehicle_type, capacity_kg,
      fuel_type, fuel_efficiency_kmpl, status, depot_lat, depot_lng, is_demo
    )
    values (
      uid, hyd_city_id, hyd_depots[v_depot_idx[i]],
      'DEMO-TS09-' || lpad(i::text, 4, '0'),
      '[DEMO] ' || v_names[i],
      v_types[i], v_cap[i], v_fuel[i], v_eff[i], v_stat[i],
      hyd_dep_lat[v_depot_idx[i]], hyd_dep_lng[v_depot_idx[i]], true
    )
    returning id into vid;

    insert into drivers(
      user_id, city_id, full_name, phone, email, license_number,
      assigned_vehicle_id, availability, is_demo
    )
    values (
      uid, hyd_city_id,
      '[DEMO] ' || d_names[i],
      '+9198765' || lpad((43210 + i)::text, 5, '0'),
      'demo.hyd.driver' || i || '@fleetiq.in',
      'DEMO-TS-LIC-' || lpad(i::text, 5, '0'),
      vid, case when i = 10 then 'Off Duty' else 'Available' end, true
    );
  end loop;

  -- Hyderabad Deliveries (30 drops)
  for i in 1..30 loop
    idx := 1 + ((i - 1) % 15);
    insert into deliveries(
      user_id, city_id, reference, pickup_location, pickup_lat, pickup_lng,
      destination, dest_lat, dest_lng, weight_kg, priority, deadline, status, is_demo
    )
    values (
      uid, hyd_city_id,
      'DEMO-HYD-' || lpad(i::text, 3, '0'),
      'Central Warehouse, Nampally, Hyderabad', 17.3850, 78.4867,
      '[DEMO] ' || areas[idx] || ' #' || i,
      round((area_lat[idx] + (case when i > 15 then 0.0045 else -0.0025 end) * cos(i))::numeric, 5),
      round((area_lng[idx] + (case when i > 15 then 0.0045 else -0.0025 end) * sin(i))::numeric, 5),
      round((18 + (i * 37 % 210))::numeric, 1),
      pr[1 + (i % 3)],
      now() + ((2 + i % 8) || ' hours')::interval,
      case when i <= 3 then 'Completed' when i <= 5 then 'In Transit' else 'Pending' end,
      true
    );
  end loop;

  -- 2. Ensure Visakhapatnam (Vizag) City exists
  select id into viz_city_id from cities
  where user_id = uid and lower(city_name) = 'visakhapatnam' and lower(state) = 'andhra pradesh'
  limit 1;

  if viz_city_id is null then
    insert into cities(user_id, city_name, state, country, latitude, longitude, timezone, description, is_active, is_demo)
    values (
      uid, 'Visakhapatnam', 'Andhra Pradesh', 'India', 17.6868, 83.2185, 'Asia/Kolkata',
      'Coastal Andhra Pradesh port & industrial fleet hub covering Gajuwaka, MVP Colony, and Madhurawada.', true, true
    )
    returning id into viz_city_id;
  end if;

  -- Vizag Depots
  for i in 1..3 loop
    select id into dep_id from depots
    where user_id = uid and city_id = viz_city_id and name = viz_dep_names[i]
    limit 1;
    if dep_id is null then
      insert into depots(user_id, city_id, name, address, latitude, longitude, is_active, is_demo)
      values (uid, viz_city_id, viz_dep_names[i], viz_dep_names[i] || ', Visakhapatnam', viz_dep_lat[i], viz_dep_lng[i], true, true)
      returning id into dep_id;
    end if;
    viz_depots := array_append(viz_depots, dep_id);
  end loop;

  -- Vizag Vehicles & Drivers (6 vehicles, 6 drivers)
  for i in 1..6 loop
    insert into vehicles(
      user_id, city_id, depot_id, registration_number, name, vehicle_type, capacity_kg,
      fuel_type, fuel_efficiency_kmpl, status, depot_lat, depot_lng, is_demo
    )
    values (
      uid, viz_city_id, viz_depots[viz_depot_idx[i]],
      'DEMO-AP31-' || lpad(i::text, 4, '0'),
      '[DEMO] ' || viz_v_names[i],
      viz_v_types[i], viz_v_cap[i], viz_v_fuel[i], viz_v_eff[i], viz_v_stat[i],
      viz_dep_lat[viz_depot_idx[i]], viz_dep_lng[viz_depot_idx[i]], true
    )
    returning id into vid;

    insert into drivers(
      user_id, city_id, full_name, phone, email, license_number,
      assigned_vehicle_id, availability, is_demo
    )
    values (
      uid, viz_city_id,
      '[DEMO] ' || viz_d_names[i],
      '+9198480' || lpad((11200 + i)::text, 5, '0'),
      'demo.viz.driver' || i || '@fleetiq.in',
      'DEMO-AP-LIC-' || lpad(i::text, 5, '0'),
      vid, case when i = 6 then 'Off Duty' else 'Available' end, true
    );
  end loop;

  -- Vizag Deliveries (15 drops)
  for i in 1..15 loop
    insert into deliveries(
      user_id, city_id, reference, pickup_location, pickup_lat, pickup_lng,
      destination, dest_lat, dest_lng, weight_kg, priority, deadline, status, is_demo
    )
    values (
      uid, viz_city_id,
      'DEMO-VIZ-' || lpad(i::text, 3, '0'),
      'Vizag Port & Gajuwaka Logistics Hub, Visakhapatnam', 17.6889, 83.2087,
      '[DEMO] ' || viz_areas[i],
      viz_area_lat[i], viz_area_lng[i],
      round((22 + (i * 31 % 190))::numeric, 1),
      pr[1 + (i % 3)],
      now() + ((2 + i % 7) || ' hours')::interval,
      case when i <= 2 then 'Completed' when i = 3 then 'In Transit' else 'Pending' end,
      true
    );
  end loop;
end $$;
