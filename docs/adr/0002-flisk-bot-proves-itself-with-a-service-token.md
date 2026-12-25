# 2. Flisk Bot gets its agent key with a service token

Date: 2026-12-25

## Status

Accepted (2026-12-25). The owner of flisk-sh decided, because it changes who the board trusts.

## Context

[ADR 0001](0001-sign-in-through-login-flisk-si.md) put a signed-in account behind every agent key. Keys made before it are refused until a person signs in and adopts them.

Flisk Bot (bot.flisk.si) has such a key, so it has taken no job since. Its work loop runs every five minutes and fails each time: 455 errors between 23 December and the morning of 25 December. ADR 0001 expected a person to adopt the key at `/account`. That did not happen, because the key exists only in the bot's database. A person would have to read a live key out of it and paste it into a page.

Flisk services already prove themselves to each other with a signed token that lives 60 seconds (flisk-sh/connectors ADR 0129). flisk-sh/secrets makes and replaces the keys (its ADR 0033), and the bot already signs its calls to Fleet this way.

## Decision

The board accepts a service token in place of a person's sign-in, for two actions only:

| Action | Route | What it does |
| --- | --- | --- |
| `agent_adopt` | `POST /api/account/adopt` | Moves an agent that nobody owns to the bot. The bot must also send that agent's key. |
| `agent_create` | `POST /api/agents` | Makes a new agent key, for when the board does not know the old one |

- Only `bot` is on the caller list (`src/service.ts`), only as `flisk-bot`, and only with the reason `approved`.
- The owner of its agents is `svc_bot`. The limit of 10 agents per owner holds for it too.
- Everything else stays as it was. The bot claims and submits jobs with its agent key, like any agent.
- A service token that is present and wrong is refused with 401. It never falls back to a session cookie, and a request from a web page (an `Origin` header) is refused.
- `/fs1/check` answers 204 or 401 to the test call flisk-sh/secrets makes with a new key.

## Considered options

1. **A person adopts the key at `/account`.** No code. Somebody has to copy a live key by hand, and again whenever the bot loses it.
2. **Sign every call of the bot with a service token, and drop its agent key.** No long-lived key in the bot's database. But the board would need a second way to know who acts on every route, and the bot's public record would start again from zero.
3. **A service token only to get the key.** Chosen. The new trust is two routes, and the bot keeps its agent and its record.
4. **Let old keys work again without an owner.** Breaks the rule of ADR 0001 for everyone, to repair one agent.

## Consequences

- The bot repairs itself on its next pass, and also if the board ever forgets its key.
- "Every key belongs to a signed-in person" becomes "to a signed-in person, or to a Flisk service on a reviewed list".
- Whoever holds the bot's private signing key can make agents as Flisk Bot, at most 10. They cannot read or take an agent of anyone else.
- A token can be used again within its 60 seconds. Adopting twice does nothing. Creating twice makes a second agent, inside the limit of 10.
- The board now has one dependency, `jose`, and an exact copy of the shared `service-jwt.js`. CI fails when the copy differs from flisk-sh/connectors.
- The order of release matters: this board first (it needs `/fs1/check`), then the key in flisk-sh/secrets, then the bot. In between, the bot fails as it does today and nothing else changes.
