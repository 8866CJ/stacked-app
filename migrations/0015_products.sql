-- CJ's own product or price for a food at one store; empty columns fall back to worker/packs.ts
create table food_products (
  user_id text not null references "user"(id) on delete cascade,
  food_id integer not null references foods(id) on delete cascade,
  store text not null check (store in ('costco', 'publix')),
  product text, upc text, size text, servings real,
  price_cents integer, confirmed_on text, -- the day CJ typed the real price; null = still an estimate
  cal real, protein real, fat real, carbs real,
  primary key (user_id, food_id, store)
);
insert into food_products (user_id, food_id, store, price_cents, confirmed_on)
  select user_id, id, store, pack_cents, date('now', '-5 hours') from foods where pack_cents is not null; -- pack_cents is unused from here on

-- What one serving had when it was eaten, so changing a food never changes past days. Null = use the food's current numbers.
alter table plan_items add column cal real;
alter table plan_items add column protein real;
alter table plan_items add column fat real;
alter table plan_items add column carbs real;
update plan_items set (cal, protein, fat, carbs) = (select cal, protein, fat, carbs from foods where id = plan_items.food_id)
  where date < date('now', '-5 hours') or exists (select 1 from meal_checks m where m.user_id = plan_items.user_id and m.date = plan_items.date and m.meal = plan_items.meal);

-- Real products (worker/packs.ts, looked up 2026-12-29). Foods CJ changed himself are left alone.
update foods set cal = 134, protein = 25.2, fat = 2.9, carbs = 0, price_cents = 75, store = 'costco'
  where name = 'Chicken breast' and store_pinned = 0 and cal = 120 and protein = 26 and fat = 1.5 and carbs = 0 and not exists (select 1 from food_prices p where p.food_id = foods.id and p.date > '2000-01-01');
update foods set cal = 136, protein = 22.1, fat = 4.6, carbs = 0, price_cents = 82, store = 'costco'
  where name = 'Chicken thighs (boneless)' and store_pinned = 0 and cal = 160 and protein = 21 and fat = 8 and carbs = 0 and not exists (select 1 from food_prices p where p.food_id = foods.id and p.date > '2000-01-01');
update foods set cal = 270, protein = 14, fat = 17, carbs = 15, price_cents = 85, store = 'publix'
  where name = 'Chicken nuggets (frozen)' and store_pinned = 0 and cal = 230 and protein = 13 and fat = 14 and carbs = 13 and not exists (select 1 from food_prices p where p.food_id = foods.id and p.date > '2000-01-01');
update foods set cal = 70, protein = 6, fat = 5, carbs = 0, price_cents = 15, store = 'costco'
  where name = 'Egg' and store_pinned = 0 and cal = 70 and protein = 6 and fat = 5 and carbs = 0 and not exists (select 1 from food_prices p where p.food_id = foods.id and p.date > '2000-01-01');
update foods set cal = 240, protein = 21, fat = 17, carbs = 0, price_cents = 169, store = 'costco'
  where name = 'Ground beef 85/15' and store_pinned = 0 and cal = 240 and protein = 21 and fat = 17 and carbs = 0 and not exists (select 1 from food_prices p where p.food_id = foods.id and p.date > '2000-01-01');
update foods set cal = 130, protein = 4, fat = 1, carbs = 25, price_cents = 29, store = 'publix'
  where name = 'Hamburger bun' and store_pinned = 0 and cal = 120 and protein = 4 and fat = 2 and carbs = 22 and not exists (select 1 from food_prices p where p.food_id = foods.id and p.date > '2000-01-01');
update foods set cal = 203, protein = 3.8, fat = 0, carbs = 45.6, price_cents = 11, store = 'publix'
  where name = 'White rice' and store_pinned = 0 and cal = 205 and protein = 4 and fat = 0.4 and carbs = 45 and not exists (select 1 from food_prices p where p.food_id = foods.id and p.date > '2000-01-01');
update foods set cal = 210, protein = 7, fat = 1, carbs = 41, price_cents = 16, store = 'publix'
  where name = 'Pasta' and store_pinned = 0 and cal = 200 and protein = 7 and fat = 1 and carbs = 42 and not exists (select 1 from food_prices p where p.food_id = foods.id and p.date > '2000-01-01');
update foods set cal = 65, protein = 2, fat = 0.8, carbs = 12, price_cents = 12, store = 'publix'
  where name = 'Bread' and store_pinned = 0 and cal = 80 and protein = 4 and fat = 1 and carbs = 15 and not exists (select 1 from food_prices p where p.food_id = foods.id and p.date > '2000-01-01');
update foods set cal = 270, protein = 10, fat = 1.5, carbs = 53, price_cents = 62, store = 'costco'
  where name = 'Bagel' and store_pinned = 0 and cal = 270 and protein = 10 and fat = 1.5 and carbs = 53 and not exists (select 1 from food_prices p where p.food_id = foods.id and p.date > '2000-01-01');
update foods set cal = 210, protein = 5, fat = 7, carbs = 32, price_cents = 19, store = 'costco'
  where name = 'Flour tortilla' and store_pinned = 0 and cal = 210 and protein = 5 and fat = 5 and carbs = 36 and not exists (select 1 from food_prices p where p.food_id = foods.id and p.date > '2000-01-01');
update foods set cal = 168, protein = 4.5, fat = 0.2, carbs = 38.6, price_cents = 31, store = 'costco'
  where name = 'Potato' and store_pinned = 0 and cal = 160 and protein = 4 and fat = 0 and carbs = 37 and not exists (select 1 from food_prices p where p.food_id = foods.id and p.date > '2000-01-01');
update foods set cal = 150, protein = 2, fat = 6, carbs = 21, price_cents = 23, store = 'costco'
  where name = 'Fries (frozen)' and store_pinned = 0 and cal = 130 and protein = 2 and fat = 5 and carbs = 20 and not exists (select 1 from food_prices p where p.food_id = foods.id and p.date > '2000-01-01');
update foods set cal = 120, protein = 8, fat = 5, carbs = 12, price_cents = 18, store = 'costco'
  where name = 'Milk 2%' and store_pinned = 0 and cal = 120 and protein = 8 and fat = 5 and carbs = 12 and not exists (select 1 from food_prices p where p.food_id = foods.id and p.date > '2000-01-01');
update foods set cal = 180, protein = 7, fat = 15, carbs = 8, price_cents = 14, store = 'publix'
  where name = 'Peanut butter' and store_pinned = 0 and cal = 190 and protein = 7 and fat = 16 and carbs = 7 and not exists (select 1 from food_prices p where p.food_id = foods.id and p.date > '2000-01-01');
update foods set cal = 190, protein = 21, fat = 7, carbs = 22, price_cents = 115, store = 'costco'
  where name = 'Protein bar' and store_pinned = 0 and cal = 200 and protein = 20 and fat = 7 and carbs = 22 and not exists (select 1 from food_prices p where p.food_id = foods.id and p.date > '2000-01-01');
update foods set cal = 190, protein = 3, fat = 7, carbs = 29, price_cents = 31, store = 'costco'
  where name = 'Granola bar' and store_pinned = 0 and cal = 190 and protein = 4 and fat = 7 and carbs = 29 and not exists (select 1 from food_prices p where p.food_id = foods.id and p.date > '2000-01-01');
update foods set cal = 21, protein = 2.1, fat = 0, carbs = 4.3, price_cents = 63, store = 'publix'
  where name = 'Broccoli' and store_pinned = 0 and cal = 30 and protein = 2.5 and fat = 0.3 and carbs = 6 and not exists (select 1 from food_prices p where p.food_id = foods.id and p.date > '2000-01-01');
update foods set cal = 15, protein = 1, fat = 0, carbs = 3, price_cents = 72, store = 'publix'
  where name = 'Side salad' and store_pinned = 0 and cal = 20 and protein = 1.5 and fat = 0 and carbs = 4 and not exists (select 1 from food_prices p where p.food_id = foods.id and p.date > '2000-01-01');
update foods set cal = 98, protein = 0.4, fat = 0.2, carbs = 23.6, price_cents = 50, store = 'costco'
  where name = 'Apple' and store_pinned = 0 and cal = 95 and protein = 0.5 and fat = 0.3 and carbs = 25 and not exists (select 1 from food_prices p where p.food_id = foods.id and p.date > '2000-01-01');
update foods set cal = 104, protein = 1.1, fat = 0.2, carbs = 27.3, price_cents = 78, store = 'costco'
  where name = 'Green grapes' and store_pinned = 0 and cal = 105 and protein = 1 and fat = 0.2 and carbs = 27 and not exists (select 1 from food_prices p where p.food_id = foods.id and p.date > '2000-01-01');
update foods set cal = 47, protein = 2.7, fat = 4, carbs = 0, price_cents = 124, store = 'publix', store_pinned = 1
  where name = 'Precooked bacon' and store_pinned = 0 and cal = 70 and protein = 5 and fat = 5.5 and carbs = 0 and not exists (select 1 from food_prices p where p.food_id = foods.id and p.date > '2000-01-01');
update foods set cal = 60, protein = 4, fat = 4, carbs = 0, price_cents = 22, store = 'costco'
  where name = 'Bacon crumbles' and store_pinned = 0 and cal = 50 and protein = 6 and fat = 3 and carbs = 0 and not exists (select 1 from food_prices p where p.food_id = foods.id and p.date > '2000-01-01');
update foods set cal = 90, protein = 4.5, fat = 7.5, carbs = 0.8, price_cents = 29, store = 'costco'
  where name = 'White cheddar' and store_pinned = 0 and cal = 80 and protein = 5 and fat = 6.5 and carbs = 0 and not exists (select 1 from food_prices p where p.food_id = foods.id and p.date > '2000-01-01');
update foods set cal = 110, protein = 6, fat = 8, carbs = 1, price_cents = 17, store = 'costco'
  where name = 'Shredded Mexican cheese' and store_pinned = 0 and cal = 110 and protein = 6 and fat = 9 and carbs = 1 and not exists (select 1 from food_prices p where p.food_id = foods.id and p.date > '2000-01-01');
-- the new price counts from today; older days keep theirs
insert into food_prices (user_id, food_id, price_cents, date)
  select f.user_id, f.id, f.price_cents, date('now', '-5 hours') from foods f join food_prices p on p.food_id = f.id and p.date = '2000-01-01'
  where p.price_cents <> f.price_cents and not exists (select 1 from food_prices n where n.food_id = f.id and n.date > '2000-01-01');
update foods set serving = '1 pouch (2 bars)' where name = 'Granola bar' and serving = '1 bar';
