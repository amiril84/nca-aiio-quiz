import { useState } from 'preact/hooks';
import { api, ApiError } from '../lib/api';
import { navigate } from '../lib/router';
import { Modal, toast } from './ui';

/** Start a session; if one is already in progress for the same slot, ask Resume or Discard (FR-MOCK-07). */
export function useStarter() {
  const [conflict, setConflict] = useState<{ payload: any; sessionId: string } | null>(null);
  const [busy, setBusy] = useState(false);

  const start = async (payload: any) => {
    setBusy(true);
    try {
      const r = await api<{ id: string; note?: string }>('/sessions', { body: payload });
      if (r.note) sessionStorage.setItem(`note:${r.id}`, r.note);
      navigate(`/s/${r.id}`);
    } catch (e) {
      const x = e as ApiError;
      if (x.status === 409 && x.data?.code === 'exists') setConflict({ payload, sessionId: x.data.sessionId });
      else toast(x.message, 'err');
    } finally { setBusy(false); }
  };

  const modal = conflict && (
    <Modal title="You already have this in progress" onClose={() => setConflict(null)}>
      <p>Resume where you left off, or discard that session and start a new one. Discarded answers are deleted.</p>
      <div class="btns">
        <button class="btn warn" disabled={busy} onClick={() => { const p = conflict.payload; setConflict(null); start({ ...p, replace: true }); }}>Discard it and start new</button>
        <button class="btn" data-autofocus onClick={() => { const id = conflict.sessionId; setConflict(null); navigate(`/s/${id}`); }}>Resume it</button>
      </div>
    </Modal>
  );
  return { start, modal, busy };
}

export function MockStartDialog({ title, n, onClose, onStart }: { title: string; n: number; onClose: () => void; onStart: (submode: 'study' | 'exam') => void }) {
  const [mode, setMode] = useState<'study' | 'exam'>('study');
  const minutes = Math.round((n * 72) / 60);
  return (
    <Modal title={`Start ${title}`} onClose={onClose}>
      <p class="small" style={{ marginTop: 0 }}>{n} questions. Choose how you want to take it.</p>
      <div class="choice-grid" role="radiogroup" aria-label="Mode">
        <label class={`check ${mode === 'study' ? 'on' : ''}`}>
          <input type="radio" name="mode" checked={mode === 'study'} onChange={() => setMode('study')} />
          <span class="t"><b>Study mode</b> · untimed<br /><span class="small">Pause any time. Show answer reveals the explanation (a question revealed before you answer counts as wrong).</span></span>
        </label>
        <label class={`check ${mode === 'exam' ? 'on' : ''}`}>
          <input type="radio" name="mode" checked={mode === 'exam'} onChange={() => setMode('exam')} />
          <span class="t"><b>Exam mode</b> · {minutes} minutes<br /><span class="small">Countdown timer, no pause and no Show answer. The timer keeps running if you close the browser, and the exam submits itself at 0.</span></span>
        </label>
      </div>
      <div class="btns">
        <button class="btn quiet" onClick={onClose}>Not now</button>
        <button class="btn" data-autofocus onClick={() => onStart(mode)}>{mode === 'exam' ? `Start ${minutes}-minute exam` : 'Start study mode'}</button>
      </div>
    </Modal>
  );
}
