alter table nutrition_targets add column goal text not null default 'lean_bulk' check (goal in ('lean_bulk','recomp','maintain','cut'));
alter table nutrition_targets add column maintenance_cal integer not null default 2950;
alter table nutrition_targets add column last_adjust_week text;
