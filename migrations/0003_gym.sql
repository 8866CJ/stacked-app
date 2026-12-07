create table prefs (
  user_id text primary key references "user"(id) on delete cascade,
  unit text not null default 'lb' check (unit in ('lb','kg'))
);
create table workouts (
  id integer primary key autoincrement,
  user_id text not null references "user"(id) on delete cascade,
  template text not null check (template in ('A','B')),
  date text not null,
  finished integer not null default 0,
  created_at integer not null default (unixepoch())
);
create index workouts_user_finished_idx on workouts (user_id, finished, id);
create table sets (
  id integer primary key autoincrement,
  user_id text not null references "user"(id) on delete cascade,
  workout_id integer not null references workouts(id) on delete cascade,
  exercise text not null,
  set_no integer not null,
  weight_kg real not null,
  reps integer not null,
  created_at integer not null default (unixepoch()),
  unique (workout_id, exercise, set_no)
);
create index sets_user_exercise_idx on sets (user_id, exercise);
