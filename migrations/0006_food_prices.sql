create table food_prices (
  id integer primary key autoincrement,
  user_id text not null references "user"(id) on delete cascade,
  food_id integer not null references foods(id) on delete cascade,
  price_cents integer not null,
  date text not null,
  unique (food_id, date)
);
create index food_prices_user_food_date_idx on food_prices (user_id, food_id, date);
insert into food_prices (user_id, food_id, price_cents, date) select user_id, id, price_cents, '2000-01-01' from foods;
