alter table foods add column store text not null default 'publix' check (store in ('costco','publix'));
update foods set store = 'costco' where name in ('Chicken breast', 'Chicken thighs (boneless)', 'Ground beef 85/15', 'Egg', 'White rice', 'Milk 2%', 'Peanut butter', 'Protein bar', 'Granola bar', 'Chicken nuggets (frozen)', 'Fries (frozen)');
insert into foods (user_id, name, serving, cal, protein, fat, carbs, price_cents, store)
  select distinct user_id, 'School lunch (estimate)', '1 tray', 650, 30, 22, 82, 325, 'publix' from foods f
  where not exists (select 1 from foods g where g.user_id = f.user_id and g.name = 'School lunch (estimate)');
insert into food_prices (user_id, food_id, price_cents, date)
  select user_id, id, price_cents, '2000-01-01' from foods
  where name = 'School lunch (estimate)' and not exists (select 1 from food_prices p where p.food_id = foods.id);
alter table plan_items add column recipe text;
