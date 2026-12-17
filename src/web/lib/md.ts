import { Marked } from 'marked';

const esc = (s: string) => s.replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]!));
const safeUrl = (u: string) => /^(https?:\/\/|\/media\/|mailto:)/i.test(u.trim());

const md = new Marked({ gfm: true, breaks: false });
md.use({
  renderer: {
    html({ text }) { return esc(text); },
    link({ href, title, tokens }) {
      const inner = this.parser.parseInline(tokens);
      if (!safeUrl(href)) return inner;
      return `<a href="${esc(href)}" target="_blank" rel="noopener noreferrer"${title ? ` title="${esc(title)}"` : ''}>${inner}</a>`;
    },
    image({ href, text }) {
      if (!safeUrl(href)) return esc(text);
      return `<img src="${esc(href)}" alt="${esc(text)}" loading="lazy">`;
    },
  },
});

/** Render question text: 'md' = sanitised Markdown, 'plain' = escaped text with paragraphs. */
export function render(text: string, fmt: string = 'md', inline = false): string {
  if (!text) return '';
  if (fmt === 'plain') {
    const paras = text.split(/\n\s*\n/).map(p => esc(p).replace(/\n/g, '<br>'));
    return inline ? paras.join('<br><br>') : paras.map(p => `<p>${p}</p>`).join('');
  }
  return (inline ? md.parseInline(text) : md.parse(text)) as string;
}
