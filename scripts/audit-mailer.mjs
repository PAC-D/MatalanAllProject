import { DatabaseSync } from 'node:sqlite';
import { strict as assert } from 'node:assert';
import { createMailer } from '../server/mailer.js';

const database = new DatabaseSync(':memory:');
const mailer = createMailer(database, () => [], { configured: true, send: async () => {} });
try {
  const first = mailer.create({ reportType: 'registration-report', recipients: 'one@example.com', scheduleType: 'daily', dailyTime: '09:00' });
  const second = mailer.create({ reportType: 'registration-report', recipients: 'two@example.com', scheduleType: 'daily', dailyTime: '10:00' });
  mailer.update(first.id, { reportType: 'registration-report', recipients: 'edited@example.com,  second@example.com', scheduleType: 'daily', dailyTime: '11:00' });
  assert.equal(mailer.list().jobs.find((job) => job.id === first.id).dailyTime, '11:00');
  assert.equal(mailer.list().jobs.find((job) => job.id === first.id).recipients.length, 2);
  mailer.cancel(second.id);
  assert.equal(mailer.list().jobs.find((job) => job.id === second.id).status, 'cancelled');
  mailer.create({ reportType: 'registration-report', recipients: 'test@example.com', scheduleType: 'now' });
  await new Promise((resolve) => setTimeout(resolve, 20));
  const attempt = mailer.list().attempts[0];
  assert.ok(attempt.id);
  mailer.deleteAttempt(attempt.id);
  assert.equal(mailer.list().attempts.length, 0);
  assert.equal(mailer.list().counts.successful, 0);
  process.stdout.write('Mailer schedule and log audit passed.\n');
} finally {
  mailer.stop();
  database.close();
}
