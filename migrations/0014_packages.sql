-- What was bought for a week, in servings, so leftovers carry over. out = 1: "we're out", nothing left when that week starts.
create table grocery_buys (
  user_id text not null references "user"(id) on delete cascade,
  food_id integer not null references foods(id) on delete cascade,
  list_from text not null,
  servings real not null default 0,
  out integer not null default 0,
  primary key (user_id, food_id, list_from)
);
-- grocery_checks is no longer used; kept so no old ticks are deleted
-- CJ's own choices; without them the baseline in worker/packs.ts is used
alter table foods add column store_pinned integer not null default 0;
alter table foods add column pack_cents integer;
-- Baseline prices per serving (worker/packs.ts, looked up 2026-12-29). Prices CJ changed himself are left alone.
update food_prices set price_cents = 75 where date = '2000-01-01' and food_id in (select id from foods where name = 'Chicken breast' and not exists (select 1 from food_prices p where p.food_id = foods.id and p.date > '2000-01-01'));
update foods set price_cents = 75, store = 'costco' where name = 'Chicken breast' and not exists (select 1 from food_prices p where p.food_id = foods.id and p.date > '2000-01-01');
update food_prices set price_cents = 82 where date = '2000-01-01' and food_id in (select id from foods where name = 'Chicken thighs (boneless)' and not exists (select 1 from food_prices p where p.food_id = foods.id and p.date > '2000-01-01'));
update foods set price_cents = 82, store = 'costco' where name = 'Chicken thighs (boneless)' and not exists (select 1 from food_prices p where p.food_id = foods.id and p.date > '2000-01-01');
update food_prices set price_cents = 85 where date = '2000-01-01' and food_id in (select id from foods where name = 'Chicken nuggets (frozen)' and not exists (select 1 from food_prices p where p.food_id = foods.id and p.date > '2000-01-01'));
update foods set price_cents = 85, store = 'publix' where name = 'Chicken nuggets (frozen)' and not exists (select 1 from food_prices p where p.food_id = foods.id and p.date > '2000-01-01');
update food_prices set price_cents = 15 where date = '2000-01-01' and food_id in (select id from foods where name = 'Egg' and not exists (select 1 from food_prices p where p.food_id = foods.id and p.date > '2000-01-01'));
update foods set price_cents = 15, store = 'costco' where name = 'Egg' and not exists (select 1 from food_prices p where p.food_id = foods.id and p.date > '2000-01-01');
update food_prices set price_cents = 139 where date = '2000-01-01' and food_id in (select id from foods where name = 'Ground beef 85/15' and not exists (select 1 from food_prices p where p.food_id = foods.id and p.date > '2000-01-01'));
update foods set price_cents = 139, store = 'costco' where name = 'Ground beef 85/15' and not exists (select 1 from food_prices p where p.food_id = foods.id and p.date > '2000-01-01');
update food_prices set price_cents = 29 where date = '2000-01-01' and food_id in (select id from foods where name = 'Hamburger bun' and not exists (select 1 from food_prices p where p.food_id = foods.id and p.date > '2000-01-01'));
update foods set price_cents = 29, store = 'publix' where name = 'Hamburger bun' and not exists (select 1 from food_prices p where p.food_id = foods.id and p.date > '2000-01-01');
update food_prices set price_cents = 13 where date = '2000-01-01' and food_id in (select id from foods where name = 'White rice' and not exists (select 1 from food_prices p where p.food_id = foods.id and p.date > '2000-01-01'));
update foods set price_cents = 13, store = 'publix' where name = 'White rice' and not exists (select 1 from food_prices p where p.food_id = foods.id and p.date > '2000-01-01');
update food_prices set price_cents = 16 where date = '2000-01-01' and food_id in (select id from foods where name = 'Pasta' and not exists (select 1 from food_prices p where p.food_id = foods.id and p.date > '2000-01-01'));
update foods set price_cents = 16, store = 'publix' where name = 'Pasta' and not exists (select 1 from food_prices p where p.food_id = foods.id and p.date > '2000-01-01');
update food_prices set price_cents = 14 where date = '2000-01-01' and food_id in (select id from foods where name = 'Bread' and not exists (select 1 from food_prices p where p.food_id = foods.id and p.date > '2000-01-01'));
update foods set price_cents = 14, store = 'publix' where name = 'Bread' and not exists (select 1 from food_prices p where p.food_id = foods.id and p.date > '2000-01-01');
update food_prices set price_cents = 62 where date = '2000-01-01' and food_id in (select id from foods where name = 'Bagel' and not exists (select 1 from food_prices p where p.food_id = foods.id and p.date > '2000-01-01'));
update foods set price_cents = 62, store = 'costco' where name = 'Bagel' and not exists (select 1 from food_prices p where p.food_id = foods.id and p.date > '2000-01-01');
update food_prices set price_cents = 19 where date = '2000-01-01' and food_id in (select id from foods where name = 'Flour tortilla' and not exists (select 1 from food_prices p where p.food_id = foods.id and p.date > '2000-01-01'));
update foods set price_cents = 19, store = 'costco' where name = 'Flour tortilla' and not exists (select 1 from food_prices p where p.food_id = foods.id and p.date > '2000-01-01');
update food_prices set price_cents = 31 where date = '2000-01-01' and food_id in (select id from foods where name = 'Potato' and not exists (select 1 from food_prices p where p.food_id = foods.id and p.date > '2000-01-01'));
update foods set price_cents = 31, store = 'costco' where name = 'Potato' and not exists (select 1 from food_prices p where p.food_id = foods.id and p.date > '2000-01-01');
update food_prices set price_cents = 24 where date = '2000-01-01' and food_id in (select id from foods where name = 'Fries (frozen)' and not exists (select 1 from food_prices p where p.food_id = foods.id and p.date > '2000-01-01'));
update foods set price_cents = 24, store = 'costco' where name = 'Fries (frozen)' and not exists (select 1 from food_prices p where p.food_id = foods.id and p.date > '2000-01-01');
update food_prices set price_cents = 18 where date = '2000-01-01' and food_id in (select id from foods where name = 'Milk 2%' and not exists (select 1 from food_prices p where p.food_id = foods.id and p.date > '2000-01-01'));
update foods set price_cents = 18, store = 'costco' where name = 'Milk 2%' and not exists (select 1 from food_prices p where p.food_id = foods.id and p.date > '2000-01-01');
update food_prices set price_cents = 14 where date = '2000-01-01' and food_id in (select id from foods where name = 'Peanut butter' and not exists (select 1 from food_prices p where p.food_id = foods.id and p.date > '2000-01-01'));
update foods set price_cents = 14, store = 'publix' where name = 'Peanut butter' and not exists (select 1 from food_prices p where p.food_id = foods.id and p.date > '2000-01-01');
update food_prices set price_cents = 115 where date = '2000-01-01' and food_id in (select id from foods where name = 'Protein bar' and not exists (select 1 from food_prices p where p.food_id = foods.id and p.date > '2000-01-01'));
update foods set price_cents = 115, store = 'costco' where name = 'Protein bar' and not exists (select 1 from food_prices p where p.food_id = foods.id and p.date > '2000-01-01');
update food_prices set price_cents = 31 where date = '2000-01-01' and food_id in (select id from foods where name = 'Granola bar' and not exists (select 1 from food_prices p where p.food_id = foods.id and p.date > '2000-01-01'));
update foods set price_cents = 31, store = 'costco' where name = 'Granola bar' and not exists (select 1 from food_prices p where p.food_id = foods.id and p.date > '2000-01-01');
update food_prices set price_cents = 63 where date = '2000-01-01' and food_id in (select id from foods where name = 'Broccoli' and not exists (select 1 from food_prices p where p.food_id = foods.id and p.date > '2000-01-01'));
update foods set price_cents = 63, store = 'publix' where name = 'Broccoli' and not exists (select 1 from food_prices p where p.food_id = foods.id and p.date > '2000-01-01');
update food_prices set price_cents = 83 where date = '2000-01-01' and food_id in (select id from foods where name = 'Side salad' and not exists (select 1 from food_prices p where p.food_id = foods.id and p.date > '2000-01-01'));
update foods set price_cents = 83, store = 'costco' where name = 'Side salad' and not exists (select 1 from food_prices p where p.food_id = foods.id and p.date > '2000-01-01');
update food_prices set price_cents = 55 where date = '2000-01-01' and food_id in (select id from foods where name = 'Apple' and not exists (select 1 from food_prices p where p.food_id = foods.id and p.date > '2000-01-01'));
update foods set price_cents = 55, store = 'costco' where name = 'Apple' and not exists (select 1 from food_prices p where p.food_id = foods.id and p.date > '2000-01-01');
update food_prices set price_cents = 78 where date = '2000-01-01' and food_id in (select id from foods where name = 'Green grapes' and not exists (select 1 from food_prices p where p.food_id = foods.id and p.date > '2000-01-01'));
update foods set price_cents = 78, store = 'costco' where name = 'Green grapes' and not exists (select 1 from food_prices p where p.food_id = foods.id and p.date > '2000-01-01');
update food_prices set price_cents = 75 where date = '2000-01-01' and food_id in (select id from foods where name = 'Precooked bacon' and not exists (select 1 from food_prices p where p.food_id = foods.id and p.date > '2000-01-01'));
update foods set price_cents = 75, store = 'costco' where name = 'Precooked bacon' and not exists (select 1 from food_prices p where p.food_id = foods.id and p.date > '2000-01-01');
update food_prices set price_cents = 22 where date = '2000-01-01' and food_id in (select id from foods where name = 'Bacon crumbles' and not exists (select 1 from food_prices p where p.food_id = foods.id and p.date > '2000-01-01'));
update foods set price_cents = 22, store = 'costco' where name = 'Bacon crumbles' and not exists (select 1 from food_prices p where p.food_id = foods.id and p.date > '2000-01-01');
update food_prices set price_cents = 30 where date = '2000-01-01' and food_id in (select id from foods where name = 'White cheddar' and not exists (select 1 from food_prices p where p.food_id = foods.id and p.date > '2000-01-01'));
update foods set price_cents = 30, store = 'costco' where name = 'White cheddar' and not exists (select 1 from food_prices p where p.food_id = foods.id and p.date > '2000-01-01');
update food_prices set price_cents = 17 where date = '2000-01-01' and food_id in (select id from foods where name = 'Shredded Mexican cheese' and not exists (select 1 from food_prices p where p.food_id = foods.id and p.date > '2000-01-01'));
update foods set price_cents = 17, store = 'costco' where name = 'Shredded Mexican cheese' and not exists (select 1 from food_prices p where p.food_id = foods.id and p.date > '2000-01-01');
