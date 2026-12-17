# Question import format

Admins add questions in **Admin → Upload**. The file uses the same Markdown template that the `quiz-pdf-to-markdown` skill writes, so its output can be uploaded as is. A ready example is served at [`/import-sample.md`](../src/web/public/import-sample.md).

Upload either:

- one `.md` file, or
- a `.zip` holding one `.md` file and an `images/` folder (PNG, JPEG, GIF, WebP or SVG). The whole upload can be at most 10 MB.

When you upload, you choose whether the set goes to **Mock Exam** (as its own set, and into the Random Mock pool) or to **Drill**.

## Layout

```markdown
---
title: Set title shown to learners
exam: NCA-AIIO
source_files: original.pdf
questions: 2
---

## Q1
section: AI Infrastructure
objective: 2.10 Explain the purpose and benefits of a DPU in a data center.
difficulty: Easy

Question text (Markdown). Images: ![diagram](images/q1.png)

- [ ] Wrong option
  > Optional note on why this option is wrong.
- [x] Correct option
- [ ] Another wrong option

### Explanation
Why the answer is right. Markdown, links and images are allowed.

## Q2
...
```

## Rules

| Part | Rule |
|---|---|
| Front matter | Required, between `---` lines. `title` is required. `questions` must equal the number of `## Q` blocks. `exam` should be `NCA-AIIO`. `time_limit_minutes` is ignored: exam mode always gives 72 seconds per question. |
| Question heading | `## Q<number>`, numbers unique. Don't put `---` separators between questions. |
| Metadata lines | Directly under the heading: `section`, `objective`, `difficulty` (`Easy`, `Medium` or `Hard`) and `shuffle: no` (keeps option order, for options such as "Both A and B"). |
| Options | At least 2, written `- [ ] text` or `- [x] text`, with no letter labels (the app adds A, B, C…). At least one `[x]`. Several `[x]` make a multi-answer question; if the stem says "Choose two", exactly two must be marked. |
| Option notes | Optional `  > ...` line under an option, shown after the answer is revealed. |
| Explanation | `### Explanation` is required and must not be empty. |
| Links | Web URLs (`https://...`) or `images/...` files from the zip. Raw HTML is shown as text. |

## Mapping to the exam blueprint

`section` is matched to a domain (Essential AI Knowledge, AI Infrastructure, AI Operations) and `objective` to one of the 22 NCA-AIIO objectives, by code (`2.10`), number or text. Anything that doesn't match is shown in the **Mapping** step, where you choose the domain or objective by hand, for the whole file or per question. A question without an objective can still be imported, but it won't count in score-by-topic.

## Validation

The upload page shows **errors** (the file can't be imported until they're fixed) and **warnings** (it can be imported after you've checked them). It also flags questions whose text matches a question already in the bank; you choose to skip or import them.
