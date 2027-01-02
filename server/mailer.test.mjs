import test from 'node:test';
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import { createMailer } from './mailer.js';

test('each recipient gets a private thread and later reports reply to it', async () => {
  const database = new DatabaseSync(':memory:');
  database.exec('PRAGMA foreign_keys = ON');
  const previousFetch = globalThis.fetch;
  const previousEnv = [process.env.MAIL_TENANT_ID, process.env.MAIL_CLIENT_ID, process.env.MAIL_CLIENT_SECRET];
  process.env.MAIL_TENANT_ID = 'test-tenant';
  process.env.MAIL_CLIENT_ID = 'test-client';
  process.env.MAIL_CLIENT_SECRET = 'test-secret';
  const previousThreading = process.env.MAIL_THREADING_ENABLED;
  process.env.MAIL_THREADING_ENABLED = '1';
  const calls = [];
  let nextId = 0;
  globalThis.fetch = async (url, init) => {
    if (url.includes('/oauth2/v2.0/token')) return Response.json({ access_token: 'test-token' });
    const path = new URL(url).pathname;
    const body = init.body ? JSON.parse(init.body) : null;
    calls.push({ path, method: init.method, body, prefer: init.headers.Prefer });
    if (path.endsWith('/createReplyAll') || (path.endsWith('/messages') && init.method === 'POST')) return Response.json({ id: `immutable-${++nextId}` }, { status: 201 });
    if (path.endsWith('/attachments')) return Response.json({ id: 'attachment' }, { status: 201 });
    if (path.endsWith('/send')) return new Response(null, { status: 202 });
    if (init.method === 'PATCH') return Response.json({ id: 'updated' });
    throw new Error(`Unexpected Graph request: ${path}`);
  };
  const mailer = createMailer(database, () => []);
  async function waitFor(id) {
    for (let attempt = 0; attempt < 100; attempt += 1) {
      if (database.prepare('SELECT status FROM mail_jobs WHERE id = ?').get(id)?.status === 'sent') return;
      await new Promise((resolve) => setTimeout(resolve, 10));
    }
    assert.fail(`Mail job ${id} did not finish`);
  }
  try {
    const first = mailer.create({ reportType: 'registration-report', recipients: 'one@example.com, two@example.com', scheduleType: 'now' });
    await waitFor(first.id);
    const second = mailer.create({ reportType: 'registration-report', recipients: 'one@example.com', scheduleType: 'now' });
    await waitFor(second.id);
    assert.equal(database.prepare('SELECT COUNT(*) AS n FROM mail_threads').get().n, 2);
    assert.deepEqual(database.prepare('SELECT recipient FROM mail_attempts ORDER BY id').all().map((row) => row.recipient), ['one@example.com', 'two@example.com', 'one@example.com']);
    assert.equal(calls.filter((call) => call.path.endsWith('/createReplyAll')).length, 1);
    assert.ok(calls.every((call) => call.prefer === 'IdType="ImmutableId"'));
    assert.ok(calls.filter((call) => call.path.endsWith('/messages') && call.method === 'POST').every((call) => call.body.toRecipients.length === 1));
    assert.equal(calls.find((call) => call.path.endsWith('/messages') && call.method === 'POST').body.from.emailAddress.address, 'no-reply.registration@pac-d.com');
    assert.equal(calls.find((call) => call.method === 'PATCH').body.from.emailAddress.address, 'no-reply.registration@pac-d.com');
    assert.match(calls.find((call) => call.path.endsWith('/messages') && call.method === 'POST').body.body.content, /automatically generated email[\s\S]*Regards,\n\n\nTeam Pac-D$/);
    assert.deepEqual(calls.find((call) => call.method === 'PATCH').body.toRecipients.map((recipient) => recipient.emailAddress.address), ['one@example.com']);
  } finally {
    mailer.stop();
    database.close();
    globalThis.fetch = previousFetch;
    [process.env.MAIL_TENANT_ID, process.env.MAIL_CLIENT_ID, process.env.MAIL_CLIENT_SECRET] = previousEnv;
    process.env.MAIL_THREADING_ENABLED = previousThreading;
  }
});

test('send-only configuration keeps the existing report delivery active', async () => {
  const database = new DatabaseSync(':memory:');
  database.exec('PRAGMA foreign_keys = ON');
  const previousFetch = globalThis.fetch;
  const previousEnv = [process.env.MAIL_TENANT_ID, process.env.MAIL_CLIENT_ID, process.env.MAIL_CLIENT_SECRET, process.env.MAIL_THREADING_ENABLED];
  process.env.MAIL_TENANT_ID = 'test-tenant';
  process.env.MAIL_CLIENT_ID = 'test-client';
  process.env.MAIL_CLIENT_SECRET = 'test-secret';
  delete process.env.MAIL_THREADING_ENABLED;
  const requests = [];
  globalThis.fetch = async (url, init) => {
    if (url.includes('/oauth2/v2.0/token')) return Response.json({ access_token: 'test-token' });
    requests.push({ url, body: JSON.parse(init.body) });
    return new Response(null, { status: 202 });
  };
  const mailer = createMailer(database, () => []);
  try {
    const job = mailer.create({ reportType: 'registration-report', recipients: 'one@example.com, two@example.com', scheduleType: 'now' });
    for (let attempt = 0; attempt < 100 && database.prepare('SELECT status FROM mail_jobs WHERE id = ?').get(job.id).status !== 'sent'; attempt += 1) await new Promise((resolve) => setTimeout(resolve, 10));
    assert.equal(database.prepare('SELECT status FROM mail_jobs WHERE id = ?').get(job.id).status, 'sent');
    assert.equal(requests.length, 1);
    assert.ok(requests[0].url.endsWith('/sendMail'));
    assert.equal(requests[0].body.message.toRecipients.length, 2);
    assert.equal(requests[0].body.message.from.emailAddress.address, 'no-reply.registration@pac-d.com');
    assert.match(requests[0].body.message.body.content, /automatically generated email[\s\S]*Regards,\n\n\nTeam Pac-D$/);
    assert.equal(database.prepare("SELECT COUNT(*) AS n FROM mail_attempts WHERE status = 'accepted'").get().n, 1);
  } finally {
    mailer.stop();
    database.close();
    globalThis.fetch = previousFetch;
    [process.env.MAIL_TENANT_ID, process.env.MAIL_CLIENT_ID, process.env.MAIL_CLIENT_SECRET, process.env.MAIL_THREADING_ENABLED] = previousEnv;
  }
});

test('a failed daily send waits for the next day and can be resent once by hand', async () => {
  const database = new DatabaseSync(':memory:');
  database.exec('PRAGMA foreign_keys = ON');
  let sends = 0;
  const mailer = createMailer(database, () => [], { configured: true, tickIntervalMs: 10, send: async () => { sends += 1; if (sends === 1) throw new Error('Graph 504: outcome unknown'); } });
  try {
    const job = mailer.create({ reportType: 'registration-report', recipients: 'one@example.com', scheduleType: 'daily', dailyTime: '06:00' });
    database.prepare('UPDATE mail_jobs SET next_run_at = ? WHERE id = ?').run(new Date(Date.now() - 1000).toISOString(), job.id);
    for (let attempt = 0; attempt < 100 && sends < 1; attempt += 1) await new Promise((resolve) => setTimeout(resolve, 10));
    const failed = database.prepare("SELECT id FROM mail_attempts WHERE status = 'failed'").get();
    assert.ok(failed);
    assert.equal(database.prepare('SELECT status FROM mail_jobs WHERE id = ?').get(job.id).status, 'scheduled');
    assert.ok(Date.parse(database.prepare('SELECT next_run_at FROM mail_jobs WHERE id = ?').get(job.id).next_run_at) > Date.now() + 60000);
    await new Promise((resolve) => setTimeout(resolve, 80));
    assert.equal(sends, 1);
    assert.equal(mailer.list().attempts.find((attempt) => attempt.id === failed.id).canRetry, true);
    const retry = mailer.retryAttempt(failed.id);
    for (let attempt = 0; attempt < 100 && database.prepare('SELECT status FROM mail_jobs WHERE id = ?').get(retry.id)?.status !== 'sent'; attempt += 1) await new Promise((resolve) => setTimeout(resolve, 10));
    assert.equal(sends, 2);
    assert.equal(mailer.list().attempts.find((attempt) => attempt.id === failed.id).canRetry, false);
    assert.throws(() => mailer.retryAttempt(failed.id), /can no longer be resent/);
    const laterFailure = database.prepare("INSERT INTO mail_attempts (job_id, attempted_at, status, message) VALUES (?, ?, 'failed', 'Graph 504')").run(job.id, new Date().toISOString()).lastInsertRowid;
    database.prepare("INSERT INTO mail_attempts (job_id, attempted_at, status, message) VALUES (?, ?, 'accepted', 'Accepted')").run(job.id, new Date().toISOString());
    assert.equal(mailer.list().attempts.find((attempt) => attempt.id === Number(laterFailure)).canRetry, false);
    assert.throws(() => mailer.retryAttempt(Number(laterFailure)), /can no longer be resent/);
  } finally { mailer.stop(); database.close(); }
});
