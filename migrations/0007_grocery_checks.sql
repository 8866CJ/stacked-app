create table grocery_checks (
  user_id text not null references "user"(id) on delete cascade,
  list_from text not null,
  food_id integer not null references foods(id) on delete cascade,
  primary key (user_id, list_from, food_id)
);
