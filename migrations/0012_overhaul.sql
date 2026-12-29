-- At-home workouts: a new column instead of a new template value, because rebuilding `workouts` to change its check
-- constraint would cascade-delete `sets`.
alter table workouts add column place text not null default 'gym' check (place in ('gym','home'));
alter table prefs add column home_setup text not null default 'floor' check (home_setup in ('floor','flat','adjustable'));
-- JSON array of recipe ids the weekly plan may use; null = the defaults in worker/recipes.ts
alter table prefs add column usuals text;

create table meal_checks (
  user_id text not null references "user"(id) on delete cascade,
  date text not null,
  meal text not null check (meal in ('breakfast','lunch','snack','dinner','late')),
  created_at integer not null default (unixepoch()),
  primary key (user_id, date, meal)
);

-- One key per user for iPhone Shortcuts / Scriptable. Only the SHA-256 hash is stored.
create table quick_keys (
  user_id text primary key references "user"(id) on delete cascade,
  key_hash text not null unique,
  created_at integer not null default (unixepoch())
);

-- New foods for accounts that were already seeded (new accounts get them from SEED_FOODS).
insert into foods (user_id, name, serving, cal, protein, fat, carbs, price_cents, store)
  select u.user_id, v.* from (select distinct user_id from foods) u
  join (
    select 'Precooked bacon' as name, '2 strips' as serving, 70 as cal, 5 as protein, 5.5 as fat, 0 as carbs, 70 as price_cents, 'publix' as store
    union all select 'Bacon crumbles', '2 tbsp', 50, 6, 3, 0, 35, 'costco'
    union all select 'White cheddar', '1 slice', 80, 5, 6.5, 0, 35, 'publix'
    union all select 'Shredded Mexican cheese', '1/4 cup', 110, 6, 9, 1, 30, 'costco'
    union all select 'Family dinner (estimate)', '1 plate', 800, 40, 32, 88, 0, 'publix'
  ) v
  where not exists (select 1 from foods g where g.user_id = u.user_id and g.name = v.name);
insert into food_prices (user_id, food_id, price_cents, date)
  select user_id, id, price_cents, '2000-01-01' from foods
  where name in ('Precooked bacon', 'Bacon crumbles', 'White cheddar', 'Shredded Mexican cheese', 'Family dinner (estimate)')
  and not exists (select 1 from food_prices p where p.food_id = foods.id);
