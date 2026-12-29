-- Prices read on 2026-12-29: Costco's own Alpharetta warehouse prices where it shows them, better Publix estimates (worker/packs.ts).
-- Past days and ticked meals keep their numbers, same as freeze() in worker/food.ts.
update plan_items set (cal, protein, fat, carbs) = (select cal, protein, fat, carbs from foods where id = plan_items.food_id)
  where cal is null and (date < date('now', '-5 hours') or exists (select 1 from meal_checks m where m.user_id = plan_items.user_id and m.date = plan_items.date and m.meal = plan_items.meal));
-- CJ's own products keep their own price from now on
update food_products set price_cents = 549 where price_cents is null and store = 'costco' and food_id in (select id from foods where name = 'Apple');
update food_products set price_cents = 499 where price_cents is null and store = 'publix' and food_id in (select id from foods where name = 'Peanut butter');
-- foods CJ hasn't changed or moved
update foods set cal = 134, protein = 25.2, fat = 2.9, carbs = 0, price_cents = 75, store = 'costco'
  where name = 'Chicken breast' and store_pinned = 0 and not exists (select 1 from food_products p where p.food_id = foods.id);
update foods set cal = 136, protein = 22.1, fat = 4.6, carbs = 0, price_cents = 82, store = 'costco'
  where name = 'Chicken thighs (boneless)' and store_pinned = 0 and not exists (select 1 from food_products p where p.food_id = foods.id);
update foods set cal = 160, protein = 16, fat = 7, carbs = 9, price_cents = 85, store = 'costco'
  where name = 'Chicken nuggets (frozen)' and store_pinned = 0 and not exists (select 1 from food_products p where p.food_id = foods.id);
update foods set cal = 70, protein = 6, fat = 5, carbs = 0, price_cents = 15, store = 'costco'
  where name = 'Egg' and store_pinned = 0 and not exists (select 1 from food_products p where p.food_id = foods.id);
update foods set cal = 240, protein = 21, fat = 17, carbs = 0, price_cents = 169, store = 'costco'
  where name = 'Ground beef 85/15' and store_pinned = 0 and not exists (select 1 from food_products p where p.food_id = foods.id);
update foods set cal = 130, protein = 4, fat = 1, carbs = 25, price_cents = 25, store = 'publix'
  where name = 'Hamburger bun' and store_pinned = 0 and not exists (select 1 from food_products p where p.food_id = foods.id);
update foods set cal = 197, protein = 4.4, fat = 0, carbs = 43.8, price_cents = 12, store = 'costco'
  where name = 'White rice' and store_pinned = 0 and not exists (select 1 from food_products p where p.food_id = foods.id);
update foods set cal = 210, protein = 7, fat = 1, carbs = 41, price_cents = 17, store = 'publix'
  where name = 'Pasta' and store_pinned = 0 and not exists (select 1 from food_products p where p.food_id = foods.id);
update foods set cal = 65, protein = 2, fat = 0.8, carbs = 12, price_cents = 12, store = 'publix'
  where name = 'Bread' and store_pinned = 0 and not exists (select 1 from food_products p where p.food_id = foods.id);
update foods set cal = 270, protein = 10, fat = 1.5, carbs = 53, price_cents = 62, store = 'costco'
  where name = 'Bagel' and store_pinned = 0 and not exists (select 1 from food_products p where p.food_id = foods.id);
update foods set cal = 210, protein = 5, fat = 7, carbs = 32, price_cents = 19, store = 'costco'
  where name = 'Flour tortilla' and store_pinned = 0 and not exists (select 1 from food_products p where p.food_id = foods.id);
update foods set cal = 168, protein = 4.5, fat = 0.2, carbs = 38.6, price_cents = 29, store = 'costco'
  where name = 'Potato' and store_pinned = 0 and not exists (select 1 from food_products p where p.food_id = foods.id);
update foods set cal = 150, protein = 2, fat = 6, carbs = 21, price_cents = 25, store = 'costco'
  where name = 'Fries (frozen)' and store_pinned = 0 and not exists (select 1 from food_products p where p.food_id = foods.id);
update foods set cal = 120, protein = 8, fat = 5, carbs = 12, price_cents = 18, store = 'costco'
  where name = 'Milk 2%' and store_pinned = 0 and not exists (select 1 from food_products p where p.food_id = foods.id);
update foods set cal = 180, protein = 7, fat = 15, carbs = 8, price_cents = 14, store = 'publix'
  where name = 'Peanut butter' and store_pinned = 0 and not exists (select 1 from food_products p where p.food_id = foods.id);
update foods set cal = 190, protein = 21, fat = 7, carbs = 22, price_cents = 120, store = 'costco'
  where name = 'Protein bar' and store_pinned = 0 and not exists (select 1 from food_products p where p.food_id = foods.id);
update foods set cal = 190, protein = 3, fat = 7, carbs = 29, price_cents = 31, store = 'costco'
  where name = 'Granola bar' and store_pinned = 0 and not exists (select 1 from food_products p where p.food_id = foods.id);
update foods set cal = 21, protein = 2.1, fat = 0, carbs = 4.3, price_cents = 68, store = 'publix'
  where name = 'Broccoli' and store_pinned = 0 and not exists (select 1 from food_products p where p.food_id = foods.id);
update foods set cal = 15, protein = 1, fat = 0, carbs = 3, price_cents = 87, store = 'publix'
  where name = 'Side salad' and store_pinned = 0 and not exists (select 1 from food_products p where p.food_id = foods.id);
update foods set cal = 98, protein = 0.4, fat = 0.2, carbs = 23.6, price_cents = 53, store = 'costco'
  where name = 'Apple' and store_pinned = 0 and not exists (select 1 from food_products p where p.food_id = foods.id);
update foods set cal = 104, protein = 1.1, fat = 0.2, carbs = 27.3, price_cents = 89, store = 'costco'
  where name = 'Green grapes' and store_pinned = 0 and not exists (select 1 from food_products p where p.food_id = foods.id);
update foods set cal = 47, protein = 2.7, fat = 4, carbs = 0, price_cents = 128, store = 'publix'
  where name = 'Precooked bacon' and store = 'publix' and not exists (select 1 from food_products p where p.food_id = foods.id);
update foods set cal = 60, protein = 4, fat = 4, carbs = 0, price_cents = 22, store = 'costco'
  where name = 'Bacon crumbles' and store_pinned = 0 and not exists (select 1 from food_products p where p.food_id = foods.id);
update foods set cal = 90, protein = 4.5, fat = 7.5, carbs = 0.8, price_cents = 29, store = 'costco'
  where name = 'White cheddar' and store_pinned = 0 and not exists (select 1 from food_products p where p.food_id = foods.id);
update foods set cal = 110, protein = 6, fat = 8, carbs = 1, price_cents = 17, store = 'costco'
  where name = 'Shredded Mexican cheese' and store_pinned = 0 and not exists (select 1 from food_products p where p.food_id = foods.id);
insert into food_prices (user_id, food_id, price_cents, date)
  select user_id, id, price_cents, date('now', '-5 hours') from foods f
  where f.name in ('Chicken breast', 'Chicken thighs (boneless)', 'Chicken nuggets (frozen)', 'Egg', 'Ground beef 85/15', 'Hamburger bun', 'White rice', 'Pasta', 'Bread', 'Bagel', 'Flour tortilla', 'Potato', 'Fries (frozen)', 'Milk 2%', 'Peanut butter', 'Protein bar', 'Granola bar', 'Broccoli', 'Side salad', 'Apple', 'Green grapes', 'Precooked bacon', 'Bacon crumbles', 'White cheddar', 'Shredded Mexican cheese') and f.archived = 0
  and f.price_cents <> coalesce((select p.price_cents from food_prices p where p.food_id = f.id order by p.date desc limit 1), -1)
  on conflict (food_id, date) do update set price_cents = excluded.price_cents;
