import { useEffect, useRef, useState } from 'preact/hooks';
import { api, ApiError } from '../lib/api';
import { navigate } from '../lib/router';
import { toast, useTitle } from '../components/ui';
import type { Me } from '../main';

function OtpInput({ onComplete, disabled }: { onComplete: (code: string) => void; disabled: boolean }) {
  const [d, setD] = useState(['', '', '', '', '', '']);
  const refs = useRef<(HTMLInputElement | null)[]>([]);
  useEffect(() => { refs.current[0]?.focus(); }, []);
  const set = (i: number, v: string) => {
    const digits = v.replace(/\D/g, '');
    const next = d.slice();
    if (digits.length > 1) { // paste or iOS autofill
      digits.slice(0, 6 - i).split('').forEach((ch, k) => { next[i + k] = ch; });
      setD(next);
      const last = Math.min(5, i + digits.length);
      refs.current[last]?.focus();
    } else {
      next[i] = digits; setD(next);
      if (digits && i < 5) refs.current[i + 1]?.focus();
    }
    if (next.every(x => x)) onComplete(next.join(''));
  };
  return (
    <div class="otp" role="group" aria-label="6-digit code">
      {d.map((v, i) => <input key={i} ref={el => { refs.current[i] = el; }} value={v} disabled={disabled}
        inputMode="numeric" autoComplete={i === 0 ? 'one-time-code' : 'off'} maxLength={i === 0 ? 6 : 1} aria-label={`Digit ${i + 1}`}
        onInput={e => set(i, (e.target as HTMLInputElement).value)}
        onKeyDown={e => { if (e.key === 'Backspace' && !d[i] && i > 0) { refs.current[i - 1]?.focus(); const n = d.slice(); n[i - 1] = ''; setD(n); } }}
        onFocus={e => (e.target as HTMLInputElement).select()} />)}
    </div>
  );
}

export function AuthPage({ onSignedIn }: { onSignedIn: (u: Me) => void }) {
  const q = new URLSearchParams(location.search);
  const [tab, setTab] = useState<'login' | 'register'>(location.pathname === '/register' || q.get('code') ? 'register' : 'login');
  const [step, setStep] = useState<'form' | 'code'>('form');
  const [email, setEmail] = useState('');
  const [name, setName] = useState('');
  const [invite, setInvite] = useState(q.get('code') || '');
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);
  const [wait, setWait] = useState(0);
  const [otpKey, setOtpKey] = useState(0);
  useTitle(tab === 'login' ? 'Sign in' : 'Join with an invitation');

  useEffect(() => { if (wait <= 0) return; const t = setTimeout(() => setWait(wait - 1), 1000); return () => clearTimeout(t); }, [wait]);
  const switchTab = (t: 'login' | 'register') => { setTab(t); setStep('form'); setErr(''); navigate(t === 'register' ? `/register${invite ? `?code=${encodeURIComponent(invite)}` : ''}` : '/login', true); };

  const send = async (e?: Event) => {
    e?.preventDefault();
    setErr(''); setBusy(true);
    try {
      const r = tab === 'login'
        ? await api('/auth/login/start', { body: { email } })
        : await api('/auth/register/start', { body: { email, name, code: invite } });
      if (r.devCode) toast(`Dev mode code: ${r.devCode}`, '', 15000);
      setStep('code'); setWait(60); setOtpKey(k => k + 1);
    } catch (x) {
      const ex = x as ApiError;
      setErr(ex.message);
      if (ex.data?.retryAfter) { setStep('code'); setWait(ex.data.retryAfter); }
    } finally { setBusy(false); }
  };

  const verify = async (code: string) => {
    setErr(''); setBusy(true);
    try {
      const r = await api<{ user: Me }>('/auth/verify', { body: { email, code } });
      onSignedIn(r.user);
    } catch (x) {
      setErr((x as ApiError).message);
      setOtpKey(k => k + 1);
    } finally { setBusy(false); }
  };

  return (
    <div class="wrap">
      <div class="auth">
        <div class="brand" style={{ fontSize: '20px', marginBottom: '6px' }}><i />NCA-AIIO Quiz</div>
        <p class="small" style={{ marginTop: 0 }}>Practice exams and drills for the NVIDIA-Certified Associate: AI Infrastructure and Operations exam.</p>
        <div class="tabs" role="tablist">
          <button role="tab" aria-selected={tab === 'login'} class={tab === 'login' ? 'on' : ''} onClick={() => switchTab('login')}>Sign in</button>
          <button role="tab" aria-selected={tab === 'register'} class={tab === 'register' ? 'on' : ''} onClick={() => switchTab('register')}>I have an invitation code</button>
        </div>
        <div class="card">
          {step === 'form' ? (
            <form onSubmit={send} noValidate>
              {tab === 'register' && <>
                <label class="f" for="inv">Invitation code</label>
                <input id="inv" type="text" value={invite} onInput={e => setInvite((e.target as HTMLInputElement).value.toUpperCase())} placeholder="XXXX-XXXX" autoComplete="off" autoCapitalize="characters" required />
                <label class="f" for="nm">Full name</label>
                <input id="nm" type="text" value={name} onInput={e => setName((e.target as HTMLInputElement).value)} autoComplete="name" required />
              </>}
              <label class="f" for="em">Email</label>
              <input id="em" type="email" value={email} onInput={e => setEmail((e.target as HTMLInputElement).value)} autoComplete="email" inputMode="email" required />
              {err && <p class="err" role="alert">{err}</p>}
              <div class="btns" style={{ marginTop: '18px' }}>
                <button class="btn" type="submit" disabled={busy || !email || (tab === 'register' && (!name || !invite))} style={{ width: '100%' }}>
                  {busy ? 'Sending…' : tab === 'login' ? 'Send login code' : 'Continue'}
                </button>
              </div>
              <p class="small" style={{ marginTop: '14px', marginBottom: 0 }}>
                {tab === 'login' ? 'No password needed. We email you a 6-digit code each time you sign in.' : 'We will email you a 6-digit code to confirm your address.'}
              </p>
            </form>
          ) : (
            <div>
              <p style={{ marginTop: 0 }}>{tab === 'login' ? 'If this email is registered, a code is on its way to' : 'We sent a 6-digit code to'} <b>{email}</b>.</p>
              <p class="small">Enter it below. It expires in 10 minutes. Can't find it? Check your spam folder.</p>
              <OtpInput key={otpKey} onComplete={verify} disabled={busy} />
              {err && <p class="err" role="alert">{err}</p>}
              <div class="btns" style={{ marginTop: '14px' }}>
                <button class="btn ghost" disabled={wait > 0 || busy} onClick={() => send()}>{wait > 0 ? `Resend in ${wait}s` : 'Resend code'}</button>
                <button class="btn quiet" onClick={() => { setStep('form'); setErr(''); }}>Change email</button>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
