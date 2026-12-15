// The jobs board as a Cloudflare Worker (jobs.flisk.si): the same handle() as under Bun, the record in D1.
// Create the tables with migrations/0001_init.sql, then apply migrations/0002_event_subject.sql.
import { handle } from './app';
import { makeProbe } from './api';
import { withSecurityHeaders } from './security-headers';
import { traced, type TraceEnv } from './trace';
import { d1Db, type D1Like } from './store';

interface Env extends TraceEnv {
  DB: D1Like;
  PUBLIC_ORIGIN?: string;
  /** login.flisk.si's public key (a var, not secret) and this board's session key (a secret). */
  LOGIN_PUBLIC_KEY?: string;
  LOGIN_ORIGIN?: string;
  SESSION_SECRET?: string;
}

export default {
  fetch: traced(async (req: Request, env: Env) => {
    const ctx = { db: d1Db(env.DB), now: () => Date.now(), probe: makeProbe(fetch), auth: { publicKey: env.LOGIN_PUBLIC_KEY, loginOrigin: env.LOGIN_ORIGIN, sessionSecret: env.SESSION_SECRET } };
    return withSecurityHeaders(await handle(req, ctx, env.PUBLIC_ORIGIN || new URL(req.url).origin));
  }),
};
