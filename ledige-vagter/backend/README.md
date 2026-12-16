# JIC · Planday serverfeed

This PHP code is **not deployed by GitHub Pages**. Install it separately on your PHP-capable Simply.com server, ideally behind access controls and server-side caching. Never upload Planday keys to GitHub or browser JS.

## Steps before live launch

1. Put `planday-feed.php` on a PHP-capable server.
2. Configure server-only environment variables `PLANDAY_CLIENT_ID` and `PLANDAY_REFRESH_TOKEN`. Use the App ID and Token shown in Planday API Access. Do not copy secrets into public files.
3. Validate `GET /schedule/v1/Shifts` response fields, pagination and **actual status for an open shift** on your own Planday tenant. The script deliberately fails closed for unknown statuses; do not assume an empty list means no shifts before completing this test.
4. Restrict access to this feed. CORS alone does *not* authenticate users. Screen URL can be public on GitHub Pages: decide access control before showing staff schedules on it.
5. Configure the full HTTPS feed URL in `ledige-vagter/app.js` `SOURCE`, then test the display.
6. Arrange server-side 5-minute caching (for example via a cron job or protected cache endpoint) before regular use to minimize API traffic.

Planday auth reference: https://openapi.planday.com/gettingstarted/authorization/

Note: Because this repository is public-facing and GitHub Pages is static, it must never contain a token, employee information or a public unprotected JSON dump of staff schedules.
