create table weights (
  id integer primary key autoincrement,
  user_id text not null references "user"(id) on delete cascade,
  date text not null,
  weight_kg real not null check (weight_kg > 0),
  created_at integer not null default (unixepoch()),
  unique (user_id, date)
);
