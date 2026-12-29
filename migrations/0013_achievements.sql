-- Everything unlocked, once. Progress itself is always worked out from the real data, so past activity counts.
-- id: 'sessions' (a badge, tier 1-3), 'level' (tier = level), 'week:2026-12-28:w2' (a finished challenge, tier 1),
-- 'good:2026-12-21' (a finished week under budget, tier 0: budgets change, so this can't be worked out later),
-- 'pick:2026-12-28:w2' (a challenge chosen for that week, tier 0: fixed once chosen).
create table achievements (
  user_id text not null references "user"(id) on delete cascade,
  id text not null,
  tier integer not null,
  unlocked_at integer not null default (unixepoch()),
  seen integer not null default 0,
  primary key (user_id, id, tier)
);
