# NCA-AIIO Quiz

An invitation-only practice app for the **NVIDIA-Certified Associate: AI Infrastructure and Operations (NCA-AIIO)** exam. Learners take timed mock exams and untimed drills. The app then shows where they are weak, by topic and sub-topic, across sessions.

- **Live:** https://nca-aiio-quiz.masaril.dev
- **Question source:** the [NCA-AIIO Master Study Hub](https://nca-aiio.masaril.dev/) ([repo](https://github.com/amiril84/nca-aiio)). It provides 451 questions with answers, per-option notes, explanations and lesson links.
- **Specification:** [`nca-aiio-quiz-requirement.md`](nca-aiio-quiz-requirement.md)

> Unofficial study material, not affiliated with, sponsored by or endorsed by NVIDIA. NVIDIA product names are trademarks of NVIDIA Corporation.

## Contents

1. [What the app does](#what-the-app-does)
2. [Features](#features)
3. [User guide](#user-guide)
4. [Admin guide](#admin-guide)
5. [How scoring works](#how-scoring-works)
6. [Tech stack](#tech-stack)
7. [Architecture](#architecture)
8. [Data model](#data-model)
9. [Project structure](#project-structure)
10. [API reference](#api-reference)
11. [Local development](#local-development)
12. [Testing](#testing)
13. [Deployment](#deployment)
14. [Security and privacy](#security-and-privacy)
15. [Maintenance](#maintenance)

## What the app does

The NCA-AIIO exam has 50 questions in 60 minutes, spread over three domains:

| Domain | Code | Weight | Questions on the exam | Objectives |
|---|---|---|---|---|
| Essential AI Knowledge | EAK | 38% | 19 | 1.1 – 1.8 |
| AI Infrastructure | INF | 40% | 20 | 2.1 – 2.10 |
| AI Operations | OPS | 22% | 11 | 3.1 – 3.4 |

The app turns the study hub's question banks into a personal practice tool:

- **Mock Exams** simulate the real exam: 50 questions, 72 seconds per question (60 minutes in total), and no answers until the end.
- **Drills** focus on chosen domains or objectives. They are untimed, and the answer can be shown at any time.
- **Results and My Progress** show the score and its breakdown by topic (domain) and sub-topic (objective). They also show how each topic trends over time, so learners know what to study next.

Access is by invitation only: the admin creates an invitation code and sends it over WhatsApp. There are no passwords. Every sign-in uses a 6-digit code sent by email.

### Question bank

| Set | Mode | Questions |
|---|---|---|
| Official Mock: NVIDIA course quiz | Mock | 25 |
| Mock exam 1, 2, 3 | Mock | 50 each |
| Mock exam 4 (ChatGPT set), Mock exam 5 (Gemini set) | Mock | 50 each |
| Drill: Essential AI Knowledge | Drill | 64 |
| Drill: AI Infrastructure | Drill | 80 |
| Drill: AI Operations | Drill | 32 |
| **Total** | | **451** (275 mock, 176 drill) |

The bank has four question types:

- single answer;
- multiple answers ("Choose two");
- "best choice";
- scenario cases, where several questions share one scenario.

Admins can add more sets by [uploading Markdown](#uploading-questions).

## Features

### For learners

| Area | What it offers |
|---|---|
| Sign-in | Register with an invitation code, then sign in with a code sent by email. There is no password, and each device stays signed in for 30 days. |
| Mock Exam | Pick an official set or a **Random Mock**: a fresh 50 questions in the 19/20/11 domain split, with questions you haven't seen first. Then choose **Study mode** (untimed, show answer allowed) or **Exam mode** (60-minute timer that auto-submits at zero). |
| Drill | Choose domains, optionally narrow them to objectives, and choose 10, 20 or all questions. Filter to all questions, those not answered yet, or those previously wrong. Drills are always in study mode. |
| In a session | <ul><li>Previous and Next, **Flag**, and a question navigator (all, unanswered, flagged).</li><li>**Show answer** and **Pause** in study mode, plus **Cancel** and **Finish**.</li><li>Answers save as you go, and a session resumes where you left off, on any device.</li><li>Keyboard shortcuts, and swipe on touch screens.</li></ul> |
| Results | <ul><li>Score against the 70% practice target.</li><li>Counts of correct, wrong, unanswered, revealed and flagged questions, plus time used.</li><li>Breakdown by topic and sub-topic, and weak objectives with lesson links.</li><li>Review of wrong, flagged or all questions, with explanations.</li></ul> |
| Retry | **Retry wrong only**, **Retry flagged only** or **Retry wrong + flagged**. Each starts a new study session. |
| My Progress | <ul><li>Score trend and topic trend charts, a sub-topic table, and coverage of the question bank.</li><li>Weakest objectives, with a **Practise these** button.</li><li>Session history.</li><li>Filters for mode, study or exam, and range (last 5, last 10, all).</li></ul> |
| Account | Name, email and theme (system, light, dark), plus **Sign out** and **Sign out everywhere**. |
| Devices | Responsive from iPhone to laptop, in light and dark themes. It can be installed as a home-screen app (PWA). |

### For the admin

| Area | What it offers |
|---|---|
| Invitations | <ul><li>Create single-use codes, valid for 7 days, with a note such as the learner's name.</li><li>Copy a ready-made WhatsApp message, or open it in WhatsApp.</li><li>Filter by active, used, expired and revoked, and revoke unused codes.</li></ul> |
| Users | <ul><li>Search and sort learners.</li><li>See each learner's sessions and the same progress view they see.</li><li>Deactivate or reactivate accounts. Deactivating signs the user out everywhere.</li></ul> |
| Upload | Bulk-import questions from Markdown (or a zip with images) into Mock Exam or Drill. Each import goes through validation, blueprint mapping, a duplicate check and a preview. |
| Sets | Rename, hide or unhide sets, and delete them. A set nobody has used is removed for good. A used set is soft-deleted, so learner history stays intact. |
| Questions | Search and filter the whole bank. Open a question to see its stats (times answered, % correct), and hide or restore it. |
| Upload history | Every import, with its file, destination and counts. |

## User guide

### 1. Join with an invitation

1. Open the link in the admin's WhatsApp message (`/register?code=XXXX-XXXX`). Or go to the site and choose **I have an invitation code**.
2. Enter the invitation code, your name and your email, then select **Continue**.
3. Enter the 6-digit code from the email. It is valid for 10 minutes and allows 5 attempts.

Invitation codes are single use. If yours has expired, ask the admin for a new one.

### 2. Sign in next time

1. Open https://nca-aiio-quiz.masaril.dev and enter your email.
2. Select **Send login code**, then enter the code from the email. It comes from `noreply@nca-aiio-quiz.masaril.dev`; if it doesn't arrive, check your spam folder.
3. You stay signed in on that device as long as you use it at least once every 30 days. If you lose a device, use **Sign out everywhere** on the Account page.

You can request a new code after 60 seconds, up to 5 codes per hour.

### 3. Take a Mock Exam

1. On **Home**, under **Mock Exams**, pick a set or **Random Mock**, then select **Start**.
2. Choose the mode:
   - **Study mode**: untimed. You can show the answer to each question, and you can pause.
   - **Exam mode**: 72 seconds per question (60 minutes for 50). There is no Show answer and no Pause, and the timer keeps running even if you close the app. Warnings appear at 10 minutes and 1 minute, and the exam is submitted automatically at zero.
3. Answer, flag and move between questions, then select **Finish**. Unanswered questions count as wrong.

You can have one session in progress per mock set, plus one Random Mock, one Drill and one Retry. Starting another asks whether to **Resume** or **Discard** the one in progress.

### 4. Practise with a Drill

1. Open **Drill** in the top bar.
2. Choose **Domains** (all three are selected by default) and, if you want, **Objectives**.
3. Under **How many questions**, choose 10, 20 or all available. Under **Which questions**, choose all, not answered yet, or previously wrong.
4. Select **Start drill**. Drills are always untimed study mode.

### 5. During a session

| Control | What it does |
|---|---|
| ◀ / ▶ (Previous / Next) | Move between questions. Next on the last question opens Finish. |
| Flag | Marks the question for review. Flagged questions show in the navigator and on the results page. |
| Questions (navigator) | Jump to any question. You can filter to unanswered or flagged questions. |
| Show answer *(study)* | Reveals the correct answer, the per-option notes, the explanation and the lesson link, and locks the question. Revealing before answering counts as wrong. |
| Pause *(study)* | Saves and returns home. Resume later from **In progress**, on any device; closing the tab works too. |
| Cancel | Deletes the session and its answers, then returns home. |
| Finish | Scores the session and opens the results. |

Keyboard shortcuts, on a laptop or an iPad with a keyboard:

| Key | Action |
|---|---|
| <kbd>1</kbd>–<kbd>8</kbd> | Choose an option |
| <kbd>←</kbd> <kbd>→</kbd> | Previous or next question |
| <kbd>F</kbd> | Flag |
| <kbd>S</kbd> | Show answer (study mode) |

On touch screens, swipe left or right to move between questions.

If the connection drops, your answers wait on the device and are saved once it comes back. "Saved" appears in the header when they are.

### 6. Read your results

- **Score**, compared with the 70% practice target. NVIDIA does not publish the pass mark, so 70% is a target, not the real cut-off.
- **By topic** and **By sub-topic**: correct out of total for each domain and objective, with weak ones in red.
- **Weak in this session**: objectives below 70%, with links to the matching study-hub lessons.
- **Review questions**: tabs for Wrong, Flagged and All, each showing your answer, the correct answer and the explanation.
- **Retry** buttons start a new study session with just those questions.

### 7. Track progress

**My Progress** combines all finished sessions:

- **Score trend** for each session and **Topic trend** for each domain, with the 70% line.
- **Weakest objectives**: those below 70% with at least 3 answers. **Practise these** opens a drill on them.
- **Sub-topics**, **Coverage** (how much of the bank you have answered) and **History**.

Filter by **All / Mock / Drill**, **Study + Exam / Study / Exam**, and **Last 5 / Last 10 / All**.

## Admin guide

The admin account is the email set in the `ADMIN_EMAIL` secret. It needs no invitation: sign in with that email and the account is created on first use. An **Admin** link then appears in the top bar.

### Inviting a learner

1. Go to **Admin → Invitations** and select **New invitation**.
2. Add a note, for example the learner's name (it is used in the greeting), and create the code.
3. Select **Copy message** and paste it into WhatsApp, or select **Open in WhatsApp**. The message contains the code, its expiry date and the registration link.
4. Once the learner registers, the code's status changes from *Active* to *Used*, with their name. Unused codes expire after 7 days, and **Revoke** cancels one early.

### Managing users

- **Admin → Users** lists everyone with their status, number of finished sessions and last activity.
- Open a user to see their sessions and their My Progress view.
- **Deactivate** blocks sign-in and ends all their sessions at once. **Activate** restores access. Their history is kept either way.

### Uploading questions

Questions are uploaded as Markdown, in the Quiz App import template. This is the format the `quiz-pdf-to-markdown` skill produces from exam PDFs. The full format is in [`docs/import-format.md`](docs/import-format.md), and [`/import-sample.md`](https://nca-aiio-quiz.masaril.dev/import-sample.md) is an example to download.

1. Go to **Admin → Upload** and drop a `.md` file, or a `.zip` with the `.md` and an `images/` folder (10 MB at most).
2. **Validation**: errors must be fixed in the file; warnings can be accepted.
3. **Mapping**: map any sections and objectives that don't match the blueprint automatically, for the whole file or per question.
4. **Destination**: choose **Mock Exam** or **Drill**, and the set title. Mock Exam creates a new set, which also joins the Random Mock pool; Drill adds the questions to the drill pool.
5. **Duplicates**: questions whose text matches one already in the bank are listed. Skip them, or import them anyway.
6. Check the **Preview**, then select **Import**. The import is all-or-nothing.

### Managing content

- **Sets**: rename, hide or unhide. Hidden sets disappear from the catalog, Random Mock and Drill, but learners' history stays. **Delete** removes a set nobody has used for good; a used set is soft-deleted instead.
- **Questions**: filter by mode, set, domain, objective, difficulty, type and status. Open a question to see its stats, and hide a faulty one or restore it.
- **Upload history**: what was imported, when, and where.

## How scoring works

| Rule | Detail |
|---|---|
| Correct | All the correct options and no wrong ones. Multi-answer questions get no partial credit. |
| Wrong | Any other selection. Unanswered questions, and questions revealed before answering, also count as wrong. |
| Target | 70% (a practice target). |
| Weak topic | Below 70%, with at least 3 questions answered. |
| Exam timing | Always 72 seconds per question: 60 minutes for 50 questions, 30 minutes for the 25-question official set. Any time limit in an uploaded file is ignored. |
| Random Mock | 19 EAK, 20 INF and 11 OPS questions, drawn from all active mock questions. Questions you haven't seen come first, and scenario cases stay together. |
| Option order | Options are shuffled in each session, unless the question says `shuffle: no`. |
| Answers | The server sends the correct answer only after you reveal it or finish the session. |

## Tech stack

| Layer | Technology |
|---|---|
| Hosting | [Cloudflare Workers](https://developers.cloudflare.com/workers/) with static assets, on the custom domain `nca-aiio-quiz.masaril.dev` |
| API | [Hono](https://hono.dev) on the Worker, in TypeScript |
| Frontend | [Preact](https://preactjs.com) single-page app built with [Vite](https://vite.dev), with no UI framework. Markdown is rendered with [marked](https://marked.js.org) and sanitized. |
| Database | [Cloudflare D1](https://developers.cloudflare.com/d1/) (SQLite), with SQL migrations |
| File storage | [Cloudflare R2](https://developers.cloudflare.com/r2/), for images in uploaded question sets |
| Email | [Cloudflare Email Service](https://developers.cloudflare.com/email-service/) (`send_email` binding), from the sending subdomain `nca-aiio-quiz.masaril.dev` |
| Rate limiting | A Workers rate-limit binding on the sign-in endpoints, plus per-email and per-IP limits kept in D1 |
| Scheduled jobs | A cron trigger every 5 minutes |
| Zip handling | [fflate](https://github.com/101arrowz/fflate) |
| CI/CD | Cloudflare Workers Builds, connected to this GitHub repository |
| Tests | Node scripts run against `wrangler dev`, and [Playwright](https://playwright.dev) for UI checks |
| Design | Design tokens from the NCA-AIIO study hub: Inter and Inter Tight, NVIDIA green `#76b900`, light and dark themes |

## Architecture

Everything runs in one Worker. Requests to `/api/*` and `/media/*` go to the Hono app. Everything else is served from the built SPA, and unknown paths fall back to `index.html`.

```mermaid
flowchart LR
  subgraph Clients
    B["Browser / PWA<br/>iPhone · iPad · laptop"]
  end
  subgraph CF["Cloudflare Worker: nca-aiio-quiz"]
    A["Static assets<br/>Preact SPA"]
    H["Hono API<br/>/api/*"]
    M["/media/*<br/>signed-in only"]
    C["Cron every 5 min"]
  end
  D[("D1<br/>nca-aiio-quiz-db")]
  R[("R2<br/>nca-aiio-quiz-media")]
  E["Email Service<br/>noreply@nca-aiio-quiz.masaril.dev"]
  W["WhatsApp<br/>sent by the admin"]

  B -->|pages| A
  B -->|JSON + session cookie| H
  B -->|images| M
  H --> D
  H --> E
  H -->|uploads| R
  M --> R
  C --> D
  E -->|login codes| B
  H -. invitation message .-> W
  W -. code .-> B
```

### Sign-in flow

```mermaid
sequenceDiagram
  actor U as Learner
  participant App as SPA
  participant API as Worker API
  participant DB as D1
  participant Mail as Email Service

  U->>App: Email (plus invitation code and name when registering)
  App->>API: POST /api/auth/login/start or /register/start
  API->>DB: Check limits, invitation and user
  API->>DB: Store HMAC of a 6-digit code (10 min)
  API->>Mail: Send code
  Mail-->>U: Email with code
  U->>App: Enter code
  App->>API: POST /api/auth/verify
  API->>DB: Check hash and attempts, consume invitation, create user
  API->>DB: Store SHA-256 of a random session token (30 days)
  API-->>App: Set-Cookie sid (HttpOnly, Secure, SameSite=Lax)
```

### Session lifecycle

```mermaid
stateDiagram-v2
  direction LR
  [*] --> InProgress: Start
  InProgress --> Paused: Pause (study)
  Paused --> InProgress: Resume
  InProgress --> Completed: Finish
  InProgress --> Completed: Timer ends (exam)
  InProgress --> Deleted: Cancel
  Paused --> Deleted: Discard
  Completed --> [*]
  Deleted --> [*]
```

- A session starts as a Mock, Random Mock, Drill or Retry. Answering, flagging, moving and showing answers all happen while it is in progress.
- "Paused" is an in-progress session that remembers its position. Closing the app has the same effect.
- When an exam's timer ends, the session is completed even if the learner never comes back: the cron finishes it.
- A Retry (of wrong, flagged or both) from a completed session starts a new session. The original stays as it is.

## Data model

```mermaid
erDiagram
  domains ||--o{ objectives : has
  invitations |o--o| users : "used by"
  users ||--o{ auth_sessions : "signs in with"
  users ||--o{ quiz_sessions : takes
  uploads ||--o{ question_sets : creates
  question_sets ||--o{ questions : contains
  cases ||--o{ questions : groups
  objectives ||--o{ questions : "tagged with"
  quiz_sessions ||--o{ session_items : holds
  questions ||--o{ session_items : "appears as"
  quiz_sessions |o--o{ quiz_sessions : "retry of"
```

| Table | Purpose |
|---|---|
| `domains`, `objectives` | The exam blueprint: 3 domains and 22 objectives |
| `invitations` | Codes, notes, expiry, status, and who used them |
| `users` | Name, email, role (`admin` or `learner`) and status |
| `login_codes` | Hashed email codes, with attempts, expiry and IP (for the limits) |
| `auth_sessions` | Hashed session tokens, with a sliding 30-day expiry |
| `question_sets`, `cases`, `questions` | The bank: sets, shared scenarios, and questions with their options, answers, explanations and lesson links |
| `uploads`, `upload_drafts` | Import history, and parsed files waiting for confirmation |
| `quiz_sessions` | One attempt: kind, mode, timer, position and score |
| `session_items` | One question in an attempt: option order, selection, flag, reveal and result |

## Project structure

```
nca-aiio-quiz/
├── src/
│   ├── worker/                  Cloudflare Worker (API)
│   │   ├── index.ts             Hono app: origin check, routes, /media, SPA fallback, cron
│   │   ├── auth.ts              Registration, login codes, verify, sessions, admin bootstrap
│   │   ├── quiz.ts              Catalog, sessions, answers, reveal, finish, Random Mock, sweep
│   │   ├── progress.ts          Results data and My Progress aggregates
│   │   ├── admin.ts             Invitations, users, uploads, sets, questions
│   │   ├── email.ts             Login-code email (HTML and text)
│   │   └── util.ts              Env type, IDs, hashing, errors, helpers
│   ├── shared/                  Used by both the Worker and the SPA
│   │   ├── taxonomy.ts          Domains, objectives, timing and scoring constants, matching
│   │   └── mdimport.ts          Markdown import parser and validator
│   └── web/                     Preact SPA
│       ├── index.html           Shell, fonts, theme bootstrap
│       ├── main.tsx             App, routing, sign-in gate
│       ├── styles.css           Design system and component styles
│       ├── pages/               Auth, Home, Drill, Player, Results, Progress, Account
│       │   └── admin/           Admin tabs: Invitations, Users, Upload, Content
│       ├── components/          TopBar, Starter (start and resume dialogs), charts, UI kit
│       ├── lib/                 API client, router, Markdown renderer, formatting
│       └── public/              Icons, web manifest, service worker, import sample
├── migrations/
│   ├── 0001_init.sql            Schema and blueprint
│   └── 0002_seed.sql            The 451 seeded questions (generated)
├── scripts/seed/build-seed.mjs  Builds 0002_seed.sql from the study hub's banks
├── tests/e2e/
│   ├── api-smoke.mjs            End-to-end API test (66 checks)
│   └── ui-shots.mjs             Screenshots and overflow check at 3 sizes × 2 themes
├── docs/import-format.md        Question upload format
├── nca-aiio-quiz-requirement.md Requirements
├── wrangler.jsonc               Worker config: bindings, route, cron, variables
├── vite.config.ts               SPA build and dev proxy
└── package.json
```

## API reference

All endpoints are under `/api`. They take and return JSON and use the `sid` cookie. Requests that change state must come from the app's own origin.

| Method | Path | Who | Purpose |
|---|---|---|---|
| GET | `/me` | anyone | Current user, or `null` |
| GET | `/taxonomy` | public | Domains and objectives |
| POST | `/auth/register/start` | public | Check the invitation and email a code |
| POST | `/auth/login/start` | public | Email a code. The reply is the same whether or not the email exists. |
| POST | `/auth/verify` | public | Verify the code and create a session |
| POST | `/auth/logout`, `/auth/logout-all` | user | Sign out here, or everywhere |
| GET | `/catalog` | user | Mock sets, drill pool, in-progress sessions, summary |
| POST | `/sessions` | user | Start a `mock`, `random_mock`, `drill` or `retry` session. Returns 409 if one is already in progress. |
| GET | `/sessions/:id` | user | The session and its questions (no answers in exam mode) |
| PUT | `/sessions/:id/items/:pos` | user | Save a selection or flag |
| POST | `/sessions/:id/items/:pos/reveal` | user | Show the answer (study mode only) |
| PUT | `/sessions/:id/position` | user | Save the current question |
| POST | `/sessions/:id/pause` | user | Pause (study mode only) |
| POST | `/sessions/:id/finish` | user | Score and complete the session |
| DELETE | `/sessions/:id` | user | Cancel the session |
| GET | `/sessions/:id/results` | user | Results page data |
| GET | `/progress` | user | My Progress data (query: `mode`, `submode`, `range`) |
| GET, POST | `/admin/invitations`, `/admin/invitations/:id/revoke` | admin | List, create and revoke invitations |
| GET, POST | `/admin/users`, `/admin/users/:id`, `/admin/users/:id/activate`, `/admin/users/:id/deactivate` | admin | Users |
| POST, GET | `/admin/uploads/parse`, `/admin/uploads/drafts/:id`, `/admin/uploads/drafts/:id/commit`, `/admin/uploads` | admin | Upload flow and history |
| GET, PATCH, DELETE | `/admin/sets`, `/admin/sets/:id` | admin | Sets |
| GET, PATCH | `/admin/questions`, `/admin/questions/:id` | admin | Questions |

`GET /media/*` serves uploaded images to signed-in users.

## Local development

You need Node.js 20 or later and npm. Install the dependencies:

```bash
npm ci
```

Create `.dev.vars` in the project root. It is git-ignored.

```
ADMIN_EMAIL=admin@example.test
OTP_PEPPER=local-dev-pepper
DEV_ECHO_CODES=1
```

`DEV_ECHO_CODES=1` makes the API return login codes in its responses, so you don't need email locally. Never set it in production.

Create the local database with the seeded questions:

```bash
npm run db:migrate:local
```

Build the SPA and start the Worker on http://127.0.0.1:8787:

```bash
npm run build && npm run dev:worker
```

For hot reload of the frontend, also run Vite. It proxies `/api` and `/media` to the Worker.

```bash
npm run dev
```

| Script | What it does |
|---|---|
| `npm run dev` | Vite dev server for the SPA |
| `npm run dev:worker` | `wrangler dev`, with local D1, R2 and bindings |
| `npm run build` | Builds the SPA into `dist/` |
| `npm run seed` | Regenerates `migrations/0002_seed.sql` |
| `npm run db:migrate:local`, `npm run db:migrate:remote` | Apply the migrations locally or in production |
| `npm run deploy` | Builds and deploys with Wrangler (needs Cloudflare credentials) |

## Testing

These tests need the Worker running (`npm run dev:worker`) with `DEV_ECHO_CODES=1`.

```bash
node tests/e2e/api-smoke.mjs
```

The API smoke test runs 66 checks. It covers:

- sign-in and invitations;
- exam and study sessions, and pause, resume and cancel;
- Random Mock quotas and case grouping, drill filters, and retries;
- results, progress, and exam auto-submit;
- uploads with mapping and duplicates;
- set and user management.

```bash
node tests/e2e/ui-shots.mjs ./shots
```

The UI check needs Playwright with Chromium. It screenshots every learner and admin page in light and dark, at three sizes: iPhone (390×844), iPad (820×1180) and laptop (1440×900). It reports any horizontal overflow or JavaScript error.

To check types:

```bash
npx tsc --noEmit
```

## Deployment

Production runs on Cloudflare and deploys through **Workers Builds**, connected to this repository.

| Setting | Value |
|---|---|
| Worker | `nca-aiio-quiz` |
| Custom domain | `nca-aiio-quiz.masaril.dev` |
| Branch | `claude/amazing-pasteur-g7or7q`, the repository's default branch |
| Build command | `npm run build`, after Workers Builds installs the dependencies with `npm ci` |
| Deploy command | `npx wrangler d1 migrations apply DB --remote && npx wrangler deploy` |

Migrations run before every deploy, so schema changes and question updates ship with the code.

### Resources

| Binding | Resource |
|---|---|
| `DB` | D1 database `nca-aiio-quiz-db` |
| `MEDIA` | R2 bucket `nca-aiio-quiz-media` |
| `EMAIL` | Email Service, sending subdomain `nca-aiio-quiz.masaril.dev` |
| `RL_AUTH` | Rate limit, 20 requests per 60 seconds |
| `ASSETS` | The built SPA in `dist/` |

### Configuration

Variables in `wrangler.jsonc`: `APP_URL`, `MAIL_FROM_ADDRESS`, `MAIL_FROM_NAME` and `LESSON_BASE_URL`.

Secrets are set in the Cloudflare dashboard or with `wrangler secret put`, and are never committed:

| Secret | Purpose |
|---|---|
| `ADMIN_EMAIL` | The admin's email. That account is created on its first sign-in. |
| `OTP_PEPPER` | A long random string used to hash login codes |

### Setting up from scratch

1. Create the D1 database and the R2 bucket, and put the D1 database id in `wrangler.jsonc`.
2. Add an Email Service sending subdomain for the domain of `MAIL_FROM_ADDRESS`.
3. Deploy once, with Workers Builds or `npm run deploy`, then set the two secrets.
4. Sign in with the admin email and create the first invitation.

## Security and privacy

- **No passwords.** A login code has 6 digits, lasts 10 minutes and allows 5 attempts. It is stored only as an HMAC with a server-side pepper.
- **Sessions** use random tokens stored as SHA-256 hashes. The cookie is `HttpOnly`, `Secure` and `SameSite=Lax`.
- **Limits:**
  - per email: one code per 60 seconds, and 5 per hour;
  - per IP: 20 codes per hour;
  - a rate-limit binding on the sign-in endpoints.
- **No account probing:** sign-in gives the same reply whether or not an email is registered.
- **CSRF:** requests from other origins that would change state are rejected.
- **Invitations** are single use and expire after 7 days. One is consumed only when its email code is verified.
- **Answer secrecy:** correct answers are sent only after a reveal or at finish, and exam deadlines are enforced on the server.
- **Content:** uploaded Markdown is sanitized: raw HTML shows as text, and only web and image links are allowed. Images are served only to signed-in users.
- **Data stored:** name, email and quiz activity. Nothing else is collected, and there is no analytics.
- **Cleanup:** the cron deletes login codes and upload drafts after a day, as well as expired sign-in sessions.

## Maintenance

### Refreshing seeded questions

When the study hub's banks change, run:

```bash
npm run seed
```

This rebuilds `migrations/0002_seed.sql` from https://nca-aiio.masaril.dev/quizzes, or from a local checkout passed as an argument. The SQL upserts by question id. To ship an update, copy the output to a new migration, for example `0003_seed_refresh.sql`, rather than editing one that has already been applied. Learner history is kept.

### Adding questions without code

Use **Admin → Upload**, with the [import format](docs/import-format.md).

### Useful queries

Run these against production with `npx wrangler d1 execute DB --remote --command "<SQL>"`:

```sql
-- Learners and their finished sessions
SELECT u.name, u.email, COUNT(s.id) AS sessions
FROM users u LEFT JOIN quiz_sessions s ON s.user_id = u.id AND s.status = 'completed'
GROUP BY u.id ORDER BY sessions DESC;

-- Hardest questions (at least 5 answers)
SELECT question_id, COUNT(*) AS n, ROUND(100.0 * SUM(is_correct) / COUNT(*)) AS pct
FROM session_items WHERE is_correct IS NOT NULL
GROUP BY question_id HAVING n >= 5 ORDER BY pct LIMIT 20;
```
