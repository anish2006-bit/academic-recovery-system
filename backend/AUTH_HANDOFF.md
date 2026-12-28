# Account integration and upgrade

The updated server requires an HTTP bearer token for all course, student, plan and AI operations. Public exceptions are /api/health, /api/plan, /api/pages, registration and login. Existing public plan and page extraction calls are stateless. Do not expose this development server on a public network.

## Sign-in flow

- POST /api/auth/register or POST /api/auth/login with JSON `{"username":"student01","password":"<user-entered passphrase>"}`. Usernames are case-insensitive with 3–64 ASCII letters, digits, dots, underscores or hyphens. Passwords are 15–256 characters. Registration also signs in.
- Both return `{"username":"student01","access_token":"<opaque token>","token_type":"bearer","expires_at":1800000000}`. The last field is a Unix timestamp in seconds. Token lifetime is eight hours. Hold the token in memory only. Send `Authorization: Bearer <opaque token>` on every protected request, including raw PDF uploads. Never put tokens in URLs, logs or local storage.
- GET /api/auth/me returns the current username. POST /api/auth/logout revokes the supplied session and returns 204. Clear the token, course selection, cached results and tutor history on logout or 401. Don't replay writes automatically.
- A 404 can indicate another account's resource. Registration conflicts return 409, invalid requests 422, and throttled sign-in or registration 429. Local throttling is shared per client IP and process. It is unsuitable as the only protection for an Internet deployment.
- Use the username as the default student label. Labels can differ for compatibility with historical profiles. The account owns all its courses and labels. Do not share accounts between students.

## Existing SQLite data

Back up the database before cutover. Use the same working directory and DATABASE_URL when running server and administrative commands. New tables are created on database initialization. No older course is automatically assigned. Verify the identity of the account and ownership of each course locally. Every document, plan and profile within one course becomes accessible to that account. Do not assign a course containing mixed private student records until those records have been separated.

Run this only as the local database administrator after verifying that course 42 belongs to student01.

```powershell
.venv/advanced/Scripts/python -m backend.assign_course 42 student01
```

The command rejects reassignment. There is no public claim endpoint. An older server that shares this database still has its previous access rules. Retire that process at coordinated cutover. For parallel testing, use an isolated SQLite file and a free port.

```powershell
$env:DATABASE_URL = 'sqlite:///integration-test.sqlite3'
.venv/advanced/Scripts/python -m uvicorn backend.main:app --host 127.0.0.1 --port 8003
```

The database contains sensitive plaintext documents and records. Restrict filesystem access. Password verification uses salted PBKDF2-HMAC-SHA256 with 600,000 iterations. Only token digests are stored. Use TLS for any non-loopback transport. See [OWASP password storage guidance](https://cheatsheetseries.owasp.org/cheatsheets/Password_Storage_Cheat_Sheet.html).
