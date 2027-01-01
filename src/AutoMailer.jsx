import { useEffect, useState } from 'react';
import MailSchedules from './MailSchedules';

function formatMailerDate(value) {
  if (!value) return '—';
  return new Intl.DateTimeFormat('en-GB', { dateStyle: 'medium', timeStyle: 'short', timeZone: 'Asia/Dhaka' }).format(new Date(value));
}

export default function AutoMailer({ onClose }) {
  const [recipients, setRecipients] = useState('');
  const [scheduleType, setScheduleType] = useState('now');
  const [dailyTime, setDailyTime] = useState('09:00');
  const [localDateTime, setLocalDateTime] = useState('');
  const [status, setStatus] = useState('');
  const [busy, setBusy] = useState(false);
  const [history, setHistory] = useState(null);
  const [activeJobId, setActiveJobId] = useState('');
  const [sendState, setSendState] = useState('idle');
  const [view, setView] = useState('mailer');
  const [logPage, setLogPage] = useState(1);
  const [refreshing, setRefreshing] = useState(false);
  const [schedulesOpen, setSchedulesOpen] = useState(false);
  const [confirmLogId, setConfirmLogId] = useState(null);
  const [resendingId, setResendingId] = useState(null);
  async function refresh(page = logPage) {
    setRefreshing(true);
    try {
      const response = await fetch(`/api/admin/mailer?page=${page}`);
      if (!response.ok) throw new Error('Mail log could not be loaded.');
      setHistory(await response.json());
      setLogPage(page);
    } catch (error) { setStatus(error.message); }
    finally { window.setTimeout(() => setRefreshing(false), 500); }
  }
  useEffect(() => { fetch('/api/admin/mailer').then((response) => response.json()).then(setHistory).catch(() => setStatus('Mail history could not be loaded.')); }, []);
  useEffect(() => { document.body.style.overflow = 'hidden'; return () => { document.body.style.overflow = ''; }; }, []);
  useEffect(() => {
    if (!activeJobId) return undefined;
    const timer = window.setInterval(async () => {
      try {
        const response = await fetch('/api/admin/mailer');
        if (!response.ok) return;
        const result = await response.json();
        setHistory(result);
        const job = result.jobs.find((item) => item.id === activeJobId);
        if (job?.status === 'sent' || job?.status === 'failed') {
          setActiveJobId('');
          setSendState(job.status);
          window.setTimeout(() => setSendState('idle'), job.status === 'sent' ? 2000 : 1000);
        }
      } catch { /* Retain the sending state until the next check. */ }
    }, 800);
    return () => window.clearInterval(timer);
  }, [activeJobId]);

  async function submit(event) {
    event.preventDefault();
    setBusy(true);
    setStatus('');
    if (scheduleType === 'now') setSendState('sending');
    try {
      const response = await fetch('/api/admin/mailer', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ reportType: 'registration-report', recipients, scheduleType, dailyTime, localDateTime }) });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error || 'Mail could not be scheduled.');
      if (scheduleType === 'now') setActiveJobId(result.id);
      else setStatus('Scheduled.');
      setHistory(await (await fetch('/api/admin/mailer')).json());
    } catch (error) { setStatus(error.message); setSendState('failed'); window.setTimeout(() => setSendState('idle'), 1000); }
    finally { setBusy(false); }
  }

  async function cancelJob(id) {
    if (!window.confirm('Cancel this scheduled mail?')) return;
    const response = await fetch(`/api/admin/mailer?id=${encodeURIComponent(id)}`, { method: 'DELETE' });
    const result = await response.json();
    if (!response.ok) { setStatus(result.error || 'Could not cancel scheduled mail.'); return; }
    setHistory(await (await fetch('/api/admin/mailer')).json());
  }

  async function deleteLog(id) {
    const response = await fetch(`/api/admin/mailer?logId=${encodeURIComponent(id)}`, { method: 'DELETE' });
    const result = await response.json();
    if (!response.ok) { setStatus(result.error || 'Log entry could not be deleted.'); return; }
    setConfirmLogId(null);
    await refresh(logPage > 1 && history?.attempts?.length === 1 ? logPage - 1 : logPage);
  }

  async function resend(attempt) {
    if (/\b50[234]\b|timeout/i.test(attempt.message) && !window.confirm('This message may already have been sent. Check Sent Items before resending. Send again?')) return;
    setResendingId(attempt.id);
    setStatus('');
    try {
      const response = await fetch(`/api/admin/mailer?retryId=${encodeURIComponent(attempt.id)}`, { method: 'POST' });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error || 'Mail could not be resent.');
      setActiveJobId(result.id);
      await refresh(logPage);
    } catch (error) { setStatus(error.message); }
    finally { setResendingId(null); }
  }

  return <div className="dialog-backdrop" role="presentation"><section className="dialog mailer-dialog" role="dialog" aria-modal="true" aria-labelledby="mailer-title">
    <button type="button" className="dialog-close" aria-label="Close Auto Mailer" onClick={onClose}>×</button>
    <div className="mailer-tabs"><button type="button" className={view === 'mailer' ? 'is-active' : ''} onClick={() => setView('mailer')}>Auto Mailer</button><button type="button" className={view === 'log' ? 'is-active' : ''} onClick={() => { setView('log'); void refresh(1); }}>Mail Log</button><button type="button" onClick={() => setSchedulesOpen(true)}>Schedules</button></div>
    <div className={`mailer-pages ${view === 'log' ? 'show-log' : ''}`}><div className="mailer-page"><h2 id="mailer-title">Auto Mailer</h2>
    <form id="mailer-form" onSubmit={submit} className="mailer-form">
      <label>What to send<select value="registration-report" disabled><option value="registration-report">Registration report (.xls)</option></select></label>
      <label>Recipients<textarea value={recipients} onChange={(event) => setRecipients(event.target.value)} rows="3" placeholder="name@example.com, another@example.com" required /></label>
      <label>Or upload email list (.txt or .csv)<input type="file" accept=".txt,.csv,text/plain,text/csv" onChange={async (event) => { const file = event.target.files?.[0]; if (!file) return; if (file.size > 100000) { setStatus('Email list must be smaller than 100 KB.'); return; } const contents = await file.text(); setRecipients((current) => [current, contents].filter(Boolean).join(', ')); }} /></label>
      <label>When to send<select value={scheduleType} onChange={(event) => setScheduleType(event.target.value)}><option value="now">Send now</option><option value="daily">Daily</option><option value="custom">Custom date and time</option></select></label>
      {scheduleType === 'daily' && <label>Daily time (Bangladesh)<input type="time" value={dailyTime} onChange={(event) => setDailyTime(event.target.value)} required /></label>}
      {scheduleType === 'custom' && <label>Date and time (Bangladesh)<input type="datetime-local" value={localDateTime} onChange={(event) => setLocalDateTime(event.target.value)} required /></label>}
    </form>
    <footer className="mailer-compose-footer">{history?.configured === false && <p role="status">Microsoft 365 credentials are not configured on the server yet.</p>}{status && <p role="status">{status}</p>}<div className="dialog-actions"><button className="button button-secondary" type="button" onClick={onClose}>Close</button><button className={`button button-primary mailer-submit ${sendState}`} type="submit" form="mailer-form" disabled={busy || Boolean(activeJobId) || history?.configured === false}>{scheduleType !== 'now' ? busy ? 'Saving...' : 'Schedule mail' : sendState === 'sending' ? 'Sending...' : sendState === 'sent' ? 'Sent' : sendState === 'failed' ? 'Failed' : 'Send now'}</button></div></footer>
    </div><div className="mailer-page"><div className="mailer-log-heading"><h2>Mail Log</h2><button className={`mailer-refresh ${refreshing ? 'is-refreshing' : ''}`} type="button" aria-label="Refresh mail log" title="Refresh" onClick={() => refresh()}><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M20 11a8 8 0 1 0-2.5 6M20 4v7h-7" /></svg></button></div>
    <div className="mailer-history">{history?.attempts?.length ? history.attempts.map((attempt, index) => <div key={`${attempt.jobId}-${attempt.attemptedAt}-${index}`}><span>{formatMailerDate(attempt.attemptedAt)}</span><span>{attempt.status === 'accepted' ? 'Accepted' : 'Failed'}</span><small>{attempt.recipient || history.jobs.find((job) => job.id === attempt.jobId)?.recipients.join(', ')}</small>{attempt.status === 'failed' && <small>{attempt.message}</small>}<div className="mailer-log-actions">{attempt.canRetry && <button className="mailer-resend-button" type="button" disabled={resendingId === attempt.id} onClick={() => resend(attempt)}>{resendingId === attempt.id ? "Sending..." : "Try resend"}</button>}{confirmLogId === attempt.id ? <><button className="mailer-icon-button" type="button" aria-label="Cancel deletion" onClick={() => setConfirmLogId(null)}>x</button><button className="mailer-icon-button" type="button" aria-label="Confirm log deletion" onClick={() => deleteLog(attempt.id)}>✓</button></> : <button className="mailer-icon-button" type="button" aria-label="Delete log entry" onClick={() => setConfirmLogId(attempt.id)}>x</button>}</div></div>) : <p>No mail attempts yet.</p>}</div>
    <footer className="mailer-log-footer"><div className="mailer-pagination"><button type="button" className="button button-secondary" disabled={logPage <= 1 || refreshing} onClick={() => refresh(logPage - 1)}>Previous</button><span>{logPage} / {history?.totalPages || 1}</span><button type="button" className="button button-secondary" disabled={logPage >= (history?.totalPages || 1) || refreshing} onClick={() => refresh(logPage + 1)}>Next</button></div>
    <div className="mailer-totals"><span>Accepted: {history?.counts?.successful || 0}</span><span>Failed: {history?.counts?.failed || 0}</span></div></footer>
    </div></div>
    {schedulesOpen && <MailSchedules jobs={history?.jobs || []} onClose={() => setSchedulesOpen(false)} onRefresh={() => refresh(logPage)} />}
  </section></div>;
}

