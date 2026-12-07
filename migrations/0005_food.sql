create table nutrition_targets (
  user_id text primary key references "user"(id) on delete cascade,
  cal integer not null,
  protein integer not null,
  fat integer not null,
  carbs integer not null
);
create table foods (
  id integer primary key autoincrement,
  user_id text not null references "user"(id) on delete cascade,
  name text not null,
  serving text not null,
  cal real not null,
  protein real not null,
  fat real not null,
  carbs real not null,
  price_cents integer not null default 0,
  archived integer not null default 0,
  created_at integer not null default (unixepoch())
);
create table plan_items (
  id integer primary key autoincrement,
  user_id text not null references "user"(id) on delete cascade,
  date text not null,
  meal text not null check (meal in ('breakfast','lunch','snack','dinner','late')),
  food_id integer not null references foods(id),
  servings real not null check (servings > 0),
  paid_by text not null default 'family' check (paid_by in ('me','family')),
  logged integer not null default 0,
  created_at integer not null default (unixepoch())
);
create index plan_items_user_date_idx on plan_items (user_id, date);
