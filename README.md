# Adda

Adda is an Android-first, installable messaging PWA. It is designed around username-based accounts, controlled contact requests and private conversations.

## Current implementation

- Username/password registration and login, secure HttpOnly sessions and logout
- PBKDF2 password hashing with per-user salts
- One-time recovery codes and security-question storage/API setup
- User search, message requests, mutual contacts
- Direct and group conversations, text messaging and polling-based updates
- Peer-to-peer WebRTC signaling API for audio/video calls (client call UI and real-world call testing remain in progress)
- Responsive React + TypeScript + Vite PWA shell

## Architecture

- Cloudflare Pages for the frontend and Pages Functions
- Cloudflare D1 for accounts, contacts, messages, groups, sessions and call signaling
- Browser WebRTC for peer-to-peer calls; no paid SFU or TURN service is enabled
- R2 media uploads are pending manual R2 activation and bucket setup

## Free-tier and deployment safety

Do not enable Workers Paid or any paid Cloudflare product without explicit approval. Keep traffic and storage within free allowances where possible. Application-level quotas do not guarantee zero provider overage; monitor usage before opening the service to the public. Existing Cloudflare resources must remain untouched.

## Development

```bash
npm install
npm run typecheck:worker
npm run build
```

The Pages Functions API route is in `functions/api/[[path]].ts`; the Worker implementation is in `worker/src/index.ts`. D1 migrations are in `migrations/`.
