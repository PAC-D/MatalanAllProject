# Matalan Auto Mailer

The admin sidebar opens a Matalan-styled popup with Auto Mailer and Mail Log views. It sends the existing Matalan registration progress report as an `.xls` attachment through Microsoft Graph, from `registration@pac-d.com` using the `info@pac-d.com` shared mailbox. It does not use the separate carton supply report.

## Operation

Each address receives its own message. The first uses subject `Matalan Daily Registration Report Update`; later reports reply in that recipient's thread with a fresh attachment. SQLite keeps the immutable Graph message ID by recipient across schedules and checkpoints accepted recipients during a partially failed run. Existing sent messages have no stored ID, so the next send starts the new thread. Mail Log shows each recipient separately. Graph acceptance remains distinct from final delivery.

`Schedules` opens a second popup over Auto Mailer. It lists all pending daily/custom jobs, supports multiple schedules and editing each pending schedule, and removes a pending schedule after confirmation. Each Mail Log attempt has its own inline cross/tick deletion confirmation. Deleting an attempt changes log counts but does not remove the underlying mail job. The protected API supports `PATCH ?id=`, `DELETE ?id=` and `DELETE ?logId=`.

- Recipients can be typed or uploaded from a small `.txt`/`.csv` list. Commas, spaces, semicolons and new lines are accepted; duplicates are removed. The server validates 1-50 addresses.
- Send now, a one-time custom date/time and a daily time are available. All schedule inputs use Asia/Dhaka. The report is generated when the job runs, so it contains the latest registrations.
- SQLite stores jobs and attempts alongside Matalan registrations. The log shows ten attempts per page, accepted/failed submission totals, a refresh control and pending scheduled jobs. Scheduled jobs can be cancelled.
- `Accepted` means Microsoft Graph accepted the request. It does not establish final delivery to each address; use Exchange Online message trace to investigate bounces.
- nginx must apply the same Basic Authentication as `/api/admin/registrations` to all methods on `/api/admin/mailer`. The API listens only on localhost.

## Production configuration

Before enabling threads, Jason must add Exchange RBAC for Applications role `Application Mail.ReadWrite` to the existing PAC-D registration mailer app, scoped to `info@pac-d.com`, while retaining scoped `Application Mail.Send`. Do not grant tenant-wide `Mail.ReadWrite` in Entra. The same app and mailbox serve VF and Matalan; no new secret is needed. Verify a first message and a follow-up from `registration@pac-d.com` in a single recipient thread and in Sent Items.

The production service leaves `MAIL_THREADING_ENABLED` unset while the grant is pending, so the original `sendMail` path continues to deliver reports. After a Graph mailbox-read check succeeds, set `MAIL_THREADING_ENABLED=1` in the Matalan service, restart it and test two messages to one recipient. The read check returned `403 ErrorAccessDenied` on 31 December 2026.

The service template is `deploy/matalan-registration-api.service`. A private copy of the PAC-D credential file belongs at `/var/lib/matalan-registration/pacd-registration-client-secret.txt` with mode `0600` and owner `ubuntu`. The service reads the tenant ID, application ID and client secret at runtime; these values are never committed. It uses its existing port 3100 and database directory.

The GitHub workflow deploys Matalan on each push to `main`; the service and nginx configuration are installed separately on the server. When changing the API route, validate nginx before pushing a release. Do not alter the VF service or its data.

## Verification

- Build the React app and syntax-check the API.
- Test recipient parsing, daily/custom scheduling, a mock send, failed attempt logging and ten-entry pagination with an isolated in-memory SQLite database. No real email is needed for these checks.
- Verify unauthenticated `/api/admin/mailer` returns 401, the live API reports credentials configured, and both Matalan and VF services remain active.
