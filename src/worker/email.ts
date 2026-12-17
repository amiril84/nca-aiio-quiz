import type { Env } from './util';

const escHtml = (s: string) => s.replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]!));

export async function sendLoginCode(env: Env, to: string, name: string | undefined, code: string) {
  const hi = name ? `Hi ${name},` : 'Hi,';
  const text = `${hi}

Your NCA-AIIO Quiz login code is:

    ${code}

This code expires in 10 minutes and can be used once.

If you didn't request this, you can ignore this email.

NCA-AIIO Quiz
${env.APP_URL}
`;
  const html = `<!doctype html><html><body style="margin:0;background:#f3f6f2;font-family:Inter,Segoe UI,Helvetica,Arial,sans-serif;color:#121614">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0"><tr><td align="center" style="padding:32px 16px">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:480px;background:#ffffff;border-radius:14px;border:1px solid #dfe4e0">
<tr><td style="padding:28px 28px 8px"><div style="font-weight:800;font-size:18px"><span style="color:#76b900">■</span> NCA-AIIO Quiz</div></td></tr>
<tr><td style="padding:8px 28px 0;font-size:16px;line-height:1.6">${escHtml(hi)}<br>Your login code is:</td></tr>
<tr><td style="padding:16px 28px"><div style="font-size:36px;font-weight:800;letter-spacing:8px;background:#eaf5d6;color:#3d6b00;border-radius:10px;padding:14px 18px;text-align:center;font-family:Menlo,Consolas,monospace">${code}</div></td></tr>
<tr><td style="padding:0 28px 8px;font-size:15px;color:#56605a;line-height:1.6">This code expires in 10 minutes and can be used once.</td></tr>
<tr><td style="padding:8px 28px 28px;font-size:13px;color:#56605a;line-height:1.6">If you didn't request this, you can ignore this email.<br><a href="${escHtml(env.APP_URL)}" style="color:#3d6b00">${escHtml(env.APP_URL.replace(/^https?:\/\//, ''))}</a></td></tr>
</table></td></tr></table></body></html>`;
  if (env.DEV_ECHO_CODES === '1' && !env.EMAIL) { console.log(`[dev] login code for ${to}: ${code}`); return; }
  await env.EMAIL.send({
    from: { email: env.MAIL_FROM_ADDRESS, name: env.MAIL_FROM_NAME },
    to,
    subject: `Your NCA-AIIO Quiz login code: ${code}`,
    text,
    html,
  });
}
