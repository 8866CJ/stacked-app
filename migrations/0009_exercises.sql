-- RepDB exercise data (license: in-app use only, never committed). Filled by `npm run import-exercises`.
-- slots = ",squat,leg_press," program slots this row is the default or a swap candidate for.
create table exercises (
  id text primary key,
  name text not null,
  primary_muscles text not null,
  secondary_muscles text not null,
  equipment text not null,
  category text,
  difficulty text,
  variation_group text,
  instructions text not null,
  tips text not null,
  image_start text,
  image_peak text,
  slots text not null default ''
);
create table program_swaps (
  user_id text not null references "user"(id) on delete cascade,
  slot text not null,
  exercise_id text not null references exercises(id),
  primary key (user_id, slot)
);
