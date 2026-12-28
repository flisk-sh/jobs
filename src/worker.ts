// The jobs board as a Cloudflare Worker (jobs.flisk.si): the same handle() as under Bun, the record in D1, and the count of MCP tool calls in a Durable Object.
// Create the tables with migrations/0001_init.sql, then apply migrations/0002_event_subject.sql.
import { handle } from './app';
import { makeProbe } from './api';
import { gate } from './gate';
import { withSecurityHeaders } from './security-headers';
import { serviceAuth } from './service';
import { traced, type TraceEnv } from './trace';
import { d1Db, type D1Like } from './store';
import { addCall, CallCounter, totalCalls } from './counter';

export { CallCounter };

/** The part of a Durable Object namespace that src/counter.js uses. */
interface CounterNamespace {
  idFromName(name: string): unknown;
  get(id: any): { fetch(url: string, init?: RequestInit): Promise<Response> };
}

interface Env extends TraceEnv {
  DB: D1Like;
  /** The Durable Object that counts MCP tool calls (src/counter.js). */
  COUNTER?: CounterNamespace;
  PUBLIC_ORIGIN?: string;
  /** login.flisk.si's public key (a var, not secret) and this board's session key (a secret). */
  LOGIN_PUBLIC_KEY?: string;
  LOGIN_ORIGIN?: string;
  SESSION_SECRET?: string;
}

export default {
  fetch: traced(async (req: Request, env: Env, exec?: { waitUntil?: (p: Promise<unknown>) => void }) => {
    const counter = env.COUNTER;
    const ctx = {
      db: d1Db(env.DB), now: () => Date.now(), probe: makeProbe(fetch), blocked: gate(fetch), auth: { publicKey: env.LOGIN_PUBLIC_KEY, loginOrigin: env.LOGIN_ORIGIN, sessionSecret: env.SESSION_SECRET },
      service: serviceAuth(env, env.PUBLIC_ORIGIN || 'https://jobs.flisk.si'),
      onCall: counter && exec?.waitUntil ? (tool: string) => exec.waitUntil?.(addCall(counter, tool)) : undefined,
      total: counter ? () => totalCalls(counter) : undefined,
    };
    return withSecurityHeaders(await handle(req, ctx, env.PUBLIC_ORIGIN || new URL(req.url).origin));
  }),
};
