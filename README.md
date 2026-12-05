# Taskboard

A fullstack task and issue tracker: projects, members, tasks with status/priority/assignee, comments, search and server-side pagination.

**Live demo:** https://taskboard-web-one.vercel.app
**API health check:** https://taskboard-fullstack-mgbu.vercel.app/health
**Demo login:** `member@demo.dev` / `password123` (or `admin@demo.dev` for the admin role)

The API runs on free hosting, so the first request after a quiet period can take a few seconds. See [Run locally](#run-locally) or [Deploy (free)](#deploy-free).

Built as a portfolio project to show production-minded fullstack work, not just CRUD screens.

| Layer | Stack |
|---|---|
| Frontend | Angular 21 (standalone, signals, zoneless), TypeScript, reactive forms, lazy-loaded routes |
| Backend | Node.js, Express, TypeScript, zod |
| Data | PostgreSQL, Prisma (schema + migrations) |
| Quality | Vitest + Supertest integration tests against a real PostgreSQL, GitHub Actions CI |
| Ops | Structured JSON logs (GCP-compatible `severity`), request IDs, health check, graceful shutdown, Vercel + Neon deploy |

## Features

- Register / sign in (JWT), roles `ADMIN` and `MEMBER`
- Projects with members; only owner or admin can manage a project
- Tasks: create, edit, change status, assign (only to project members), delete
- Comments per task
- Search (debounced), status filter, server-side pagination
- Loading, empty and error states in the UI

## Technical decisions

**Authentication and authorization**
- Passwords hashed with bcrypt; login returns the same error for unknown email and wrong password (no user enumeration); rate limit on auth endpoints.
- Public registration always creates `MEMBER`; a test proves a client cannot send `role: "ADMIN"`.
- Authorization lives in one place (`api/src/access.ts`). Resources a user cannot access return **404, not 403**, so project IDs cannot be probed.
- Assignee must belong to the project, enforced on the server.

**Validation and errors**
- Every request body, query and param is validated with zod at the boundary (`validate()` middleware); page size is capped.
- One error format and one central error handler. Unknown errors become a generic 500 and are logged with the request ID; internals are never returned.

**Database**
- Relational model with join table `ProjectMember` and cascading deletes.
- Composite index `Task(projectId, status, createdAt)` matches the board's main query (filter by project and status, newest first); `Comment(taskId, createdAt)` and `Task(assigneeId)` cover the other lookups.
- List and count run in one transaction; the browser never receives an unbounded list.
- Schema changes go through Prisma Migrate (`api/prisma/migrations`), applied automatically on deploy.

**Observability**
- JSON logs with a `severity` field so Google Cloud Logging parses levels. Each request has an `x-request-id` (returned in the response header) so a QA report can be traced to log lines.
- Authorization headers are redacted. Found during development: the default request logger wrote the full JWT to the logs, fixed with `redact` and compact serializers.

**Frontend**
- Signals for state; HTTP interceptor adds the token and signs the user out on 401; route guard protects pages.
- API errors are converted to readable messages in one function.
- Runtime `config.js` holds the API URL, so one build runs in any environment.

**Trade-offs and what I would do next**
- The JWT is stored in `localStorage` for simplicity. For stricter security use short-lived access tokens with an httpOnly refresh cookie.
- No refresh token or email verification yet.
- Free-tier hosting sleeps when idle, so the first request can take ~30s.
- Next: Angular component tests and Playwright e2e, optimistic UI updates, activity log.

## Run locally

Requirements: Node 20.19+ (24 recommended). No Docker or PostgreSQL install needed for development.

```bash
# 1. API + database
cd api
npm install
npm run db:local            # starts a local PostgreSQL on :54329 (keep running)
# in another terminal:
export DATABASE_URL=postgresql://postgres:postgres@localhost:54329/taskboard
npx prisma migrate deploy
npm run seed                # demo users + sample project
npm run dev                 # http://localhost:3000

# 2. Web
cd ../web
npm install
npm start                   # http://localhost:4200
```

Demo accounts (seeded): `admin@demo.dev` (ADMIN) and `member@demo.dev` (MEMBER), password `password123`.

## Tests

```bash
cd api && npm test
```

Starts a throwaway PostgreSQL, applies migrations, then covers auth (including generic login errors and no self-assigned admin), authorization (outsider, member, owner, admin), validation, pagination and filtering, and the task lifecycle.

## API overview

| Method | Path | Notes |
|---|---|---|
| POST | `/api/auth/register`, `/api/auth/login` | returns `{ token, user }` |
| GET | `/api/auth/me` | current user |
| GET/POST | `/api/projects` | list mine / create |
| GET/PATCH/DELETE | `/api/projects/:id` | PATCH and DELETE: owner or admin |
| POST | `/api/projects/:id/members` | owner or admin; body `{ email }` |
| GET/POST | `/api/projects/:id/tasks` | `?status=&q=&page=&pageSize=` |
| GET/PATCH/DELETE | `/api/tasks/:id` | members of the project |
| POST | `/api/tasks/:id/comments` | |
| GET | `/health` | checks the database |

## Deploy (free)

Both apps deploy to [Vercel](https://vercel.com) (free Hobby plan) with a [Neon](https://neon.tech) PostgreSQL database.

1. Create a Neon project, then run migrations and seed once from `api/`:
   `DATABASE_URL=<neon url> npx prisma migrate deploy && DATABASE_URL=<neon url> npx prisma db seed`
2. Vercel project **API**: root directory `api`. Env vars: `DATABASE_URL` (Neon pooled URL), `JWT_SECRET` (long random string), `CORS_ORIGIN` (web URL). The Express app runs as one serverless function (`api/api/index.ts`).
3. Vercel project **Web**: root directory `web`, framework preset Angular. Env var: `API_URL` (`https://<api-project>.vercel.app/api`). The build writes it into `config.js`.

Notes: the auth rate limiter keeps its counters in memory, so on serverless the limit applies per instance. For strict limits use a shared store such as Redis. Migrations are run manually, not on every deploy.

## Project structure

```
api/   Express API: src/routes, src/access.ts (authz), src/lib.ts (auth, validation, errors), prisma/, test/
web/   Angular app: src/app/core (api, auth, models), src/app/pages
.github/workflows/ci.yml
```
