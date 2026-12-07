create table money_prefs (
  user_id text primary key references "user"(id) on delete cascade,
  savings_pct integer not null default 20 check (savings_pct between 0 and 90),
  pay_weeks integer not null default 2 check (pay_weeks between 1 and 4)
);
create table checkins (
  id integer primary key autoincrement,
  user_id text not null references "user"(id) on delete cascade,
  date text not null,
  paycheck_cents integer not null check (paycheck_cents >= 0),
  balance_cents integer not null,
  income_tx_id integer references transactions(id) on delete set null,
  savings_tx_id integer references transactions(id) on delete set null,
  adjust_tx_id integer references transactions(id) on delete set null,
  prev_budget_json text,
  last_tx_id integer not null default 0,
  created_at integer not null default (unixepoch())
);
create index checkins_user_idx on checkins (user_id, id);
