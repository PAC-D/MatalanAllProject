import { randomUUID } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { buildRegistrationReportWorkbook } from '../src/utils/exportRegistrationReportExcel.js';

const zone = 'Asia/Dhaka';
const emailPattern = /^[^\s@,;]+@[^\s@,;]+\.[^\s@,;]+$/;

export function parseRecipients(value) {
  const entries = (Array.isArray(value) ? value : String(value || '').split(/[\s,;]+/)).map((entry) => String(entry).trim().replace(/^['"]|['"]$/g, '')).filter((entry) => entry && entry.toLowerCase() !== 'email');
  const unique = [...new Set(entries.map((entry) => entry.toLowerCase()))];
  if (!unique.length || unique.length > 50 || unique.some((entry) => !emailPattern.test(entry))) throw new Error('Enter 1-50 valid email addresses, separated by commas, spaces or new lines.');
  return unique;
}

function localDate(date) {
  const parts = new Intl.DateTimeFormat('en-CA', { timeZone: zone, year: 'numeric', month: '2-digit', day: '2-digit' }).formatToParts(date);
  return `${parts.find((part) => part.type === 'year').value}-${parts.find((part) => part.type === 'month').value}-${parts.find((part) => part.type === 'day').value}`;
}

function nextDaily(time, after = new Date()) {
  const today = localDate(after);
  const scheduled = new Date(`${today}T${time}:00+06:00`);
  if (scheduled > after) return scheduled.toISOString();
  return new Date(scheduled.getTime() + 86400000).toISOString();
}

export function createMailer(database, getRegistrations, options = {}) {
  function credentials() {
    const file = process.env.MAIL_CONFIG_FILE ? readFileSync(process.env.MAIL_CONFIG_FILE, 'utf8') : '';
    const field = (label) => file.split(/\r?\n/).find((line) => line.toLowerCase().startsWith(`${label.toLowerCase()}:`))?.split(':').slice(1).join(':').trim() || '';
    return { tenant: process.env.MAIL_TENANT_ID || field('Tenant ID'), client: process.env.MAIL_CLIENT_ID || field('Application (client) ID'), secret: process.env.MAIL_CLIENT_SECRET || field('Client secret') };
  }
  database.exec(`
    CREATE TABLE IF NOT EXISTS mail_jobs (
      id TEXT PRIMARY KEY, report_type TEXT NOT NULL, recipients TEXT NOT NULL,
      schedule_type TEXT NOT NULL, daily_time TEXT NOT NULL DEFAULT '',
      next_run_at TEXT, status TEXT NOT NULL, created_at TEXT NOT NULL,
      last_sent_at TEXT, last_error TEXT NOT NULL DEFAULT ''
    );
    CREATE TABLE IF NOT EXISTS mail_attempts (
      id INTEGER PRIMARY KEY AUTOINCREMENT, job_id TEXT NOT NULL REFERENCES mail_jobs(id) ON DELETE CASCADE,
      attempted_at TEXT NOT NULL, status TEXT NOT NULL, message TEXT NOT NULL DEFAULT ''
    );
    CREATE INDEX IF NOT EXISTS idx_mail_jobs_due ON mail_jobs(status, next_run_at);
    CREATE TABLE IF NOT EXISTS mail_threads (
      recipient TEXT PRIMARY KEY, message_id TEXT NOT NULL
    );
    CREATE TABLE IF NOT EXISTS mail_dispatches (
      job_id TEXT NOT NULL REFERENCES mail_jobs(id) ON DELETE CASCADE,
      run_key TEXT NOT NULL, recipient TEXT NOT NULL, status TEXT NOT NULL,
      PRIMARY KEY (job_id, run_key, recipient)
    );
  `);
  if (!database.prepare('PRAGMA table_info(mail_jobs)').all().some((column) => column.name === 'run_key')) database.exec('ALTER TABLE mail_jobs ADD COLUMN run_key TEXT');
  if (!database.prepare('PRAGMA table_info(mail_attempts)').all().some((column) => column.name === 'recipient')) database.exec("ALTER TABLE mail_attempts ADD COLUMN recipient TEXT NOT NULL DEFAULT ''");
  if (!database.prepare('PRAGMA table_info(mail_attempts)').all().some((column) => column.name === 'retry_job_id')) database.exec('ALTER TABLE mail_attempts ADD COLUMN retry_job_id TEXT');
  const list = database.prepare('SELECT * FROM mail_jobs ORDER BY created_at DESC');
  const due = database.prepare("SELECT * FROM mail_jobs WHERE status = 'scheduled' AND next_run_at <= ? ORDER BY next_run_at LIMIT 10");
  const claim = database.prepare("UPDATE mail_jobs SET status = 'sending' WHERE id = ? AND status IN ('scheduled', 'pending')");
  const attempts = database.prepare('SELECT id, job_id AS jobId, attempted_at AS attemptedAt, status, message, recipient, retry_job_id AS retryJobId FROM mail_attempts ORDER BY id DESC LIMIT 10 OFFSET ?');
  const newerAccepted = database.prepare("SELECT 1 FROM mail_attempts WHERE job_id = ? AND id > ? AND status = 'accepted' AND (recipient = ? OR recipient = '' OR ? = '') LIMIT 1");
  const attemptTotal = database.prepare('SELECT COUNT(*) AS total FROM mail_attempts');
  const attemptCounts = database.prepare("SELECT SUM(CASE WHEN status = 'accepted' THEN 1 ELSE 0 END) AS successful, SUM(CASE WHEN status = 'failed' THEN 1 ELSE 0 END) AS failed FROM mail_attempts");
  for (const interrupted of database.prepare("SELECT * FROM mail_jobs WHERE status = 'sending'").all()) {
    const next = interrupted.schedule_type === 'daily' ? nextDaily(interrupted.daily_time) : null;
    database.prepare('UPDATE mail_jobs SET status = ?, next_run_at = ?, run_key = NULL, last_error = ? WHERE id = ?').run(next ? 'scheduled' : 'failed', next, 'Previous send was interrupted; delivery is unconfirmed. Check Sent Items.', interrupted.id);
    database.prepare('INSERT INTO mail_attempts (job_id, attempted_at, status, message) VALUES (?, ?, ?, ?)').run(interrupted.id, new Date().toISOString(), 'failed', 'Previous send was interrupted; delivery is unconfirmed. Check Sent Items.');
  }
  let processing = false;

  function publicJobs(page = 1) {
    const access = credentials();
    const counts = attemptCounts.get();
    const safePage = Number.isInteger(page) && page > 0 ? Math.min(page, 100000) : 1;
    const total = attemptTotal.get().total;
    return { jobs: list.all().map((job) => ({ id: job.id, reportType: job.report_type, recipients: JSON.parse(job.recipients), scheduleType: job.schedule_type, dailyTime: job.daily_time, nextRunAt: job.next_run_at, status: job.status, lastSentAt: job.last_sent_at, lastError: job.last_error })), attempts: attempts.all((safePage - 1) * 10).map((attempt) => ({ ...attempt, canRetry: attempt.status === 'failed' && !attempt.retryJobId && !attempt.message.startsWith('Previous send was interrupted') && !newerAccepted.get(attempt.jobId, attempt.id, attempt.recipient, attempt.recipient) })), page: safePage, totalPages: Math.max(1, Math.ceil(total / 10)), counts: { successful: counts.successful || 0, failed: counts.failed || 0 }, timeZone: zone, configured: Boolean(options.configured ?? (access.tenant && access.client && access.secret)) };
  }

  async function send(job) {
    const { tenant, client, secret } = credentials();
    const sender = process.env.MAIL_FROM || 'no-reply.registration@pac-d.com';
    const mailbox = process.env.MAIL_MAILBOX || 'info@pac-d.com';
    if (!tenant || !client || !secret) throw new Error('Microsoft 365 mail credentials are not configured.');
    const tokenResponse = await fetch(`https://login.microsoftonline.com/${encodeURIComponent(tenant)}/oauth2/v2.0/token`, { method: 'POST', body: new URLSearchParams({ client_id: client, client_secret: secret, scope: 'https://graph.microsoft.com/.default', grant_type: 'client_credentials' }) });
    if (!tokenResponse.ok) throw new Error(`Microsoft 365 sign-in failed (${tokenResponse.status}).`);
    const token = (await tokenResponse.json()).access_token;
    const generatedAt = new Date();
    const mailBody = `Dear Concern,\n\nPlease find the attached updated Matalan Registration Report dated ${localDate(generatedAt)}.\n\nThis is an automatically generated email from the PAC-D registration system.\n\nRegards,\n\n\nTeam Pac-D`;
    const workbook = buildRegistrationReportWorkbook(getRegistrations(), generatedAt);
    const attachment = Buffer.from(workbook, 'utf8').toString('base64');
    if (process.env.MAIL_THREADING_ENABLED !== '1') {
      const response = await fetch(`https://graph.microsoft.com/v1.0/users/${encodeURIComponent(mailbox)}/sendMail`, { method: 'POST', headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' }, body: JSON.stringify({ message: { subject: `Matalan registration report - ${localDate(generatedAt)}`, from: { emailAddress: { address: sender } }, body: { contentType: 'Text', content: mailBody }, toRecipients: JSON.parse(job.recipients).map((address) => ({ emailAddress: { address } })), attachments: [{ '@odata.type': '#microsoft.graph.fileAttachment', name: `matalan-registration-report-${localDate(generatedAt)}.xls`, contentType: 'application/vnd.ms-excel', contentBytes: attachment }] }, saveToSentItems: true }) });
      if (!response.ok) throw new Error(response.status >= 500 ? `Microsoft Graph returned ${response.status}; delivery is unconfirmed. Check Sent Items before resending.` : `Microsoft Graph rejected the message (${response.status}): ${(await response.text()).slice(0, 250)}`);
      database.prepare('INSERT INTO mail_attempts (job_id, attempted_at, status, message) VALUES (?, ?, ?, ?)').run(job.id, new Date().toISOString(), 'accepted', 'Accepted by Microsoft Graph; final delivery is not confirmed.');
      return;
    }
    const base = `https://graph.microsoft.com/v1.0/users/${encodeURIComponent(mailbox)}/messages`;
    const headers = { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json', Prefer: 'IdType="ImmutableId"' };
    async function graph(path, method, body) {
      const response = await fetch(`${base}${path}`, { method, headers, ...(body === undefined ? {} : { body: JSON.stringify(body) }) });
      if (!response.ok) throw new Error(response.status >= 500 ? `Microsoft Graph returned ${response.status}; delivery is unconfirmed. Check Sent Items before resending.` : `Microsoft Graph rejected the message (${response.status}): ${(await response.text()).slice(0, 250)}`);
      return response.status === 202 || response.status === 204 ? null : response.json();
    }
    const runKey = job.run_key || job.next_run_at || job.created_at;
    const recipients = JSON.parse(job.recipients);
    let failures = 0;
    for (const recipient of recipients) {
      if (database.prepare("SELECT 1 FROM mail_dispatches WHERE job_id = ? AND run_key = ? AND recipient = ? AND status = 'accepted'").get(job.id, runKey, recipient)) continue;
      try {
        const address = [{ emailAddress: { address: recipient } }];
        const thread = database.prepare('SELECT message_id FROM mail_threads WHERE recipient = ?').get(recipient);
        let draft;
        if (thread) {
          draft = await graph(`/${encodeURIComponent(thread.message_id)}/createReplyAll`, 'POST');
          // A reply-all draft can include the sender. Explicitly retain only this recipient.
          await graph(`/${encodeURIComponent(draft.id)}`, 'PATCH', { toRecipients: address, ccRecipients: [], bccRecipients: [], from: { emailAddress: { address: sender } }, body: { contentType: 'Text', content: mailBody } });
        } else {
          draft = await graph('', 'POST', { subject: 'Matalan Daily Registration Report Update', from: { emailAddress: { address: sender } }, toRecipients: address, body: { contentType: 'Text', content: mailBody } });
        }
        await graph(`/${encodeURIComponent(draft.id)}/attachments`, 'POST', { '@odata.type': '#microsoft.graph.fileAttachment', name: `matalan-registration-report-${localDate(generatedAt)}.xls`, contentType: 'application/vnd.ms-excel', contentBytes: attachment });
        await graph(`/${encodeURIComponent(draft.id)}/send`, 'POST');
        if (!thread) database.prepare('INSERT OR IGNORE INTO mail_threads (recipient, message_id) VALUES (?, ?)').run(recipient, draft.id);
        database.prepare("INSERT INTO mail_dispatches (job_id, run_key, recipient, status) VALUES (?, ?, ?, 'accepted') ON CONFLICT(job_id, run_key, recipient) DO UPDATE SET status = 'accepted'").run(job.id, runKey, recipient);
        database.prepare('INSERT INTO mail_attempts (job_id, attempted_at, status, message, recipient) VALUES (?, ?, ?, ?, ?)').run(job.id, new Date().toISOString(), 'accepted', 'Accepted by Microsoft Graph; final delivery is not confirmed.', recipient);
      } catch (error) {
        failures += 1;
        const message = String(error.message || 'Mail delivery failed.').slice(0, 500);
        database.prepare("INSERT INTO mail_dispatches (job_id, run_key, recipient, status) VALUES (?, ?, ?, 'failed') ON CONFLICT(job_id, run_key, recipient) DO UPDATE SET status = 'failed'").run(job.id, runKey, recipient);
        database.prepare('INSERT INTO mail_attempts (job_id, attempted_at, status, message, recipient) VALUES (?, ?, ?, ?, ?)').run(job.id, new Date().toISOString(), 'failed', message, recipient);
      }
    }
    if (failures) throw new Error(`${failures} recipient(s) could not be sent. Check Mail Log.`);
  }

  async function run(job) {
    if (!claim.run(job.id).changes) return;
    const runKey = job.run_key || job.next_run_at || job.created_at;
    database.prepare('UPDATE mail_jobs SET run_key = ? WHERE id = ?').run(runKey, job.id);
    try {
      await (options.send || send)({ ...job, run_key: runKey });
      const now = new Date().toISOString();
      const next = job.schedule_type === 'daily' ? nextDaily(job.daily_time) : null;
      database.prepare('UPDATE mail_jobs SET status = ?, next_run_at = ?, last_sent_at = ?, last_error = ?, run_key = NULL WHERE id = ?').run(next ? 'scheduled' : 'sent', next, now, '', job.id);
      if (options.send) database.prepare('INSERT INTO mail_attempts (job_id, attempted_at, status, message) VALUES (?, ?, ?, ?)').run(job.id, now, 'accepted', 'Accepted by Microsoft Graph; final delivery is not confirmed.');
    } catch (error) {
      const message = String(error.message || 'Mail delivery failed.').slice(0, 500);
      const next = job.schedule_type === 'daily' ? nextDaily(job.daily_time) : null;
      database.prepare('UPDATE mail_jobs SET status = ?, next_run_at = ?, last_error = ?, run_key = NULL WHERE id = ?').run(next ? 'scheduled' : 'failed', next, message, job.id);
      if (options.send || process.env.MAIL_THREADING_ENABLED !== '1') database.prepare('INSERT INTO mail_attempts (job_id, attempted_at, status, message) VALUES (?, ?, ?, ?)').run(job.id, new Date().toISOString(), 'failed', message);
    }
  }

  async function tick() {
    if (processing) return;
    processing = true;
    try { for (const job of due.all(new Date().toISOString())) await run(job); } finally { processing = false; }
  }

  function scheduleDetails(payload) {
    const recipients = parseRecipients(payload.recipients);
    if (payload.reportType !== 'registration-report') throw new Error('Choose the registration report.');
    if (!['now', 'daily', 'custom'].includes(payload.scheduleType)) throw new Error('Choose when to send.');
    const dailyTime = payload.scheduleType === 'daily' ? String(payload.dailyTime || '') : '';
    if (dailyTime && !/^([01]\d|2[0-3]):[0-5]\d$/.test(dailyTime)) throw new Error('Choose a valid daily time.');
    if (payload.scheduleType === 'daily' && !dailyTime) throw new Error('Choose a daily time.');
    let next = payload.scheduleType === 'daily' ? nextDaily(dailyTime) : null;
    if (payload.scheduleType === 'custom') {
      if (!/^\d{4}-\d{2}-\d{2}T([01]\d|2[0-3]):[0-5]\d$/.test(payload.localDateTime || '')) throw new Error('Choose a valid date and time.');
      const instant = new Date(`${payload.localDateTime}:00+06:00`);
      if (Number.isNaN(instant.getTime())) throw new Error('Choose a valid date and time.');
      next = instant.toISOString();
      if (new Date(next).getTime() <= Date.now()) throw new Error('Choose a future date and time.');
    }
    return { recipients, dailyTime, next };
  }

  function create(payload) {
    const { recipients, dailyTime, next } = scheduleDetails(payload);
    if (!publicJobs().configured) throw new Error('Microsoft 365 mail credentials are not configured yet.');
    const id = randomUUID();
    database.prepare('INSERT INTO mail_jobs (id, report_type, recipients, schedule_type, daily_time, next_run_at, status, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)').run(id, payload.reportType, JSON.stringify(recipients), payload.scheduleType, dailyTime, next, next ? 'scheduled' : 'pending', new Date().toISOString());
    if (payload.scheduleType === 'now') void run(database.prepare('SELECT * FROM mail_jobs WHERE id = ?').get(id));
    return { id };
  }

  function cancel(id) {
    const result = database.prepare("UPDATE mail_jobs SET status = 'cancelled', next_run_at = NULL WHERE id = ? AND status = 'scheduled'").run(id);
    if (!result.changes) throw new Error('Scheduled mail was not found or has already started.');
  }

  function update(id, payload) {
    if (!['daily', 'custom'].includes(payload.scheduleType)) throw new Error('Only scheduled mail can be edited.');
    const { recipients, dailyTime, next } = scheduleDetails(payload);
    const result = database.prepare("UPDATE mail_jobs SET recipients = ?, schedule_type = ?, daily_time = ?, next_run_at = ?, last_error = '' WHERE id = ? AND status = 'scheduled'").run(JSON.stringify(recipients), payload.scheduleType, dailyTime, next, id);
    if (!result.changes) throw new Error('Scheduled mail was not found or has already started.');
  }

  function deleteAttempt(id) {
    if (!Number.isSafeInteger(id) || id < 1) throw new Error('Choose a valid mail log entry.');
    if (!database.prepare('DELETE FROM mail_attempts WHERE id = ?').run(id).changes) throw new Error('Mail log entry was not found.');
  }

  function retryAttempt(id) {
    if (!Number.isSafeInteger(id) || id < 1) throw new Error('Choose a valid failed mail entry.');
    const attempt = database.prepare('SELECT a.*, j.report_type, j.recipients FROM mail_attempts a JOIN mail_jobs j ON j.id = a.job_id WHERE a.id = ?').get(id);
    if (!attempt || attempt.status !== 'failed' || attempt.retry_job_id || attempt.message.startsWith('Previous send was interrupted') || newerAccepted.get(attempt.job_id, id, attempt.recipient, attempt.recipient)) throw new Error('This mail entry can no longer be resent.');
    const recipients = attempt.recipient ? [attempt.recipient] : JSON.parse(attempt.recipients);
    const newId = randomUUID();
    database.exec('BEGIN IMMEDIATE');
    try {
      database.prepare('INSERT INTO mail_jobs (id, report_type, recipients, schedule_type, daily_time, next_run_at, status, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)').run(newId, attempt.report_type, JSON.stringify(recipients), 'now', '', null, 'pending', new Date().toISOString());
      database.prepare('UPDATE mail_attempts SET retry_job_id = ? WHERE id = ?').run(newId, id);
      database.exec('COMMIT');
    } catch (error) { database.exec('ROLLBACK'); throw error; }
    void run(database.prepare('SELECT * FROM mail_jobs WHERE id = ?').get(newId));
    return { id: newId };
  }

  const timer = setInterval(() => void tick().catch((error) => process.stderr.write(`Mail scheduler: ${error.message}\n`)), options.tickIntervalMs ?? 30000);
  timer.unref();
  void tick();
  return { create, cancel, update, deleteAttempt, retryAttempt, list: publicJobs, stop: () => clearInterval(timer) };
}
