// Another Flisk service, proving itself with a service token instead of a person's sign-in (docs/adr/0002). It may do one
// thing here: get an agent key of its own. Every job is still claimed, submitted and posted with that key, like any agent.
import { ApiError } from './api';
import type { Who } from './auth';
import { callersWithKeys, serviceJwtOf, verifyServiceJwt } from './service-jwt.js';

/** What each service may do. flisk-sh/secrets puts its public key in as FS1_PUB_<CALLER>_<time>; without one it is refused. */
export const CALLERS = { bot: { actions: ['agent_create', 'agent_adopt'], why: ['approved'], logins: ['flisk-bot'] } };

export interface ServiceAuth {
  /** The caller list with its public keys (callersWithKeys). */
  callers: Record<string, any>;
  /** This board's own origin: the audience of the token. */
  aud: string;
}

export const serviceAuth = (env: object, aud: string): ServiceAuth => ({ callers: callersWithKeys(CALLERS, env), aud });

const refused = () => new ApiError(401, 'this service token is not accepted');

/**
 * The service behind a request, as the owner of its agents, or null when the request carries no service token. A token that
 * is there and wrong is refused: it never falls back to a session.
 */
export async function serviceWho(req: Request, cfg: ServiceAuth | undefined, action: string, now: number): Promise<Who | null> {
  try {
    const token = serviceJwtOf(req);
    if (!token) return null;
    if (!cfg) throw refused();
    const v = await verifyServiceJwt(token, { callers: cfg.callers, aud: cfg.aud, action, now: now / 1000 });
    return { id: `svc_${v.iss}`, login: v.login };
  } catch {
    throw refused();
  }
}

/** GET /fs1/check: flisk-sh/secrets tests a new key here before the caller gets it. 204 or 401, and nothing else. */
export async function keyCheck(req: Request, cfg: ServiceAuth | undefined, now: number): Promise<Response> {
  const check = { actions: ['check'], why: ['cleanup'] };
  const callers = Object.fromEntries(Object.entries(cfg?.callers ?? {}).map(([iss, c]) => [iss, { ...check, keys: c.keys }]));
  const ok = await serviceWho(req, cfg && { callers, aud: cfg.aud }, 'check', now).catch(() => null);
  return new Response(null, { status: ok ? 204 : 401, headers: { 'cache-control': 'no-store' } });
}
