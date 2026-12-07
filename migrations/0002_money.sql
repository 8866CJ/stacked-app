create table categories (
  id integer primary key autoincrement,
  user_id text not null references "user"(id) on delete cascade,
  name text not null,
  created_at integer not null default (unixepoch()),
  unique (user_id, name)
);
create table transactions (
  id integer primary key autoincrement,
  user_id text not null references "user"(id) on delete cascade,
  kind text not null check (kind in ('income','expense')),
  amount_cents integer not null check (amount_cents > 0),
  category_id integer references categories(id) on delete set null,
  note text not null default '',
  date text not null,
  created_at integer not null default (unixepoch())
);
create index transactions_user_date_idx on transactions (user_id, date);
create table budget_settings (
  user_id text primary key references "user"(id) on delete cascade,
  weekly_budget_cents integer not null check (weekly_budget_cents >= 0),
  anchor_week text not null,
  anchor_carry_cents integer not null
);
