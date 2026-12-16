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

## Named weekly schedule requirements (not yet live)

- Screen now groups shifts under **Café**, **Halassistent**, **Kontor**, **Livredder** (or **Øvrige** if no unambiguous mapping).
- Assigned shifts display employee names when returned by the HR API. Open shifts remain unnamed.
- Café +18 and Under 18 labels are derived from Planday employee **group name**, never guessed from birthday or employee age. Confirm the group names and role mapping before launch.
- In Planday API Access, also enable **HR Employee: Read** and **HR Employee Group: Read**. Current app only has Department + Scheduling read scopes; without new scopes, names and age flags will be missing.
- This version requires `JIC_ALLOWED_IPS` to be set on the PHP host. The server will refuse all requests (403) unless the requesting device's IP matches. Do not rely on CORS or HTML `noindex` for staff privacy. Validate IP handling behind any proxy.
- Never put personal names in a publicly readable JSON feed or static GitHub file; the screen and feed must be effectively access restricted. Consider serving both via the private PHP host instead of public GitHub Pages.
- Before enabling, verify HR API employee/group URL format and payload, scheduling status semantics and shift pagination against the live tenant. This integration is a starter and is not production-tested.
