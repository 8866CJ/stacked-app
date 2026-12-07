# Stacked

Budgeting + fitness app for a high school student on a tight budget: a weekly budget tracker, a beginner gym program with automatic progression, a weight log, and a cheap meal planner, all in one installable web app.

Live: https://stacked.colbyjohnson.me

## Features

- **Money** – log income and expenses, weekly budget (Mon–Sun) with rollover both ways, spending by category, 8-week chart
- **Gym** – full-body A/B program, workout logger, automatic progression and deloads, PR tracking, rest timer
- **Progress** – daily weigh-ins with a 7-day average and trend chart
- **Food** – approved-foods library, daily meal planner, macros vs targets, cost per meal, grocery list, price history
- **Home** – today at a glance; installs to the iPhone home screen as a PWA

## Stack

React + Vite + Tailwind/shadcn on Cloudflare Workers (static assets + Hono API), D1 database, Better Auth.

## Run locally

```sh
npm install
cp .dev.vars.example .dev.vars   # set BETTER_AUTH_SECRET (openssl rand -base64 32)
npx wrangler d1 migrations apply stacked --local
npm run dev
```

Logic checks: `node worker/budget.check.ts`, `node worker/program.check.ts`, `node worker/food.check.ts`, `node src/progress/trend.check.ts`.

Exercise data by [RepDB](https://repdb.co) (repdb.co). It isn't in this repo (license); run `npm run import-exercises` to load it into D1.

Pushing to `main` builds, applies D1 migrations and deploys via Workers Builds.
