# NCA-AIIO Quiz

An invitation-only practice app for the NVIDIA-Certified Associate: AI Infrastructure and Operations (NCA-AIIO) exam. It uses the questions, answers and explanations of the [NCA-AIIO Master Study Hub](https://nca-aiio.masaril.dev/).

Live at **https://nca-aiio-quiz.masaril.dev**. The full specification is in [`nca-aiio-quiz-requirement.md`](nca-aiio-quiz-requirement.md).

## Features

- **Sign-in:** learners register with an invitation code from the admin, then sign in with a 6-digit code sent by email. No passwords.
- **Mock Exam:** official sets or a Random Mock (19/20/11 questions per domain, unseen questions first), in study mode (untimed) or exam mode (72 s per question, auto-submits at the deadline).
- **Drill:** study mode by domain or objective, for all, unanswered or previously wrong questions.
- **In a session:** flag, pause and resume, show answer (study mode), previous and next, question navigator, cancel, finish.
- **Results:** score, breakdown by topic and sub-topic, wrong and flagged questions to review, and retry wrong, flagged, or both.
- **My Progress:** score and topic trends across sessions, and weakest objectives.
- **Admin:** invitations with a WhatsApp-ready message, users, Markdown or zip question upload ([format](docs/import-format.md)), sets and questions.

## Stack

A single Cloudflare Worker: a [Hono](https://hono.dev) API under `/api`, plus a Preact + Vite SPA served as static assets. It uses D1 (data), R2 (uploaded images), Email Service (login codes), a rate-limit binding, and a cron that closes expired exams.

```
src/worker/   API: auth, quiz sessions, results and progress, admin
src/web/      SPA: pages, components, styles (design tokens from the study hub)
src/shared/   Exam taxonomy and the Markdown import parser, used by both
migrations/   D1 schema (0001) and the seeded question bank (0002)
scripts/seed/ Generates 0002_seed.sql from the study hub's question banks
tests/e2e/    API smoke test and UI screenshot check
```

## Local development

```bash
npm ci
```

Create `.dev.vars`:

```
ADMIN_EMAIL=admin@example.test
OTP_PEPPER=local-dev-pepper
DEV_ECHO_CODES=1
```

`DEV_ECHO_CODES=1` returns login codes in the API response, so no email is needed locally. Never set it in production.

```bash
npm run db:migrate:local
```

```bash
npm run build && npm run dev:worker
```

The app runs at http://127.0.0.1:8787. For frontend hot reload, also run `npm run dev` (Vite proxies `/api` to the Worker).

Tests, with the Worker running:

```bash
node tests/e2e/api-smoke.mjs
```

```bash
node tests/e2e/ui-shots.mjs ./shots
```

## Refreshing the question bank

```bash
npm run seed
```

This rebuilds `migrations/0002_seed.sql` from https://nca-aiio.masaril.dev/quizzes (or a local path passed as an argument). It upserts, so it can be re-run as a new migration without losing learner history.

## Deployment

Cloudflare Workers Builds deploys from GitHub. Build command `npm ci && npm run build`; deploy command `npx wrangler d1 migrations apply DB --remote && npx wrangler deploy`.

Secrets (set once, not in the repo):

- `ADMIN_EMAIL`: the admin's email, registered automatically on first sign-in.
- `OTP_PEPPER`: a long random string used to hash login codes.

Login emails come from `noreply@nca-aiio-quiz.masaril.dev`, an Email Service sending subdomain.

## Disclaimer

Unofficial study material, not affiliated with, sponsored by or endorsed by NVIDIA. NVIDIA product names are trademarks of NVIDIA Corporation.
