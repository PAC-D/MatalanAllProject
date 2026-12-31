import { useState } from 'react';

const localDateTime = (value) => value
  ? new Intl.DateTimeFormat('sv-SE', { timeZone: 'Asia/Dhaka', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).format(new Date(value)).replace(' ', 'T')
  : '';

export default function MailSchedules({ jobs, onClose, onRefresh }) {
  const [editing, setEditing] = useState(null);
  const [confirmId, setConfirmId] = useState('');
  const [recipients, setRecipients] = useState('');
  const [scheduleType, setScheduleType] = useState('daily');
  const [dailyTime, setDailyTime] = useState('09:00');
  const [dateTime, setDateTime] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const scheduled = jobs.filter((job) => job.status === 'scheduled');

  function openForm(job = null) {
    setEditing(job || 'new');
    setRecipients(job?.recipients.join(', ') || '');
    setScheduleType(job?.scheduleType || 'daily');
    setDailyTime(job?.dailyTime || '09:00');
    setDateTime(localDateTime(job?.nextRunAt));
    setError('');
  }

  async function save(event) {
    event.preventDefault();
    setBusy(true);
    setError('');
    try {
      const url = editing === 'new' ? '/api/admin/mailer' : `/api/admin/mailer?id=${encodeURIComponent(editing.id)}`;
      const response = await fetch(url, { method: editing === 'new' ? 'POST' : 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ reportType: 'registration-report', recipients, scheduleType, dailyTime, localDateTime: dateTime }) });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error || 'Schedule could not be saved.');
      await onRefresh();
      setEditing(null);
    } catch (failure) { setError(failure.message); }
    finally { setBusy(false); }
  }

  async function remove(id) {
    setBusy(true);
    try {
      const response = await fetch(`/api/admin/mailer?id=${encodeURIComponent(id)}`, { method: 'DELETE' });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error || 'Schedule could not be deleted.');
      await onRefresh();
      setConfirmId('');
    } catch (failure) { setError(failure.message); }
    finally { setBusy(false); }
  }

  return <div className="mailer-schedule-backdrop" role="presentation"><section className="mailer-schedule-dialog" role="dialog" aria-modal="true" aria-labelledby="schedule-title">
    <button className="mailer-icon-button schedule-close" type="button" aria-label="Close schedules" onClick={onClose}>x</button>
    <h2 id="schedule-title">Scheduled mail</h2>
    {editing ? <form className="mailer-form schedule-form" onSubmit={save}>
      <label>Recipients<textarea rows="3" value={recipients} onChange={(event) => setRecipients(event.target.value)} required /></label>
      <label>When to send<select value={scheduleType} onChange={(event) => setScheduleType(event.target.value)}><option value="daily">Daily</option><option value="custom">Custom date and time</option></select></label>
      {scheduleType === 'daily' ? <label>Daily time (Bangladesh)<input type="time" value={dailyTime} onChange={(event) => setDailyTime(event.target.value)} required /></label> : <label>Date and time (Bangladesh)<input type="datetime-local" value={dateTime} onChange={(event) => setDateTime(event.target.value)} required /></label>}
      {error && <p role="alert">{error}</p>}
      <div className="schedule-actions"><button type="button" onClick={() => setEditing(null)}>Back</button><button type="submit" disabled={busy}>{busy ? 'Saving...' : 'Save schedule'}</button></div>
    </form> : <>
      <button className="schedule-add" type="button" onClick={() => openForm()}>+ New schedule</button>
      {error && <p role="alert">{error}</p>}
      <div className="schedule-list">{scheduled.length ? scheduled.map((job) => <div className="schedule-row" key={job.id}>
        <div><strong>{job.scheduleType === 'daily' ? `Daily at ${job.dailyTime}` : localDateTime(job.nextRunAt).replace('T', ' ')}</strong><small>{job.recipients.join(', ')}</small></div>
        {confirmId === job.id ? <div className="schedule-row-actions"><button className="mailer-icon-button" type="button" aria-label="Cancel deletion" onClick={() => setConfirmId('')}>x</button><button className="mailer-icon-button" type="button" aria-label="Confirm deletion" disabled={busy} onClick={() => remove(job.id)}>✓</button></div> : <div className="schedule-row-actions"><button type="button" onClick={() => openForm(job)}>Edit</button><button className="mailer-icon-button" type="button" aria-label="Delete schedule" onClick={() => setConfirmId(job.id)}>x</button></div>}
      </div>) : <p>No scheduled mail.</p>}</div>
    </>}
  </section></div>;
}

