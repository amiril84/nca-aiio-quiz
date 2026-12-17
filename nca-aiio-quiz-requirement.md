# NCA-AIIO Quiz — Requirements Document

| | |
|---|---|
| **Product** | NCA-AIIO Quiz: an invitation-only practice-exam web app for the NVIDIA-Certified Associate: AI Infrastructure and Operations (NCA-AIIO) exam |
| **URL** | https://nca-aiio-quiz.masaril.dev |
| **Repository** | https://github.com/amiril84/nca-aiio-quiz |
| **Question source** | NCA-AIIO Master Study Hub: https://nca-aiio.masaril.dev, repo https://github.com/amiril84/nca-aiio |
| **App language** | English |
| **Status** | Draft v1.0, for owner review |
| **Date** | 2026-12-17 |

---

## Contents

1. [Purpose and goals](#1-purpose-and-goals)
2. [Scope](#2-scope)
3. [Analysis of the existing app](#3-analysis-of-the-existing-app)
4. [Users and roles](#4-users-and-roles)
5. [Exam taxonomy: topics and sub-topics](#5-exam-taxonomy-topics-and-sub-topics)
6. [Functional requirements](#6-functional-requirements)
   - 6.1 [Registration and login](#61-registration-and-login)
   - 6.2 [Admin: invitations and users](#62-admin-invitations-and-users)
   - 6.3 [Home and practice catalogue](#63-home-and-practice-catalogue)
   - 6.4 [Mock Exam mode](#64-mock-exam-mode)
   - 6.5 [Drill mode](#65-drill-mode)
   - 6.6 [The question player and session controls](#66-the-question-player-and-session-controls)
   - 6.7 [Scoring and results](#67-scoring-and-results)
   - 6.8 [My Progress: weak-area trends](#68-my-progress-weak-area-trends)
   - 6.9 [Admin: bulk question upload](#69-admin-bulk-question-upload)
   - 6.10 [Admin: question and set management](#610-admin-question-and-set-management)
   - 6.11 [Seeding the existing question bank](#611-seeding-the-existing-question-bank)
7. [Markdown import format](#7-markdown-import-format)
8. [Non-functional requirements](#8-non-functional-requirements)
9. [Design system](#9-design-system)
10. [Architecture and deployment](#10-architecture-and-deployment)
11. [Data model](#11-data-model)
12. [API outline](#12-api-outline)
13. [Screens](#13-screens)
14. [Acceptance criteria](#14-acceptance-criteria)
15. [Assumptions, risks and open items](#15-assumptions-risks-and-open-items)
16. [Decision log](#16-decision-log)

---

## 1. Purpose and goals

The existing NCA-AIIO Master Study Hub is a public static site: progress lives only in each browser's `localStorage`, there are no accounts, and history does not follow a learner across devices. NCA-AIIO Quiz turns its question bank into a dedicated practice app that:

- is **invitation-only**, so the owner controls who has access;
- keeps every learner's sessions, answers and scores **on the server**, so they can start on a laptop and continue on an iPhone or iPad;
- offers a **real exam simulation** (timed, 60 minutes for 50 questions, no hints) next to an untimed **study mode**;
- shows **score breakdowns by topic and sub-topic**, review lists of wrong and flagged questions, and **weak-area trends** across many sessions;
- lets the admin **add new questions in bulk** by uploading Markdown files.

**Success looks like:** a learner can register with an invitation code, sign in with an emailed code, take any mock exam timed or untimed, drill a weak objective, and see which objectives are still weak after several sessions. The admin can invite a learner over WhatsApp in under a minute and import a new 50-question set from one Markdown file.

## 2. Scope

### In scope (v1)

- Invitation-code registration and passwordless email-code login.
- Admin panel: invitations with a ready-to-send WhatsApp message, user management, bulk Markdown upload, question and set management.
- Mock Exam mode (study or exam sub-mode) and Drill mode.
- Question player with flag, cancel, pause, finish, show answer, next and previous, under the rules in [6.6](#66-the-question-player-and-session-controls).
- Results page and a My Progress page with trends.
- One-time seed of the 451 existing questions.
- Responsive web app with light/dark mode and an installable PWA manifest.
- Deployment to Cloudflare at `nca-aiio-quiz.masaril.dev`.

### Out of scope (v1)

- Lesson pages. Questions link out to the lessons on nca-aiio.masaril.dev instead.
- Public sign-up, passwords and social login.
- Other certifications. The data model keeps an `exam` column so another exam can be added later (see [D-02](#16-decision-log)).
- Payments, leaderboards and learner-to-learner features.
- Sending WhatsApp messages automatically. The admin copies the message or opens a `wa.me` link.
- A form for editing a single question (nice-to-have, see [FR-QM-07](#610-admin-question-and-set-management)).
- Native mobile apps.

## 3. Analysis of the existing app

### 3.1 Platform

| Aspect | Existing hub (nca-aiio) |
|---|---|
| Stack | Static HTML, CSS and vanilla JS. No framework, no build step. |
| Hosting | Cloudflare Workers static assets (`wrangler.jsonc`), custom domain `nca-aiio.masaril.dev`. Workers Builds deploys on every push to `main`. |
| Storage | Browser `localStorage` only. No accounts. |
| Quiz engine | `public/quizzes/quiz.html`, a shared study-mode player opened as `quiz.html#<bank-id>`. |
| Question banks | `public/quizzes/{bank,extra,official}/*.js`, each assigning `window.QUIZ_BANK = {...}`. |

### 3.2 Question bank inventory

**451 questions in 9 banks, no duplicate stems.**

| Bank id | Title | Questions | Domain split (EAK / INF / OPS) | New-app mode |
|---|---|---|---|---|
| `official` | Official Mock: NVIDIA course quiz | 25 | 8 / 13 / 4 | Mock |
| `mock-1` | Mock exam 1 | 50 | 19 / 20 / 11 | Mock |
| `mock-2` | Mock exam 2 | 50 | 19 / 20 / 11 | Mock |
| `mock-3` | Mock exam 3 | 50 | 19 / 20 / 11 | Mock |
| `mock-4` | Mock exam 4 (ChatGPT set) | 50 | 19 / 20 / 11 | Mock |
| `mock-5` | Mock exam 5 (Gemini set) | 50 | 19 / 20 / 11 | Mock |
| `drill-eak` | Drill: Essential AI Knowledge | 64 | 64 / 0 / 0 | Drill |
| `drill-infra` | Drill: AI Infrastructure | 80 | 0 / 80 / 0 | Drill |
| `drill-ops` | Drill: AI Operations | 32 | 0 / 0 / 32 | Drill |
| | **Total** | **451** | Mock pool 275 · Drill pool 176 | |

Every one of the 22 objectives has between 16 and 25 questions across all banks.

### 3.3 Question fields

| Field | Meaning | Notes |
|---|---|---|
| `id` | Stable question id, e.g. `M1-001`, `DE-012` | Kept on seed |
| `domain` | `EAK`, `INF` or `OPS` | Topic |
| `objective` | `EAK-1` … `OPS-4` | Sub-topic (primary) |
| `secondary` | Extra objectives the question also touches | Shown as info, not scored ([D-17](#16-decision-log)) |
| `difficulty` | `easy`, `medium` or `hard` | |
| `type` | `scenario`, `tradeoff`, `trap`, `compare`, `multi`, `recall`, `case`, `troubleshoot`, `design`, `concept` | Shown as a chip |
| `stem` | Question text | |
| `case` | `{title, text}` for case-study questions | Several questions share one case (mocks 4 and 5) |
| `options` | 4 or 5 option strings | |
| `answer` | Array of correct option indexes | About 13% of questions have 2 or 3 correct answers |
| `pick` | Number of options to choose ("Choose two") | On multi-answer questions in mocks 4 and 5 and the Official set |
| `explanation` | Why the correct answer is correct | |
| `whyWrong` | `{optionIndex: reason}` for each wrong option | |
| `lesson` | Relative link to the lesson section, e.g. `lessons/L05-1.html#cudax` | Rewritten to an absolute nca-aiio.masaril.dev URL on seed |
| `source` | `{label, url}` NVIDIA source | |
| `tests`, `concept` | What the question tests, concept slug | Drills and some mocks |
| `verified` | Date facts were checked | |

Bank-level fields: `id`, `title`, `prefix`, `description`, `built`, and optionally `passMark` (70 on the Official set), `origin` and `sourceNote`.

### 3.4 Features reused from the existing quiz engine

Flag for review, question navigator grid, pause and resume, cancel, show answer with per-option reasons (an answer revealed before choosing counts as not correct), review screen before submit, score by domain and objective, weakest objectives with lesson links, retry wrong or flagged, keyboard shortcuts (`1`–`5`, `←`/`→`), and shuffling of questions and options.

**New in this app:** accounts, server-side state, timed exam mode, Drill configuration, cross-session trends, admin tools and Markdown upload.

## 4. Users and roles

| Role | How the account is created | Can do |
|---|---|---|
| **Admin** | Pre-registered at first deploy from the `ADMIN_EMAIL` configuration value (the owner's Gmail address, stored as a Worker variable rather than committed to this public repository). Signs in with a login code like everyone else. | Everything a learner can, plus the admin panel: invitations, users, uploads, questions and sets. |
| **Learner** | Registers with a valid invitation code. | Take mock exams and drills, view results and progress. |

There is one admin in v1. The `role` column allows more admins later.

## 5. Exam taxonomy: topics and sub-topics

In this app, **Topic = exam domain (3)** and **Sub-topic = exam objective (22)**. Objective codes map one-to-one to the official numbering: `EAK-n` = 1.n, `INF-n` = 2.n, `OPS-n` = 3.n.

| Topic (domain) | Weight | Real-exam questions (of 50) |
|---|---|---|
| **EAK** · Essential AI Knowledge (1.x) | 38% | 19 |
| **INF** · AI Infrastructure (2.x) | 40% | 20 |
| **OPS** · AI Operations (3.x) | 22% | 11 |

| Code | No. | Sub-topic (objective) |
|---|---|---|
| EAK-1 | 1.1 | Describe the NVIDIA software stack used in an AI environment. |
| EAK-2 | 1.2 | Compare and contrast training and inference architecture requirements and considerations. |
| EAK-3 | 1.3 | Differentiate the concepts of AI, machine learning, and deep learning. |
| EAK-4 | 1.4 | Explain the factors contributing to recent rapid improvements and adoption of AI. |
| EAK-5 | 1.5 | Explain the key AI use cases and industries. |
| EAK-6 | 1.6 | Explain the purpose and use case of various NVIDIA solutions. |
| EAK-7 | 1.7 | Describe the software components related to the life cycle of AI development and deployment. |
| EAK-8 | 1.8 | Compare and contrast GPU and CPU architectures. |
| INF-1 | 2.1 | Identify hardware requirements for specific AI training task use cases. |
| INF-2 | 2.2 | Scale a GPU infrastructure for different use cases. |
| INF-3 | 2.3 | Identify key concepts and high-level specifications related to power and cooling requirements within a data center. |
| INF-4 | 2.4 | Articulate the key advantages, challenges, and considerations related to on-prem vs cloud infrastructures. |
| INF-5 | 2.5 | Identify key components and considerations of a cluster of an accelerated infrastructure. |
| INF-6 | 2.6 | Identify facility requirements. |
| INF-7 | 2.7 | Determine networking requirements for AI workloads. |
| INF-8 | 2.8 | Identify and describe data center networking protocols and key concepts. |
| INF-9 | 2.9 | Identify high-speed data center network options and their use cases. |
| INF-10 | 2.10 | Explain the purpose and benefits of a DPU in a data center. |
| OPS-1 | 3.1 | Describe AI data center management and monitoring essentials. |
| OPS-2 | 3.2 | Describe AI cluster orchestration and job scheduling essentials. |
| OPS-3 | 3.3 | Articulate the key measures and criteria related to monitoring GPUs. |
| OPS-4 | 3.4 | Identify the key considerations for virtualizing accelerated infrastructure. |

Domains and objectives are reference data seeded into the database. The UI shows the short label (for example "2.5 Cluster components") with the full text in a tooltip or second line.

---

## 6. Functional requirements

Requirement ids use the form `FR-<area>-<nn>`. "Must" is required for v1; "Should" is expected unless it proves costly; "Could" is nice-to-have.

### 6.1 Registration and login

**Registration (with an invitation code)**

| Id | Requirement | Priority |
|---|---|---|
| FR-AUTH-01 | The sign-in page has two tabs: **Sign in** and **I have an invitation code**. A link such as `/register?code=XXXX` opens the second tab with the code filled in. | Must |
| FR-AUTH-02 | Registration asks for the **invitation code**, **full name** and **email**. The server checks the code: it must exist, be unused, unexpired and not revoked. The email must not already belong to an account. | Must |
| FR-AUTH-03 | On a valid form, the server sends a **login code** to the email. The account is created, and the invitation consumed, **only when the user enters that code**. This proves they own the email. Until then the invitation stays unused. | Must |
| FR-AUTH-04 | Invalid, used, expired or revoked codes get a clear message ("This invitation code has expired. Ask the admin for a new one."). | Must |
| FR-AUTH-05 | Emails are stored lower-case and trimmed. Gmail dots and `+tags` are **not** normalised. | Must |

**Login (with an emailed code)**

| Id | Requirement | Priority |
|---|---|---|
| FR-AUTH-06 | The user enters their email and presses **Send login code**. If the email belongs to an active account, a **6-digit code** is emailed. The response is always the same neutral message ("If this email is registered, a code is on its way."), so the form does not reveal who has an account. | Must |
| FR-AUTH-07 | A code is valid for **10 minutes** and can be used **once**. Sending a new code invalidates earlier ones. | Must |
| FR-AUTH-08 | A code allows **5 wrong attempts**. After that it is invalidated and the user must request a new one. | Must |
| FR-AUTH-09 | **Resend** is disabled for **60 seconds** (countdown shown). An email gets at most 5 codes per hour, and an IP address at most 20 code requests per hour. | Must |
| FR-AUTH-10 | A correct code signs the user in on that device for **30 days**, using an HttpOnly, Secure, SameSite=Lax cookie that holds a random session token (only its hash is stored). Each request extends the session to 30 days from that request (sliding expiry). | Must |
| FR-AUTH-11 | The code input accepts paste, uses `inputmode="numeric"` and `autocomplete="one-time-code"` (so iOS offers the code from Mail), and submits automatically once 6 digits are in. | Should |
| FR-AUTH-12 | **Sign out** ends the current device's session. **Sign out everywhere** (Account page) ends all of the user's sessions. | Must |
| FR-AUTH-13 | Deactivated users cannot request codes or use existing sessions. They see "Your account is inactive. Contact the admin." | Must |
| FR-AUTH-14 | At first deploy, the account for `ADMIN_EMAIL` exists with role `admin`. The admin signs in with a login code like any user and needs no invitation. | Must |

**Login email content**

- Subject: `Your NCA-AIIO Quiz login code: 123456`
- Body (plain text and simple HTML): greeting with the user's name if known, the code in large type, "This code expires in 10 minutes and can be used once.", and "If you didn't request this, you can ignore this email."
- Sender: `NCA-AIIO Quiz <noreply@masaril.dev>`.

### 6.2 Admin: invitations and users

**Invitations**

| Id | Requirement | Priority |
|---|---|---|
| FR-ADM-01 | The admin presses **New invitation** and may enter an optional **recipient note**, such as a name or phone number, which only the admin sees. | Must |
| FR-ADM-02 | The system creates a **single-use code** valid for **7 days**. The code has 8 characters, split into two groups of four with a hyphen (`K7QM-4XPA`), using an alphabet without look-alike characters (no 0/O, 1/I/L). | Must |
| FR-ADM-03 | The system builds a **ready-to-send WhatsApp message** (template below) and shows it with a **Copy message** button and an **Open in WhatsApp** button. The latter opens `https://wa.me/?text=<urlencoded message>`, so the admin picks the contact and the text is already filled in. **Copy code** copies only the code. | Must |
| FR-ADM-04 | The invitation list shows code, note, created date, expiry date, status (**Active**, **Used** by <name/email> on <date>, **Expired**, **Revoked**), and buttons to copy the message again and to **Revoke** an active invitation. | Must |
| FR-ADM-05 | The list can be filtered by status. | Should |

**WhatsApp invitation message template**

```text
Hi {note-name or "there"}! 👋

You're invited to NCA-AIIO Quiz, a practice app for the NVIDIA-Certified Associate: AI Infrastructure and Operations (NCA-AIIO) exam.

Your invitation code: *{CODE}*
(valid until {expiry, e.g. 24 Dec 2026}, single use)

How to join:
1. Open {https://nca-aiio-quiz.masaril.dev/register?code=CODE}
2. Enter your name and email
3. Type the 6-digit code we email you

After that, sign in any time with your email. We'll send you a fresh login code each time, no password needed.

Good luck with your prep! 🚀
```

`{note-name}` is the recipient note when one was given. `*...*` is WhatsApp bold.

**Users**

| Id | Requirement | Priority |
|---|---|---|
| FR-ADM-06 | The user list shows name, email, role, status, registered date, last active, sessions completed, average mock score, and the invitation code used. It can be searched and sorted. | Must |
| FR-ADM-07 | The admin can open a user and see a read-only summary: recent sessions with scores, and per-domain and per-objective accuracy (the same view as that user's My Progress). | Should |
| FR-ADM-08 | The admin can **deactivate** and **reactivate** a user. Deactivating ends all of the user's sessions immediately. The admin cannot deactivate themself. | Must |

### 6.3 Home and practice catalogue

| Id | Requirement | Priority |
|---|---|---|
| FR-HOME-01 | After sign-in, Home shows: a greeting, an **In progress** strip with one card per unfinished session (mode, set, progress "23/50", time left for exam mode, **Resume** button), a **Mock Exams** section, a **Drill** section, and a short **My Progress** summary (last score, weakest 3 objectives, link to the full page). | Must |
| FR-HOME-02 | A short exam-at-a-glance panel shows: 50 questions, 60 minutes, 3 domains with weights, 70% practice target. | Should |
| FR-HOME-03 | The top bar shows the app name, **Home**, **My Progress**, **Admin** (admin only), the theme toggle and the account menu. On phones these collapse into a menu. | Must |

### 6.4 Mock Exam mode

| Id | Requirement | Priority |
|---|---|---|
| FR-MOCK-01 | The Mock Exams section lists every active mock set as a card: title, description, question count, domain split, the user's best and last score with date, and a **Start** button (or **Resume** if a session is in progress). Seeded sets appear first in this order: Official Mock, Mock exam 1–5. Uploaded sets follow, newest first. | Must |
| FR-MOCK-02 | A **Random Mock** card builds a new 50-question exam from the whole active Mock pool, following the blueprint (**19 EAK / 20 INF / 11 OPS**). | Must |
| FR-MOCK-03 | Random Mock selection: (a) questions the user has never answered come first, then those answered longest ago; (b) a case-study question brings its whole case group, kept together and in order, and the group counts towards its domains' quotas; (c) if a domain's pool is too small, the shortfall is filled from the other domains and the start screen says so. | Must |
| FR-MOCK-04 | Pressing **Start** opens a dialog to choose the sub-mode. **Study mode (untimed):** pause allowed, Show answer allowed. **Exam mode (timed):** a countdown, no Pause, no Show answer, and the exam submits itself when time runs out. The dialog states these rules and the time limit. | Must |
| FR-MOCK-05 | **Time limit = 72 seconds × number of questions**, so 50 questions = 60 minutes and the 25-question Official Mock = 30 minutes. A `time_limit_minutes` value in an uploaded file is **ignored** ([D-08](#16-decision-log)). | Must |
| FR-MOCK-06 | Questions are shuffled for each session, except that a case group stays together and in its original internal order. Options are shuffled for each session unless the question is marked `shuffle: no`. | Must |
| FR-MOCK-07 | A user can have **at most one in-progress session per mock set** (Random Mock counts as one "set"). Pressing Start while one exists asks: **Resume it** or **Discard it and start new**. | Must |

### 6.5 Drill mode

| Id | Requirement | Priority |
|---|---|---|
| FR-DRILL-01 | Drill is always **untimed study mode** (Pause and Show answer available). | Must |
| FR-DRILL-02 | Drill setup: (1) choose **one or more domains**, all selected by default; (2) optionally narrow to **specific objectives**, shown as checkboxes grouped by domain, each with its available question count; (3) choose **how many questions**: 10, 20 or All available; (4) choose a **filter**: All questions, **Not answered yet** (never answered by this user in any session), or **Previously wrong** (the user's latest answer to the question was wrong). | Must |
| FR-DRILL-03 | The setup screen shows a live count of matching questions. **Start** is disabled when the count is 0. If fewer questions match than requested, it starts with all of them and says so. | Must |
| FR-DRILL-04 | Drill questions come from the **Drill pool only** (seeded drill banks plus uploads added as Drill). Questions and options are shuffled; case groups stay together. | Must |
| FR-DRILL-05 | A user can have **one in-progress Drill session** at a time. Starting another asks Resume or Discard, as in FR-MOCK-07. | Must |
| FR-DRILL-06 | **Practise weak objectives:** a button on Results and My Progress opens Drill setup with the user's current weak objectives already selected. | Should |

### 6.6 The question player and session controls

#### 6.6.1 Control matrix

| Control | Drill (study) | Mock: study mode | Mock: exam mode |
|---|---|---|---|
| **Flag** for review | ✅ | ✅ | ✅ |
| **Previous / Next** | ✅ | ✅ | ✅ |
| **Navigator** (jump to any question) | ✅ | ✅ | ✅ |
| **Show answer** | ✅ | ✅ | ❌ hidden |
| **Pause** | ✅ | ✅ | ❌ hidden; the timer keeps running |
| **Cancel** (delete this session) | ✅ | ✅ | ✅ |
| **Finish** (score now) | ✅ | ✅ | ✅ |
| Timer | none (elapsed time recorded) | none (elapsed time recorded) | countdown, auto-submit at 0 |
| Correct/wrong feedback during session | after Show answer | after Show answer | none until results |
| Change an answer | until Show answer | until Show answer | any time before finish |

#### 6.6.2 Player requirements

| Id | Requirement | Priority |
|---|---|---|
| FR-PLAY-01 | Each question shows: number ("Q 12 / 50"), chips for topic, sub-topic, type and difficulty (difficulty and correctness hidden in exam mode), the **case-study panel** when the question has one, the stem rendered from Markdown, and the options. | Must |
| FR-PLAY-02 | Single-answer questions use radio-style options; multi-answer questions use checkbox-style options and a note "Choose N" (N = number of correct options). Selecting more than N is blocked with a short message. | Must |
| FR-PLAY-03 | **Every answer change, flag change and move to another question is saved to the server immediately.** A small "Saved" / "Saving…" / "Offline, will retry" indicator shows the state. Unsent changes are queued and retried in order. | Must |
| FR-PLAY-04 | **Show answer** (study modes): marks the correct option(s) green and a wrong choice red, shows the verdict (**Correct** / **Incorrect** / **Revealed**), the explanation, the per-option reason under each option, the NVIDIA source link and the **Read lesson** link (to nca-aiio.masaril.dev, opens in a new tab). The question is then **locked**. | Must |
| FR-PLAY-05 | Pressing **Show answer before choosing** an option records the question as **Revealed**, which counts as **not correct** ([D-11](#16-decision-log)). The button's tooltip says this. | Must |
| FR-PLAY-06 | **Flag** toggles an amber flag on the question and on its navigator cell. Flags can be added or removed until the session is finished. | Must |
| FR-PLAY-07 | **Navigator:** a grid of numbered cells showing current, answered, flagged (amber dot) and, in study modes, correct (green), wrong (red) or revealed. Filters: All, Unanswered, Flagged. On desktop it is a sticky side panel; on phones it opens as a bottom sheet. | Must |
| FR-PLAY-08 | **Pause** (study modes): saves the current position and returns Home. **Closing the browser or tab without pressing Pause is the same**: state is already saved, and reopening the session lands on **the question the user was on**. | Must |
| FR-PLAY-09 | **Cancel:** a confirmation dialog ("Cancel this session? Your answers will be deleted and it won't appear in your history.") with **Keep going** and **Delete session** buttons. Confirming **permanently deletes** the session and its answers and returns Home. | Must |
| FR-PLAY-10 | **Finish:** a review dialog lists the number answered, **unanswered** (with question numbers), and **flagged** (with numbers). The numbers are links back into the session. Buttons are **Back to questions** and **Finish and score**. Unanswered questions count as wrong. | Must |
| FR-PLAY-11 | **Exam-mode timer:** a countdown (mm:ss) in the sticky header. The server sets the deadline at start (`deadline = started_at + limit`) and the client keeps its display in sync with the server clock. Warnings appear at **10 minutes** and **1 minute** left. At 0 the session is **auto-submitted** and the results page opens with the note "Time's up. Your exam was submitted automatically." | Must |
| FR-PLAY-12 | **Exam mode after the browser is closed:** the timer keeps running on the server. Reopening before the deadline resumes on the last question with the remaining time. Reopening after the deadline shows the results of the auto-submitted session. A scheduled job also finishes expired sessions within 5 minutes even if the user never returns. Answers that reach the server more than **5 seconds** after the deadline are rejected. | Must |
| FR-PLAY-13 | Keyboard shortcuts on desktop: `1`–`5` select or toggle an option, `←` / `→` previous / next, `F` flag, `S` show answer (study modes). A help popover lists them. | Should |
| FR-PLAY-14 | Swipe left or right on the question card moves next or previous on touch devices, with a small dead zone so scrolling and selecting text still work. | Could |
| FR-PLAY-15 | The sticky header shows the progress bar, the answered count, the timer or elapsed time, and on narrow screens the overflow controls (Pause, Cancel, Finish). The bottom action bar holds Previous, Flag, Show answer and Next, sized for thumbs on phones. | Must |
| FR-PLAY-16 | On the last question, **Next** becomes **Finish**. | Should |

### 6.7 Scoring and results

| Id | Requirement | Priority |
|---|---|---|
| FR-RES-01 | A question is **correct** only if the set of selected options **equals** the set of correct options exactly (all-or-nothing, as on the real exam) **and** it was not revealed before answering. Unanswered and revealed questions are wrong. | Must |
| FR-RES-02 | **Score = correct ÷ total questions**, shown as a percentage and as "38 / 50". It is marked against the **70% practice target**: **Above target** (green) or **Below target** (red). The page notes that NVIDIA does not publish the real pass mark. | Must |
| FR-RES-03 | The summary shows the mode and sub-mode, set name, date, time used (and time limit in exam mode), auto-submitted or not, and counts of correct, wrong, unanswered, revealed and flagged. | Must |
| FR-RES-04 | **Breakdown by topic:** one bar per domain with correct/total and %, red below 70%. | Must |
| FR-RES-05 | **Breakdown by sub-topic:** a table of every objective in the session with correct/total and %, red below 70%, grouped under its domain. Objectives with no questions are left out. Secondary objectives appear as "also tests" chips. | Must |
| FR-RES-06 | **Weak in this session:** objectives below 70%, weakest first, each with a link to its lesson section(s) and the **Practise weak objectives** button (FR-DRILL-06). | Must |
| FR-RES-07 | **Wrong questions to review:** a list of every wrong, unanswered or revealed question. Each expands to show the stem, the user's answer, the correct answer, the explanation, the per-option reasons and the lesson and source links. | Must |
| FR-RES-08 | **Flagged questions to review:** the same view for flagged questions, each marked correct or wrong. | Must |
| FR-RES-09 | **Retry buttons:** **Retry wrong only**, **Retry flagged only** and **Retry wrong + flagged** (the union, each question once). Each starts a new **untimed study session** with those questions, labelled "Retry of <set name>". A button is disabled when its list is empty. | Must |
| FR-RES-10 | **Trend snapshot:** a link to My Progress plus a small chart of this user's last 10 scores in the same mode, with this session highlighted. | Should |
| FR-RES-11 | Past results stay available from My Progress → **History**, with the same view. | Must |

### 6.8 My Progress: weak-area trends

| Id | Requirement | Priority |
|---|---|---|
| FR-TRD-01 | **Filters:** mode (**All**, **Mock**, **Drill**), mock sub-mode (All, Study, Exam), and range (**Last 5**, **Last 10** or **All** finished sessions). They apply to the whole page. | Must |
| FR-TRD-02 | **Score trend:** a line chart of session score over time, with the 70% target line. A mode can be hidden from the chart (for example, show only Mock exam mode). | Must |
| FR-TRD-03 | **Topic trend:** a line chart with one line per domain, showing accuracy per session (or per week once there are more than 20 sessions). | Must |
| FR-TRD-04 | **Sub-topic table:** one row per objective, showing questions answered, accuracy in the selected range, all-time accuracy, change versus the previous range (▲/▼ with points), a small sparkline, and a status. Status is **Weak** (below 70% with at least 3 questions answered in range), **OK** (70% or above with at least 3), or **Not enough data** (fewer than 3). Rows are sorted weakest first. | Must |
| FR-TRD-05 | A **Weakest objectives** callout shows the top 3 Weak objectives with lesson links and the Practise button. | Must |
| FR-TRD-06 | **Coverage:** answered versus available questions per domain and per objective, plus how many of the Drill pool and Mock pool the user has seen. | Should |
| FR-TRD-07 | **History:** a list of finished sessions (date, mode, set, score, duration). Each opens its results page. | Must |
| FR-TRD-08 | Retry sessions count in trends and show a "Retry" chip in History. | Must |
| FR-TRD-09 | Trends use finished sessions only. Cancelled sessions no longer exist, and in-progress sessions are left out. | Must |

### 6.9 Admin: bulk question upload

| Id | Requirement | Priority |
|---|---|---|
| FR-UPL-01 | The admin uploads **one `.md` file**, or **one `.zip`** holding one `.md` file plus an `images/` folder. The limit is 10 MB per upload. The page links to the format spec ([section 7](#7-markdown-import-format)) and a downloadable sample file. | Must |
| FR-UPL-02 | The server **parses and validates** the file with the same rules as the `quiz-pdf-to-markdown` skill's validator, and shows **Errors**, which block import, and **Warnings**, which allow it. Each message names the question number. | Must |
| FR-UPL-03 | **Preview:** title, question count, single versus multi-answer counts, and sections and objectives found with how each was mapped. The admin can open any question to see it exactly as learners will (Markdown rendered, images shown). | Must |
| FR-UPL-04 | **Objective mapping:** each distinct `objective:` value is matched by its leading number (`2.5 …` → INF-5); each `section:` value by number or name (`1`, `Domain 1`, `Essential AI Knowledge` → EAK). Values that do not match must be mapped by the admin with a dropdown before import. A question's domain always comes from its objective. | Must |
| FR-UPL-05 | **Destination:** the admin chooses **Drill** or **Mock Exam**. For **Mock Exam**, the upload becomes a **new mock set**. Its title is filled in from the front matter and can be edited, and there is an optional description. The time limit is shown as 72 s × N. For **Drill**, the questions join the Drill pool, and the batch is labelled with the file title for later management. | Must |
| FR-UPL-06 | **Duplicate check:** each stem is normalised (lower-case, collapsed whitespace, no punctuation) and compared with every existing question. Matches are listed with the existing question's id, and the admin chooses per batch to **Skip duplicates** (the default) or **Import anyway**. | Must |
| FR-UPL-07 | **Import is all-or-nothing:** either every question in the batch is saved, or none is. Images go to R2 and their links are rewritten to the app's media URL. | Must |
| FR-UPL-08 | Imported questions get ids `U<batch>-<n>`, for example `U007-012`, and keep the file's question number for reference. | Must |
| FR-UPL-09 | An **Upload history** list shows date, file name, destination, question count, skipped duplicates and status, with buttons to open the set or batch and to **hide** or **delete** it (see 6.10). | Must |

### 6.10 Admin: question and set management

| Id | Requirement | Priority |
|---|---|---|
| FR-QM-01 | **Sets list:** every mock set and drill batch, showing title, mode, origin (Seeded or Upload), question count, status (Active / Hidden), and created date. | Must |
| FR-QM-02 | **Hide or unhide a set:** hidden sets and their questions disappear from learners' catalogues, Random Mock and Drill. Their history and results stay intact. | Must |
| FR-QM-03 | **Delete a set:** if no session has ever used its questions, they are removed for good. Otherwise the set and questions are **soft-deleted** (hidden, and listed under "Deleted") so past results still display. A confirmation dialog shows which of these will happen. | Must |
| FR-QM-04 | **Questions list:** search by text or id, with filters for mode, set, domain, objective, difficulty, type and status. Each row shows id, a stem preview, objective, set and status. | Must |
| FR-QM-05 | A question opens in a **preview**, rendered as in the player with the answer and explanation shown, plus **usage stats**: times answered, % correct, and % revealed. | Should |
| FR-QM-06 | **Hide or unhide** a single question, with the same rules as FR-QM-02. | Must |
| FR-QM-07 | **Edit a single question** in a form (stem, options, correct answers, explanation, reasons, objective, difficulty). Edits apply to new sessions only. | Could |
| FR-QM-08 | **Export** a set or batch back to the Markdown format, for backup and offline editing. | Could |

### 6.11 Seeding the existing question bank

| Id | Requirement | Priority |
|---|---|---|
| FR-SEED-01 | A repeatable script reads the 9 bank files from the nca-aiio repository, evaluating each file in an isolated context to read `window.QUIZ_BANK`, and produces SQL seed data for D1. It does **not** go through Markdown, so no field is lost. | Must |
| FR-SEED-02 | Mapping: `official`, `mock-1` … `mock-5` → six **Mock** sets with their titles, descriptions and order; `drill-eak`, `drill-infra`, `drill-ops` → **Drill** batches. Every field in [3.3](#33-question-fields) is kept. `lesson` becomes `https://nca-aiio.masaril.dev/<lesson>`, and `case` becomes a shared case record. | Must |
| FR-SEED-03 | Question ids are kept (`M1-001`, …). Running the script again updates existing rows by id and does not create duplicates. | Must |
| FR-SEED-04 | After seeding, a check confirms **451 questions**: Mock 275 and Drill 176, the per-bank counts in 3.2, and 16–25 questions for every objective. | Must |

---

## 7. Markdown import format

The upload format is **the fixed template from the owner's `quiz-pdf-to-markdown` skill**, so its output can be uploaded directly. The app's parser must accept every file that passes that skill's validator.

### 7.1 Template

````markdown
---
title: <exam title>
exam: NCA-AIIO
source_files: <file names, comma separated>
questions: <number of questions in this file>
time_limit_minutes: <optional; ignored by this app>
---

## Q1
section: <topic / domain>
objective: <sub-topic / objective, with its number, e.g. 2.5 Identify key components...>
difficulty: <Easy | Medium | Hard — optional>
shuffle: no            <- optional; only when options must keep their order

<Question text. Markdown paragraphs, ```text code fences, tables, images like ![desc](images/q1-1.png).>

- [ ] <option text>
  > <why this option is wrong — optional, one line>
- [x] <correct option text>
- [ ] <option text>
- [ ] <option text>

### Explanation
<Why the correct answer is correct.>

**Exam trap:** <trap name>
- *Why it tempts:* <text>
- *Clue in the stem:* <text>

**Worked steps**
1. <step>

**Remember this:** <one-line takeaway>

*Test point:* <what the question tests>

**Sources**
- [<source title>](<https://url>)

## Q2
...
````

### 7.2 Parsing and validation rules

| Element | Rule | Severity if broken |
|---|---|---|
| Front matter | Required at the top, between `---` lines. `title` is required. | Error |
| `exam` | Should be `NCA-AIIO`. Any other value gives a warning and the admin confirms. | Warning |
| `questions` | Must equal the number of `## Q<n>` blocks. | Warning |
| `time_limit_minutes` | Parsed but **ignored**; the time limit is always 72 s × N. | Info |
| Text before `## Q1` | Not allowed. | Error |
| `## Q<n>` | One block per question. Numbers must be unique. | Error |
| `section` / `objective` | Should be present. Missing or unmapped values must be resolved in the mapping step (FR-UPL-04) before import. | Warning → must be resolved |
| `difficulty` | `Easy`, `Medium` or `Hard`. Other values are ignored with a warning. | Warning |
| `shuffle` | Only `no`. | Error |
| Question text | Must not be empty. | Error |
| Options | At least 2 `- [ ]` / `- [x]` lines, and at least 1 `[x]`. Several `[x]` = multi-answer. | Error |
| "Choose N" in the stem | Must match the number of `[x]` options. | Error |
| Option letter labels (`A.`, `B)`) | Should be removed by the author. | Warning |
| `✓` inside an option | Not allowed. | Error |
| `> reason` line | Must sit directly under an option and is stored as that option's reason. | — |
| `### Explanation` | Required, non-empty. Extra labelled blocks (Exam trap, Worked steps, Remember this, Test point, Sources) are stored with the explanation and rendered as styled callouts. `**Sources**` links are also stored as the question's source links. | Error if missing |
| Images | Paths must point to files inside the zip's `images/` folder. | Error if missing |
| `---` between questions | Not allowed. | Error |

### 7.3 Rendering

Stems, options, reasons and explanations are stored as Markdown and rendered with a safe Markdown renderer. Raw HTML is stripped, links open in a new tab with `rel="noopener"`, and code blocks and tables scroll horizontally on small screens. Uploaded questions have no `case` field; a scenario simply sits in the stem.

---

## 8. Non-functional requirements

| Id | Area | Requirement |
|---|---|---|
| NFR-01 | Language | All UI text, emails and messages are in **English**. Dates use the user's locale and time zone (for example "17 Dec 2026, 14:05"). Times are stored in UTC. |
| NFR-02 | Responsive | Layouts are designed for and tested at **iPhone** 390×844 (portrait), **iPad** 820×1180 (portrait and landscape), and **laptop** 1440×900. Width breakpoints: < 640 px phone, 640–1023 px tablet, ≥ 1024 px desktop. Nothing scrolls sideways except tables and code. |
| NFR-03 | Touch | Touch targets are at least **44×44 px**, and options at least 48 px tall. Primary actions sit within thumb reach on phones (bottom action bar). Layouts respect iOS safe areas (`env(safe-area-inset-*)`). |
| NFR-04 | Browsers | The last 2 versions of Safari (iOS/iPadOS/macOS), Chrome, Edge and Firefox. |
| NFR-05 | PWA | A web app manifest, icons, `theme-color` and `apple-touch-icon`, so the app can be added to the Home Screen and opens standalone. A minimal service worker caches the app shell. Questions and answers always come from the network; there is no offline quiz taking. |
| NFR-06 | Performance | First load under 200 KB of JS+CSS gzipped (fonts excluded). API p95 under 300 ms. Moving between questions feels instant because the session's questions are loaded at session start. Largest Contentful Paint under 2.5 s on 4G. |
| NFR-07 | Accessibility | WCAG 2.1 AA: colour is never the only signal (icons and text accompany green/red), visible focus rings, full keyboard use, ARIA live region for the timer and the "Saved" state, `prefers-reduced-motion` respected. |
| NFR-08 | Security | Login codes and session tokens are stored only as **SHA-256 hashes**. Codes are compared in constant time. Cookies are HttpOnly, Secure and SameSite=Lax, and requests that change data also check `Origin`. Every admin endpoint checks the role on the server. Inputs are validated on the server. Markdown is sanitised. Rate limits per FR-AUTH-09. Uploads are checked for file type and size, and zip contents are checked for path traversal. |
| NFR-09 | Privacy | Only name, email and quiz activity are stored. No tracking or analytics scripts. A short privacy note sits in the footer. Deactivated users' data is kept until the admin asks for it to be deleted (manual in v1). |
| NFR-10 | Integrity | Correct answers are **never sent to the browser** before a question is revealed (study modes) or before the session is finished (exam mode). Scoring and timing are done on the server. |
| NFR-11 | Reliability | Each answer is saved as it changes (FR-PLAY-03). D1 Time Travel gives point-in-time restore. Seed data and uploads can be reproduced from the repository and the upload history. |
| NFR-12 | Maintainability | TypeScript throughout. Unit tests for the Markdown parser and validator, scoring, Random Mock selection and auth flows. A Playwright end-to-end smoke test at the three device sizes. |
| NFR-13 | Theming | Light and dark themes follow the system by default, with a manual toggle (Light / Dark / System) remembered per device. |
| NFR-14 | Cost | Stays within the Cloudflare free or Workers Paid plan limits for a small invite-only group. |

## 9. Design system

The app reuses the **NCA-AIIO Study Page Design System** from the existing hub, where the colour roles are: white ground, green = correct/subject, red = wrong, amber = flagged/added context, blue = info.

### 9.1 Tokens (copied from the hub)

```css
:root{
  color-scheme:light dark;
  --bg:    light-dark(#ffffff,#0f1211);
  --ink:   light-dark(#121614,#e9eeea);
  --mute:  light-dark(#56605a,#a3aea7);
  --line:  light-dark(#dfe4e0,#2a302d);
  --panel: light-dark(#f3f6f2,#171c19);
  --g:#76b900;                                   /* NVIDIA green */
  --gt:    light-dark(#3d6b00,#9bd43a);  --gsoft: light-dark(#eaf5d6,#1e2a10);
  --b:     light-dark(#1666c5,#5aa2f5);  --bsoft: light-dark(#e3eefb,#14233a);
  --a:     light-dark(#a35a00,#f0a848);  --asoft: light-dark(#fff3e0,#2a1f10);
  --r:     light-dark(#c62828,#ff6b6b);  --rsoft: light-dark(#fdecec,#2c1515);
}
:root[data-theme=light]{color-scheme:light}
:root[data-theme=dark]{color-scheme:dark}
```

### 9.2 Typography and shape

- **Fonts:** *Inter Tight* (600/700/800) for headings, scores and counters; *Inter* (400–700) for body text. Both are loaded from Google Fonts, falling back to `system-ui`.
- **Sizes:** body 16.5 px / 1.6; h1 `clamp(30px,4.4vw,44px)`; h2 `clamp(24px,3vw,32px)`; stem 17.5 px / 500; options 15.5 px; big score `clamp(64px,12vw,120px)` / 800, with tabular numbers.
- **Shape:** cards and panels have a 14 px radius; options and buttons 10 px; chips are pill-shaped. Buttons are at least 44 px tall.
- **Layout:** content max width 1180 px, side padding `max(4vw,16px)`. In the player, the question card and a 290 px sticky navigator sit side by side on desktop and stack on tablet portrait and phones.

### 9.3 Components to reuse

`.btn` (primary ink, `ghost`, `quiet`, `warn`), `.chip` (green, `light`, `blue`, `amber`), `.panel`, `.tip`, `.fact` tiles, `.resume` banner, `.dbar` domain bars, sticky `.qhead` with `.prog` bar, `.opt` options (radio/check, `sel`/`right`/`wrong`/`locked` states, `.why` reasons), `.case` panel, `.flag[aria-pressed]`, `.nav` navigator grid (`ans`/`ok`/`bad`/`cur`/`fl` states and legend), `.exp` explanation and `.verdict`, results `.hero` + `.score`, tables with `td.lo`, and `.wk` weak-objective cards.

**New components** in the same style: sign-in and code-entry forms, a 6-cell OTP input, modal and bottom-sheet dialogs, countdown timer (turns amber at ≤ 10 min and red at ≤ 1 min), toasts, admin data tables, upload dropzone with validation list, and line charts / sparklines drawn with the same palette (green for score and target lines, one colour per domain: EAK green, INF blue, OPS amber).

## 10. Architecture and deployment

### 10.1 Proposed stack

| Layer | Choice | Why |
|---|---|---|
| Runtime | **Cloudflare Worker** (TypeScript) with a small router (e.g. Hono) | Same platform as the hub; one deploy unit |
| Front end | **Vite + TypeScript single-page app** (Preact), served as Worker static assets | Light, fast, and enough structure for many screens and auth |
| Database | **Cloudflare D1** (SQLite) | Relational data and joins for trends; Time Travel backups |
| File storage | **Cloudflare R2**, bucket `nca-aiio-quiz-media` | Images from uploaded zips |
| Email | **Cloudflare Email Service** (`send_email` binding), sender `noreply@masaril.dev` | No third-party account. Needs `masaril.dev` set up for sending (SPF/DKIM/DMARC DNS records). |
| Scheduled jobs | **Cron Trigger** every 5 minutes | Auto-submit expired exam sessions; purge expired codes and auth sessions |
| Rate limiting | D1 counters, or the Workers Rate Limiting binding | FR-AUTH-09 |

### 10.2 Configuration

| Name | Type | Value |
|---|---|---|
| `ADMIN_EMAIL` | Worker variable | The owner's admin email (set in the Cloudflare dashboard or `wrangler secret`, not committed) |
| `APP_URL` | var | `https://nca-aiio-quiz.masaril.dev` |
| `MAIL_FROM` | var | `noreply@masaril.dev` |
| `LESSON_BASE_URL` | var | `https://nca-aiio.masaril.dev/` |
| `DB` | D1 binding | `nca-aiio-quiz` |
| `MEDIA` | R2 binding | `nca-aiio-quiz-media` |
| `EMAIL` | send_email binding | |

### 10.3 Deployment

- `wrangler.jsonc` declares the Worker `nca-aiio-quiz`, static assets, bindings, the cron trigger and the route `{ "pattern": "nca-aiio-quiz.masaril.dev", "custom_domain": true }`. Cloudflare creates the DNS record and certificate, since the `masaril.dev` zone is already on the owner's account.
- D1 schema changes go through **migrations** (`migrations/0001_init.sql` …). The seed SQL is generated by the seed script and applied once.
- **Workers Builds** is connected to the GitHub repository and deploys every push to `main`, like the hub. Pull requests get preview deployments.
- Release flow: build and test on a feature branch → pull request → review → merge to `main` → automatic deploy.

### 10.4 Suggested repository layout

```
nca-aiio-quiz/
├── src/
│   ├── worker/            # API routes, auth, scoring, upload parser, cron
│   ├── web/               # SPA: pages, components, styles (design tokens)
│   └── shared/            # Types, taxonomy (domains/objectives), validation
├── migrations/            # D1 SQL migrations
├── scripts/seed/          # Reads nca-aiio question banks → seed SQL
├── tests/                 # Unit + Playwright e2e
├── docs/import-format.md  # Section 7 + sample file
├── wrangler.jsonc
└── nca-aiio-quiz-requirement.md
```

## 11. Data model

D1/SQLite tables. Ids are text (ULIDs) unless noted. All timestamps are UTC ISO strings.

| Table | Key columns | Notes |
|---|---|---|
| `users` | id, email (unique), name, role (`admin`\|`learner`), status (`active`\|`inactive`), invitation_id, created_at, last_active_at | Admin row created from `ADMIN_EMAIL` |
| `invitations` | id, code (unique), note, created_by, created_at, expires_at, status (`active`\|`used`\|`revoked`), used_by, used_at | "Expired" is worked out from `expires_at` |
| `login_codes` | id, email, code_hash, purpose (`login`\|`register`), pending_name, pending_invitation_id, attempts, created_at, expires_at, used_at | One live code per email |
| `auth_sessions` | id, user_id, token_hash, created_at, expires_at, last_seen_at, user_agent | Sliding 30 days |
| `domains` | code (`EAK`…), number (1–3), name, weight, blueprint_count | Reference data |
| `objectives` | code (`EAK-1`…), domain_code, number (`1.1`…), short_name, text, sort | Reference data, 22 rows |
| `question_sets` | id, exam (`NCA-AIIO`), mode (`mock`\|`drill`), title, description, origin (`seed`\|`upload`), source_bank_id, upload_id, sort, status (`active`\|`hidden`\|`deleted`), created_at | Mock sets and drill batches |
| `cases` | id, title, text_md | Shared case studies |
| `questions` | id, set_id, number_in_set, objective_code, domain_code, secondary (JSON), difficulty, type, case_id, case_order, stem_md, options (JSON array of md), answer (JSON array of indexes), why (JSON {index: md}), explanation_md, sources (JSON [{label,url}]), lesson_url, tests, concept, shuffle (bool), stem_norm, status, created_at | `answer` never leaves the server before reveal or finish |
| `uploads` | id, filename, uploaded_by, uploaded_at, mode, set_id, question_count, skipped_duplicates, report (JSON), status | Upload history |
| `quiz_sessions` | id, user_id, kind (`mock`\|`random_mock`\|`drill`\|`retry`), set_id, parent_session_id, submode (`study`\|`exam`), config (JSON: drill filters, retry type), status (`in_progress`\|`completed`), current_index, started_at, deadline_at, finished_at, auto_submitted, elapsed_seconds, score_correct, score_total | Cancel = hard delete |
| `session_items` | session_id, position, question_id, option_order (JSON), selected (JSON), flagged, revealed_at, revealed_before_answer, is_correct, answered_at | One row per question in the session |
| `rate_limits` | key, window_start, count | If the Rate Limiting binding is not used |

**Derived views:** per-user, per-objective accuracy uses each question's latest answer by that user (needed for the "Previously wrong" filter) and per-session aggregates (used for trends).

## 12. API outline

JSON over HTTPS under `/api`. Every endpoint needs a session unless marked public. `admin` = admin role only.

| Method & path | Purpose |
|---|---|
| `POST /api/auth/register/start` (public) | code, name, email → validate invitation, send code |
| `POST /api/auth/login/start` (public) | email → send code (neutral reply) |
| `POST /api/auth/verify` (public) | email, code → create the account if registering, set the cookie |
| `POST /api/auth/logout` · `POST /api/auth/logout-all` | End sessions |
| `GET /api/me` | Current user |
| `GET /api/catalog` | Mock sets with the user's best and last scores, drill pool counts per objective, in-progress sessions |
| `POST /api/sessions` | Start a session: `{kind, setId?, submode, drill:{domains, objectives, count, filter}?, retry:{sessionId, type}?}` |
| `GET /api/sessions/:id` | Session state, questions (no answers), saved answers, flags, position, server time, deadline |
| `PUT /api/sessions/:id/items/:pos` | Save the selection and/or flag |
| `POST /api/sessions/:id/items/:pos/reveal` | Study modes only → returns the answer, explanation, reasons and links |
| `PUT /api/sessions/:id/position` | Save the current question |
| `POST /api/sessions/:id/pause` | Study modes only |
| `POST /api/sessions/:id/finish` | Score the session → results |
| `DELETE /api/sessions/:id` | Cancel (hard delete) |
| `GET /api/sessions/:id/results` | Results payload |
| `GET /api/progress?mode=&submode=&range=` | Trends, objective table, history |
| `POST /api/admin/invitations` · `GET` · `POST /:id/revoke` | Invitations (admin) |
| `GET /api/admin/users` · `GET /:id` · `POST /:id/deactivate` · `POST /:id/activate` | Users (admin) |
| `POST /api/admin/uploads/parse` | Upload the file → validation report and preview token (admin) |
| `POST /api/admin/uploads/:token/commit` | Mapping, destination, title, duplicate policy → import (admin) |
| `GET /api/admin/uploads` | Upload history (admin) |
| `GET /api/admin/sets` · `PATCH /:id` · `DELETE /:id` | Sets (admin) |
| `GET /api/admin/questions` · `GET /:id` · `PATCH /:id` | Questions (admin) |
| `GET /media/*` | Serve R2 images (signed-in users) |

## 13. Screens

| # | Screen | Who | Key content |
|---|---|---|---|
| S1 | Sign in | Public | Email → code entry (6-cell OTP, resend countdown) |
| S2 | Register | Public | Invitation code, name, email → code entry |
| S3 | Home | All | In progress, Mock Exams, Drill, progress summary, exam at a glance |
| S4 | Mock start dialog | All | Study vs Exam, rules, time limit |
| S5 | Drill setup | All | Domains, objectives, count, filter, live match count |
| S6 | Question player | All | Header (progress, timer, controls), question card, action bar, navigator |
| S7 | Finish review dialog | All | Answered / unanswered / flagged with jump links |
| S8 | Results | All | Score hero, summary, topic bars, sub-topic table, weak list, wrong list, flagged list, 3 retry buttons, trend snapshot |
| S9 | My Progress | All | Filters, score trend, topic trend, sub-topic table, weakest callout, coverage, history |
| S10 | Account | All | Name, email, theme, sign out everywhere |
| A1 | Admin · Invitations | Admin | New invitation dialog with WhatsApp message, Copy / Open in WhatsApp; list with status and revoke |
| A2 | Admin · Users | Admin | List, user detail, deactivate/reactivate |
| A3 | Admin · Upload | Admin | Dropzone → validation → mapping → destination → duplicates → import |
| A4 | Admin · Sets & Questions | Admin | Sets list, questions list with filters, preview, hide/delete |
| A5 | Admin · Upload history | Admin | Batches with status and actions |

**Responsive behaviour of the player (S6)**

- **Laptop (≥ 1024 px):** two columns, the question card on the left and a sticky navigator on the right. Pause / Cancel / Finish sit in the header.
- **iPad landscape:** same as laptop with a narrower navigator. **iPad portrait (640–1023 px):** one column, navigator in a slide-over panel opened from the header, larger options.
- **iPhone (< 640 px):** one column. The header holds the progress bar, counter, timer and a "⋯" menu (Pause, Cancel, Finish). A fixed bottom bar holds ◀ Prev · ⚑ Flag · Show answer · Next ▶. The navigator opens as a bottom sheet.

## 14. Acceptance criteria

**Auth**
- AC-01: A user with a valid invitation registers with name and email, gets a 6-digit code by email, enters it, and lands on Home. The invitation then shows **Used** by that user. Trying the same code again shows "already used".
- AC-02: Using an invitation more than 7 days old, or one that was revoked, fails with the right message.
- AC-03: Requesting a login code for an unknown email shows the same neutral message and sends no email.
- AC-04: A code fails after 10 minutes or after 5 wrong entries. Resend is blocked for 60 seconds.
- AC-05: After signing in, closing the browser and returning within 30 days, the user is still signed in. "Sign out everywhere" ends sessions on all devices.
- AC-06: The admin email signs in without an invitation and sees the Admin menu. A learner gets HTTP 403 from every `/api/admin/*` endpoint.

**Admin invitations**
- AC-07: New invitation → the message contains the code, the expiry date and the `/register?code=` link. **Copy message** puts it on the clipboard (verified on iOS Safari). **Open in WhatsApp** opens `wa.me` with the text filled in.

**Mock Exam**
- AC-08: Starting Mock exam 1 in **Exam mode** shows a 60:00 countdown, and Pause and Show answer are absent. Starting the Official Mock in Exam mode shows 30:00.
- AC-09: In Exam mode, closing the browser at 45:00 left and reopening 10 minutes later shows about 35:00 left on the same question. Reopening after the deadline shows auto-submitted results.
- AC-10: A Random Mock has 50 questions with exactly 19/20/11 per domain (given enough pool), and case groups stay together.
- AC-11: In Study mode, Show answer reveals the answer and locks the question. Revealing before choosing marks the question "Revealed" and scores it wrong.

**Drill**
- AC-12: Drill on INF-7 and INF-9 only, 10 questions, returns 10 questions all from those objectives. The "Previously wrong" filter returns only questions whose latest answer by this user was wrong.
- AC-13: Pressing Pause at question 7, closing the browser, reopening and pressing Resume opens question 7 with all answers and flags kept.

**Session controls**
- AC-14: Cancel → confirm deletes the session. It no longer appears in History or trends, and the user is back on Home.
- AC-15: Finish with 3 unanswered and 2 flagged shows those numbers with working links. After finishing, the unanswered questions count as wrong.

**Results and trends**
- AC-16: Results show the score %, the target mark, domain bars, the objective table, the weak list, the wrong list (including unanswered and revealed) and the flagged list. Each of the 3 Retry buttons starts an untimed session with exactly the right questions (no duplicates in "wrong + flagged").
- AC-17: After 3 or more finished sessions, My Progress shows score and topic trends. An objective with 2 of 6 correct in the selected range shows **Weak**; one with only 2 answered shows **Not enough data**.

**Upload**
- AC-18: Uploading a file produced by the `quiz-pdf-to-markdown` skill that passes its validator imports with no errors. Uploading as Mock creates a new set with a time limit of N × 72 s. Uploading as Drill adds the questions to the Drill pool.
- AC-19: A file with a question that has no `[x]` option is rejected with "Q<n>: no correct option" and nothing is imported.
- AC-20: An objective written as `2.5 Identify key components...` maps to INF-5 automatically. An objective with no number asks the admin to map it before import.
- AC-21: Re-uploading the same file reports every question as a duplicate and skips them all by default.
- AC-22: A zip with images shows the images in preview and in the player.

**Seed and non-functional**
- AC-23: After seeding, the admin Sets page shows 6 mock sets (25 + 5 × 50) and 3 drill batches (64 / 80 / 32), 451 questions in total. Case-study questions in Mocks 4 and 5 show their case panel.
- AC-24: The player has no horizontal scrolling and all controls can be reached at 390×844, 820×1180 and 1440×900, in light and dark mode. "Add to Home Screen" on iOS opens the app standalone.
- AC-25: The network tab never contains correct answers for an unrevealed question in study mode, or for any question before finish in exam mode.

## 15. Assumptions, risks and open items

| # | Item | Type | Handling |
|---|---|---|---|
| 1 | The `masaril.dev` zone is on the owner's Cloudflare account (it already serves `nca-aiio.masaril.dev`). | Assumption | Custom domain and Email Service DNS are set up there. |
| 2 | Cloudflare Email Service sending must be enabled and the domain verified (SPF/DKIM/DMARC) before login emails reach Gmail inboxes. | Risk | Set up and test with the admin address before inviting learners. Fallback: Resend, which needs an API key. |
| 3 | Login emails may land in spam at first. | Risk | DMARC alignment, plain-text part, and a sign-in screen note: "Check your spam folder". |
| 4 | Question content is the owner's own work from the hub; NVIDIA names are trademarks. | Assumption | Footer disclaimer copied from the hub ("Unofficial study material…"). |
| 5 | NVIDIA does not publish the real pass mark. | Assumption | 70% is labelled a **practice target**. |
| 6 | Case-study questions in uploads have no structured `case` field. | Limitation | The scenario stays in each question's stem. Uploaded questions are not grouped into cases. |
| 7 | A "Previously wrong" drill can return few questions early on. | UX | The live count shows it, and Start is disabled at 0. |
| 8 | Lesson links depend on nca-aiio.masaril.dev staying up and keeping its anchors. | Dependency | Links are stored as absolute URLs. A broken-link check is a Could-have. |
| 9 | The first push to the empty `nca-aiio-quiz` repository sets its default branch. | Repo | The owner sets `main` as default and protects it before Workers Builds is connected. |

## 16. Decision log

Decisions confirmed by the owner on 2026-12-17.

| # | Decision |
|---|---|
| D-01 | Code lives in **github.com/amiril84/nca-aiio-quiz** and deploys to **nca-aiio-quiz.masaril.dev**. |
| D-02 | NCA-AIIO only, with an `exam` column kept so the app can grow. |
| D-03 | Invitations are single-use, valid 7 days and not tied to an email. The WhatsApp message comes with Copy and `wa.me` buttons. |
| D-04 | Login codes: 6 digits, 10 minutes, 5 attempts, 60 s resend, 30-day device session. |
| D-05 | Email goes out through Cloudflare Email Service from `noreply@masaril.dev`. |
| D-06 | The admin can list users with progress, deactivate and reactivate them, and revoke unused invitations. |
| D-07 | Mock Exams are the fixed sets (Official, Mock 1–5, uploads) **plus** a Random Mock built 19/20/11. |
| D-08 | The exam-mode time limit is always **72 s per question**; the file's `time_limit_minutes` is ignored. |
| D-09 | Drill setup: domains → optional objectives → count (10/20/All) → filter (All / Not answered yet / Previously wrong). |
| D-10 | Questions keep their "Read lesson" link to nca-aiio.masaril.dev. |
| D-11 | Show answer locks the question. Revealing before answering counts as wrong. |
| D-12 | The exam-mode timer runs on the server while the browser is closed, and the exam auto-submits at 0. |
| D-13 | One in-progress session per mock set, one for Random Mock, and one for Drill. Resume from Home. |
| D-14 | Finish shows unanswered and flagged first. Unanswered questions count as wrong. |
| D-15 | Multi-answer questions are all-or-nothing. 70% practice target. Questions and options are shuffled each session. |
| D-16 | Results offer **Retry wrong only**, **Retry flagged only** and **Retry wrong + flagged**. |
| D-17 | Only the primary objective is scored; secondary objectives are shown as info. |
| D-18 | Weak = below 70% with at least 3 questions answered in the selected range. Trends appear on Results and My Progress. |
| D-19 | Uploads use the `quiz-pdf-to-markdown` template, as `.md` or `.zip` with images in R2. |
| D-20 | Upload flow: validate → preview → map objectives by number → choose Drill or Mock → import. |
| D-21 | The admin can view, hide and delete sets and questions. A single-question edit form is nice-to-have. |
| D-22 | The 451 existing questions are seeded by a script straight from the JS banks. |
| D-23 | Dark mode follows the system, with a toggle. |
| D-24 | Lightweight PWA so the app can be added to the iPhone/iPad Home Screen. |
