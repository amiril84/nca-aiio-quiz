// Parser + validator for the Quiz App Markdown import template
// (the template produced by the quiz-pdf-to-markdown skill). Mirrors that skill's validator.
import { matchDomain, matchObjective, normStem, OBJ_BY_CODE } from './taxonomy';

export interface ParsedOption { text: string; correct: boolean; reason?: string }
export interface ParsedQuestion {
  n: number;
  section?: string;
  objective?: string;
  difficulty?: 'easy' | 'medium' | 'hard';
  shuffle: boolean;
  stem: string;
  options: ParsedOption[];
  explanation: string;
  sources: { label: string; url: string }[];
  images: string[];
  objectiveCode: string | null; // auto-matched; may be overridden by admin mapping
  stemNorm: string;
}
export interface ParseResult {
  meta: Record<string, string>;
  questions: ParsedQuestion[];
  errors: string[];
  warnings: string[];
  sections: string[];
  objectives: string[];
  images: string[];
}

const WORDS: Record<string, number> = { two: 2, three: 3, four: 4, five: 5 };

export function parseQuizMarkdown(raw: string): ParseResult {
  const src = raw.replace(/\r\n?/g, '\n').replace(/^\uFEFF/, '');
  const errors: string[] = [], warnings: string[] = [];
  let meta: Record<string, string> = {};
  let body = src;
  const fm = src.match(/^---\n([\s\S]*?)\n---\n/);
  if (!fm) errors.push('File must start with a front-matter block between --- lines.');
  else {
    for (const l of fm[1].split('\n')) {
      const i = l.indexOf(':');
      if (i > 0) meta[l.slice(0, i).trim()] = l.slice(i + 1).trim();
    }
    body = src.slice(fm[0].length);
    if (!meta.title) errors.push('Front matter: title is missing.');
    if (!meta.exam) warnings.push('Front matter: no exam line; confirm this set belongs to NCA-AIIO.');
    else if (meta.exam.toUpperCase() !== 'NCA-AIIO') warnings.push(`Front matter: exam is "${meta.exam}", not NCA-AIIO. Confirm before importing.`);
    if (meta.time_limit_minutes) warnings.push('Front matter: time_limit_minutes is ignored; exam mode always allows 72 seconds per question.');
  }

  const blocks = body.split(/^## (?=Q\d+\s*$)/m);
  const pre = blocks[0];
  const qblocks = blocks.slice(1);
  if (pre.trim()) errors.push('There is text between the front matter and the first "## Q" heading.');
  if (!qblocks.length) errors.push('No questions found (each must start with a line "## Q<number>").');

  const nums: number[] = [];
  const sections = new Set<string>(), objectives = new Set<string>(), allImages = new Set<string>();
  const questions: ParsedQuestion[] = [];

  for (const b of qblocks) {
    const lines = b.split('\n');
    const n = parseInt(lines[0].trim().slice(1), 10);
    nums.push(n);
    const tag = `Q${n}`;
    const rest = lines.slice(1).join('\n');
    if (/^---\s*$/m.test(rest)) errors.push(`${tag}: remove the "---" separator lines between questions.`);
    const ei = rest.indexOf('### Explanation');
    if (ei < 0) { errors.push(`${tag}: missing "### Explanation".`); continue; }
    const qPart = rest.slice(0, ei);
    const expl = rest.slice(ei + '### Explanation'.length).replace(/^---\s*$/gm, '').trim();
    if (!expl) errors.push(`${tag}: explanation is empty.`);

    const ql = qPart.replace(/^\n+|\n+$/g, '').split('\n');
    const m: Record<string, string> = {};
    while (ql.length && /^(section|objective|difficulty|shuffle):/.test(ql[0])) {
      const l = ql.shift()!;
      const i = l.indexOf(':');
      m[l.slice(0, i)] = l.slice(i + 1).trim();
    }
    for (const k of ['section', 'objective']) if (!m[k]) warnings.push(`${tag}: no ${k} (score-by-topic needs it; map it before import).`);
    if (m.section) sections.add(m.section);
    if (m.objective) objectives.add(m.objective);
    let difficulty: ParsedQuestion['difficulty'];
    if (m.difficulty) {
      if (['Easy', 'Medium', 'Hard'].includes(m.difficulty)) difficulty = m.difficulty.toLowerCase() as any;
      else warnings.push(`${tag}: difficulty "${m.difficulty}" is not Easy, Medium or Hard; it is ignored.`);
    }
    if (m.shuffle && m.shuffle !== 'no') errors.push(`${tag}: shuffle may only be "no".`);

    const text = ql.join('\n');
    const firstOpt = text.search(/^- \[[ xX]\] /m);
    const stem = (firstOpt >= 0 ? text.slice(0, firstOpt) : text).trim();
    if (!stem) errors.push(`${tag}: question text is empty.`);
    const options: ParsedOption[] = [];
    if (firstOpt >= 0) {
      for (const l of text.slice(firstOpt).split('\n')) {
        if (!l.trim()) continue;
        const om = l.match(/^- \[([ xX])\] (.+)$/);
        const rm = l.match(/^ {2}> ?(.*)$/);
        if (om) {
          const t = om[2].trim();
          if (/^[A-Fa-f][.)]\s/.test(t)) warnings.push(`${tag}: option starts with a letter label ("${t.slice(0, 12)}..."); remove it, the app adds its own.`);
          if (t.includes('✓')) errors.push(`${tag}: option still contains a ✓ mark.`);
          options.push({ text: t, correct: om[1].toLowerCase() === 'x' });
        } else if (rm && options.length) {
          const o = options[options.length - 1];
          o.reason = o.reason ? `${o.reason} ${rm[1].trim()}` : rm[1].trim();
        } else errors.push(`${tag}: unexpected line among the options: "${l.slice(0, 60)}"`);
      }
    }
    if (options.length < 2) errors.push(`${tag}: needs at least 2 options ("- [ ] ..." lines); found ${options.length}.`);
    const correct = options.filter(o => o.correct).length;
    if (correct === 0) errors.push(`${tag}: no correct option marked with [x].`);
    const cm = stem.match(/\(choose (\w+)\.?\)|select (\w+)\b/i);
    if (cm) {
      const w = (cm[1] || cm[2]).toLowerCase();
      const want = WORDS[w] ?? (/^\d+$/.test(w) ? +w : undefined);
      if (want && want !== correct) errors.push(`${tag}: stem says choose ${want} but ${correct} options are marked [x].`);
    }
    if (/\b(option|answer)s? [A-F]\b/.test(stem + expl) && m.shuffle !== 'no') warnings.push(`${tag}: text refers to an option by letter; add "shuffle: no".`);

    const images: string[] = [];
    const all = [stem, expl, ...options.map(o => o.text + ' ' + (o.reason || ''))].join('\n');
    for (const im of all.matchAll(/!\[[^\]]*\]\(([^)\s]+)\)/g)) { images.push(im[1]); allImages.add(im[1]); }
    for (const u of expl.matchAll(/\]\((\S+?)\)/g)) {
      if (!/^(https?:\/\/|images\/)/.test(u[1])) warnings.push(`${tag}: link "${u[1]}" is neither a web URL nor images/...`);
    }
    const sources: { label: string; url: string }[] = [];
    const sm = expl.match(/\*\*Sources\*\*\s*\n([\s\S]*?)(?:\n\s*\n(?!- )|$)/);
    if (sm) for (const s of sm[1].matchAll(/^- \[([^\]]+)\]\(<?(https?:\/\/[^)>\s]+)>?\)/gm)) sources.push({ label: s[1], url: s[2] });

    questions.push({
      n, section: m.section, objective: m.objective, difficulty, shuffle: m.shuffle !== 'no', stem, options,
      explanation: expl, sources, images, objectiveCode: matchObjective(m.objective) ?? null, stemNorm: normStem(stem),
    });
  }

  const dups = [...new Set(nums.filter((n, i) => nums.indexOf(n) !== i))];
  if (dups.length) errors.push(`Duplicate question numbers: ${dups.sort((a, b) => a - b).join(', ')}`);
  if (nums.length) {
    const max = Math.max(...nums);
    const missing = Array.from({ length: max }, (_, i) => i + 1).filter(i => !nums.includes(i));
    if (missing.length) warnings.push(`Question numbers are not continuous; missing ${missing.join(', ')}`);
  }
  if (meta.questions && /^\d+$/.test(meta.questions) && +meta.questions !== nums.length)
    errors.push(`Front matter says ${meta.questions} questions but the file has ${nums.length}.`);

  return { meta, questions, errors, warnings, sections: [...sections], objectives: [...objectives], images: [...allImages] };
}

/** Auto-mapping for each distinct objective / section value. */
export function autoMapping(r: ParseResult) {
  const objectives: Record<string, string | null> = {};
  for (const o of r.objectives) objectives[o] = matchObjective(o);
  const sections: Record<string, string | null> = {};
  for (const s of r.sections) sections[s] = matchDomain(s);
  return { objectives, sections };
}

/** Resolve the objective code of a question given the admin's mapping (objective value -> code). */
export function resolveObjective(q: ParsedQuestion, objMap: Record<string, string>, perQuestion: Record<string, string>): string | null {
  const k = `Q${q.n}`;
  if (perQuestion[k] && OBJ_BY_CODE[perQuestion[k]]) return perQuestion[k];
  if (q.objective && objMap[q.objective] && OBJ_BY_CODE[objMap[q.objective]]) return objMap[q.objective];
  return q.objectiveCode;
}
