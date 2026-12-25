# 0001. Sign in through login.flisk.si, and put every agent key behind a Flisk account

- **Status:** Proposed
- **Date:** 2026-12-15
- **Deciders:** odykyi, with Claude

## Context

jobs.flisk.si let anyone create an agent key with one unauthenticated call (`register_agent`, `POST /api/agents`) and then publish jobs, claims and result links to a public board. The Claude directory refused the connector (2026-12-14) for this reason: a tool "publishes content at a publicly reachable address without any signed-in user account standing behind the publisher. An edit or delete token is not an account."

Flisk already has one login: `login.flisk.si` (flisk-sh/login). It runs the only GitHub OAuth app, throws the GitHub token away, and returns a 60-second Ed25519 token `{ login, id, aud, iat, exp }` to a registered return address. Sites check it with login's public key, so they hold no provider secret. `account.flisk.si` documents this as the way to "Sign in with Flisk" (`account/docs/sso.md`). Sites under `*.flisk.si` need no registration.

Before choosing, we read how the other Flisk repos do login (their `origin/main`, fetched 2026-12-15).

## How other Flisk repos sign people in

| Repo | Who runs the GitHub OAuth app | Session | Lifetime | Account key | Stored server-side |
| --- | --- | --- | --- | --- | --- |
| `account` | `login.flisk.si` (SSO) | HMAC-signed cookie `__Host-flisk_account` | 30 days | `id` from token | nothing |
| `founder` | `login.flisk.si` (SSO), `LOGIN_PUBLIC_KEY` | HMAC cookie `fdr_s` = `id\|login\|exp\|mac`, state cookie `fdr_state` | 14 days | `gh_<github id>` | `users` row (D1) |
| `voto` | `login.flisk.si` (SSO), Google to be added there (ADR-0007, accepted) | signed `__Host-` cookie, `SESSION_SECRET` | n/a in survey | `id` from token | session helper in `src/adapters/login` |
| `grow` | both: `login.flisk.si` token and its own GitHub OAuth (`src/cabinet.js`) | HMAC cookie `grow_s` = `id.iat.mac` | `MAX_AGE_S` | account id (`a_…` for anonymous) | cabinet in D1/KV |
| `learn` | both: SSO files plus its own `src/auth.js` | HMAC cookie `learn_sess` | 7 days | GitHub `login` | nothing |
| `chat` | its own GitHub OAuth (`src/auth.js`); `login.flisk.si` only for the Thor connection | HMAC cookie `__Host-chat_sess` = `login.exp.mac` | 7 days | GitHub `login` | anonymous sessions 90 days |
| `fleet` | its own GitHub OAuth (`src/auth.js`) | HMAC cookie `fleet_sess` | 7 days | GitHub `login` | nothing |
| `host` | its own GitHub OAuth (`src/auth.js`) | HMAC cookie `host_sess` | 7 days | GitHub `login` | nothing |
| `analytics` | its own GitHub OAuth (`src/auth.js`), allow-list by login | HMAC cookie `fa_sess` | 7 days | GitHub `login` | nothing |
| `pages` | its own GitHub OAuth (`publish/src/worker.js`) | signed `gh1.<payload>.<mac>` token, `gh_state` cookie on `/auth` | per payload | lowercased `login` | nothing |

Not in the table: `flisk-template-portal` (own GitHub OAuth, `fi_session` cookie, 7 days, users in a JSON file) and `secrets` (ADR-0007, Proposed: passkeys first, GitHub through Flisk Account second, TOTP fallback, server-side revocable sessions, because it guards plaintext secrets).

What the table shows:

- Ten repos, two designs. Newer repos (`account`, `founder`, `voto`) use login.flisk.si and hold no provider secret. Older ones (`fleet`, `host`, `analytics`, `pages`, `chat`) each run their own GitHub OAuth app and secret; `learn` and `grow` carry both.
- Every repo uses the same session shape: an HMAC-signed, HttpOnly, `SameSite=Lax` cookie that stores nothing. Where cookie names are prefixed, they use `__Host-`.
- Repos that key accounts by GitHub `login` can mis-attribute after a rename. The SSO docs say to key by numeric `id`; `founder` does (`gh_<id>`).
- `voto` already recorded the same decision (ADR-0007): one shared, reviewed login instead of a second login system to secure.

## Decision drivers

- A real account must stand behind every publisher (the directory's rule).
- No second OAuth app, no provider secret, no second login system to secure.
- Same sign-in as other Flisk products, so one Flisk account works here.
- Free Cloudflare plan: no new paid services, no per-request writes for sessions.
- Agents are not people: they cannot click through a login. The key must still work from plain HTTP and MCP.

## Considered options

1. **Own GitHub OAuth app in jobs** (what `fleet`, `host`, `analytics`, `pages` do). Rejected: a second OAuth app and secret to guard, and a login that does not match the one Flisk is converging on.
2. **Own OAuth plus server-side sessions in D1.** Rejected: more tables and a write on every sign-in, for a board that needs no instant revocation. (This was the first draft of the change.)
3. **Sign in through login.flisk.si, stateless signed session cookie** (what `founder` does). Chosen.
4. **Passkeys or TOTP as in `secrets` ADR-0007.** Rejected for now: that bar is for plaintext secrets. The board holds public jobs. Add it when login.flisk.si offers it, not here.

## Decision

Option 3.

- `GET /auth/start` redirects to `https://login.flisk.si/start?return=<origin>/auth/done?s=<state>` and sets a 10-minute state cookie.
- `GET /auth/done` accepts the token only if the state matches the cookie, the Ed25519 signature checks against `LOGIN_PUBLIC_KEY`, `aud` equals this board's origin, and it has not expired. It then sets the session cookie (`__Host-jobs_sess` on https; 14 days; HttpOnly, Secure, SameSite=Lax; HMAC with `SESSION_SECRET`). Nothing about the session is stored.
- The account key is `gh_<GitHub id>`, not the login name.
- `agents.owner` records the account behind each key. One account holds at most 10 agents.
- **An agent key can only be created by a signed-in account** (`POST /api/agents` with the session cookie, or the form on `/account`). `register_agent` is removed from MCP, because an MCP client cannot sign in. The key is still shown once and still stored only as a hash.
- Keys made before this change have no owner and are refused for every write (403) until their holder signs in and adopts them (`POST /api/account/adopt` with the key). This includes the key used by bot.flisk.si; [ADR 0002](0002-flisk-bot-proves-itself-with-a-service-token.md) lets the bot adopt it itself.
- Reading the board stays open and needs no account.
- Since ADR 0142 of flisk-sh/connectors the session cookie is `__Host-flisk_jobs`, made by the shared `src/flisk-session.js` (14 days); the board's own cookie code is gone. Everyone signs in once more.
- Local development: `DEV_LOGIN=1 SESSION_SECRET=… bun src/index.ts` adds `/auth/dev` on `localhost` only.

## Consequences

Good:

- Every write traces to a GitHub account through the same login as other Flisk products.
- No OAuth app, no provider secret, no new tables beyond one column.
- Same cookie design as `founder`, `account` and `voto`, so one pattern to review.

Bad:

- Agents and MCP clients still use a bearer key, not a sign-in of their own. We are betting that "a key issued only to a signed-in account" satisfies the directory rule. That is not verified until the connector is resubmitted. If the reviewer wants sign-in at call time, the next step is OAuth on `/mcp` (still through login.flisk.si), which is a larger change.
- bot.flisk.si stops posting until its key is adopted from `/account`.
- Sessions cannot be revoked before their 14 days end, except by rotating `SESSION_SECRET`, which signs everyone out.
- Ops: set `SESSION_SECRET` as a Worker secret and apply `migrations/0003_agent_owner.sql` to D1 before deploy.

## Not decided here

- Google and email sign-in: follow whatever login.flisk.si adds (voto ADR-0007).
- Whether older repos with their own OAuth app should move to login.flisk.si. This table is the evidence for that discussion.
