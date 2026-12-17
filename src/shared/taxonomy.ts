// Exam taxonomy for NCA-AIIO: Topic = domain, Sub-topic = objective.
export type DomainCode = 'EAK' | 'INF' | 'OPS';

export interface Domain { code: DomainCode; number: number; name: string; weight: number; blueprint: number; color: string }
export interface Objective { code: string; domain: DomainCode; number: string; short: string; text: string }

export const DOMAINS: Domain[] = [
  { code: 'EAK', number: 1, name: 'Essential AI Knowledge', weight: 38, blueprint: 19, color: 'var(--g)' },
  { code: 'INF', number: 2, name: 'AI Infrastructure', weight: 40, blueprint: 20, color: 'var(--b)' },
  { code: 'OPS', number: 3, name: 'AI Operations', weight: 22, blueprint: 11, color: 'var(--a)' },
];

export const OBJECTIVES: Objective[] = [
  ['EAK-1', '1.1', 'NVIDIA software stack', 'Describe the NVIDIA software stack used in an AI environment.'],
  ['EAK-2', '1.2', 'Training vs inference', 'Compare and contrast training and inference architecture requirements and considerations.'],
  ['EAK-3', '1.3', 'AI, ML and DL', 'Differentiate the concepts of AI, machine learning, and deep learning.'],
  ['EAK-4', '1.4', 'Why AI is accelerating', 'Explain the factors contributing to recent rapid improvements and adoption of AI.'],
  ['EAK-5', '1.5', 'AI use cases and industries', 'Explain the key AI use cases and industries.'],
  ['EAK-6', '1.6', 'NVIDIA solutions', 'Explain the purpose and use case of various NVIDIA solutions.'],
  ['EAK-7', '1.7', 'AI life-cycle software', 'Describe the software components related to the life cycle of AI development and deployment.'],
  ['EAK-8', '1.8', 'GPU vs CPU architecture', 'Compare and contrast GPU and CPU architectures.'],
  ['INF-1', '2.1', 'Hardware for training', 'Identify hardware requirements for specific AI training task use cases.'],
  ['INF-2', '2.2', 'Scaling GPU infrastructure', 'Scale a GPU infrastructure for different use cases.'],
  ['INF-3', '2.3', 'Power and cooling', 'Identify key concepts and high-level specifications related to power and cooling requirements within a data center.'],
  ['INF-4', '2.4', 'On-prem vs cloud', 'Articulate the key advantages, challenges, and considerations related to on-prem vs cloud infrastructures.'],
  ['INF-5', '2.5', 'Cluster components', 'Identify key components and considerations of a cluster of an accelerated infrastructure.'],
  ['INF-6', '2.6', 'Facility requirements', 'Identify facility requirements.'],
  ['INF-7', '2.7', 'Networking requirements', 'Determine networking requirements for AI workloads.'],
  ['INF-8', '2.8', 'Networking protocols', 'Identify and describe data center networking protocols and key concepts.'],
  ['INF-9', '2.9', 'High-speed network options', 'Identify high-speed data center network options and their use cases.'],
  ['INF-10', '2.10', 'DPUs', 'Explain the purpose and benefits of a DPU in a data center.'],
  ['OPS-1', '3.1', 'Management and monitoring', 'Describe AI data center management and monitoring essentials.'],
  ['OPS-2', '3.2', 'Orchestration and scheduling', 'Describe AI cluster orchestration and job scheduling essentials.'],
  ['OPS-3', '3.3', 'GPU monitoring metrics', 'Articulate the key measures and criteria related to monitoring GPUs.'],
  ['OPS-4', '3.4', 'Virtualizing accelerated infra', 'Identify the key considerations for virtualizing accelerated infrastructure.'],
].map(([code, number, short, text]) => ({ code, number, short, text, domain: code.split('-')[0] as DomainCode }));

export const OBJ_BY_CODE: Record<string, Objective> = Object.fromEntries(OBJECTIVES.map(o => [o.code, o]));
export const OBJ_BY_NUMBER: Record<string, Objective> = Object.fromEntries(OBJECTIVES.map(o => [o.number, o]));
export const DOMAIN_BY_CODE: Record<string, Domain> = Object.fromEntries(DOMAINS.map(d => [d.code, d]));

export const SECONDS_PER_QUESTION = 72;
export const TARGET_PCT = 70;
export const WEAK_MIN_ANSWERED = 3;

export const TYPE_LABEL: Record<string, string> = {
  scenario: 'Scenario', tradeoff: 'Best choice', trap: 'Exam trap', compare: 'Compare', multi: 'Select all',
  recall: 'Recall', case: 'Case study', troubleshoot: 'Troubleshooting', design: 'Design / sizing', concept: 'Concept check',
};

/** Normalise a stem for duplicate detection: lower case, no punctuation, collapsed whitespace. */
export function normStem(s: string): string {
  return s.toLowerCase().replace(/[^\p{L}\p{N}\s]/gu, ' ').replace(/\s+/g, ' ').trim();
}

/** Map a free-text objective value ("2.5 Identify key...", "Objective 2.5", "INF-5") to an objective code. */
export function matchObjective(v: string | undefined): string | null {
  if (!v) return null;
  const t = v.trim();
  const code = t.match(/^(EAK|INF|OPS)-(\d{1,2})\b/i);
  if (code) { const c = `${code[1].toUpperCase()}-${+code[2]}`; return OBJ_BY_CODE[c] ? c : null; }
  const num = t.match(/(?:^|[^\d.])([123])\.(\d{1,2})(?![\d])/) || t.match(/^([123])\.(\d{1,2})/);
  if (num) { const o = OBJ_BY_NUMBER[`${num[1]}.${+num[2]}`]; if (o) return o.code; }
  const lc = t.toLowerCase().replace(/^[\d.\s]+/, '');
  const byText = OBJECTIVES.find(o => o.text.toLowerCase().replace(/\.$/, '') === lc.replace(/\.$/, '') || o.short.toLowerCase() === lc);
  return byText ? byText.code : null;
}

/** Map a section value ("1", "Domain 2", "AI Operations", "EAK") to a domain code. */
export function matchDomain(v: string | undefined): DomainCode | null {
  if (!v) return null;
  const t = v.trim().toLowerCase();
  for (const d of DOMAINS) {
    if (t === d.code.toLowerCase() || t.includes(d.name.toLowerCase())) return d.code;
  }
  const n = t.match(/^(?:domain|section|part|module|chapter)?\s*([123])\b/);
  if (n) return DOMAINS[+n[1] - 1].code;
  return null;
}
