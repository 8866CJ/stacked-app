# Stacked

Budgeting + fitness app for a high school student on a tight budget: a weekly budget tracker, a beginner gym program with automatic progression, a weight log, and a cheap meal planner, all in one installable web app.

Live: https://stacked.colbyjohnson.me

## Features

- **Money** – log income and expenses, weekly budget (Mon–Sun) with rollover both ways, spending by category, 8-week chart
- **Workout** – a 20 minute at-home dumbbell routine and a full-body A/B gym program, workout logger, automatic progression and deloads, PR tracking, rest timer
- **Progress** – daily weigh-ins with a 7-day average and trend chart
- **Food** – one-tap weekly meal plan from your usual meals, tick off what you ate, swap any meal, eating-out picks, macros vs targets, cost per meal, grocery list, price history
- **Today** – a checklist of meals, workout and weigh-in; iPhone Shortcuts buttons and a Scriptable widget; installs to the iPhone home screen as a PWA

## Stack

React + Vite + Tailwind/shadcn on Cloudflare Workers (static assets + Hono API), D1 database, Better Auth.

## Run locally

```sh
npm install
cp .dev.vars.example .dev.vars   # set BETTER_AUTH_SECRET (openssl rand -base64 32)
npx wrangler d1 migrations apply stacked --local
npm run dev
```

Logic checks: `node worker/budget.check.ts`, `node worker/program.check.ts`, `node worker/food.check.ts`, `node worker/goals.check.ts`, `node worker/mealplan.check.ts`, `node worker/packs.check.ts`, `node worker/today.check.ts`, `node worker/recipes.check.ts`, `node src/lib/saves.check.ts`, `node src/food/amount.check.ts`, `node src/food/share.check.ts`, `node src/food/off.check.ts`, `node src/progress/trend.check.ts`.

Exercise data by [RepDB](https://repdb.co) (repdb.co). It isn't in this repo (license); run `npm run import-exercises` to load it into D1.

Pushing to `main` builds, applies D1 migrations and deploys via Workers Builds.
