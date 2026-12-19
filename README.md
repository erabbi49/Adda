# Hello

Hello is an Android-first, installable messaging PWA. The repository/project name is **Adda**; the user-facing app name is **Hello**.

## Product direction

- Username/password accounts with optional email or phone details
- Account recovery using security questions and recovery codes
- Message requests before users become contacts
- Real-time private text and media messaging
- Group conversations
- One-to-one and group audio/video calling
- Responsive, mobile-first interface with installable PWA support

## Planned architecture

- React + TypeScript + Vite for the client
- Cloudflare Workers for the API
- Cloudflare D1 for relational application data
- Durable Objects for conversation coordination and real-time WebSocket sessions
- Cloudflare R2 for user-uploaded media (only after the bucket is enabled)
- WebRTC for audio/video, with a free-tier-first calling strategy

## Cost and deployment constraints

Do not enable Workers Paid or any paid Cloudflare product without explicit approval. Design for free-tier limits, enforce application-level quotas, and do not promise that third-party usage can never incur charges unless billing controls prove that. Existing Cloudflare resources must remain untouched.

## Status

Initial repository setup. Production services and deployment are not configured yet.
