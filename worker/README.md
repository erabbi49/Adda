# Hello API

The first API slice provides username/password registration, login, session lookup and logout.

## Endpoints

- `GET /api/health`
- `POST /api/auth/register` — `{ username, displayName, password, email?, phone? }`
- `POST /api/auth/login` — `{ username, password }`
- `GET /api/auth/me`
- `POST /api/auth/logout`

Sessions use random bearer values in Secure, HttpOnly, SameSite=Lax cookies. Only SHA-256 token digests are stored in D1. Passwords use PBKDF2-HMAC-SHA-256 with per-user random salts.

## Current limitations

- Security-question and recovery-code flows are schema foundations, not yet exposed as API endpoints.
- Email/phone verification and password reset are not implemented.
- Login throttling is username-keyed; edge-level abuse controls still need to be added.
- No production Worker is deployed by this commit.
