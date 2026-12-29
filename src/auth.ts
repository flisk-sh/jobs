// Sign-in for the jobs board goes through login.flisk.si, the one Flisk login (GitHub underneath), with the session file that
// every Flisk site shares (src/flisk-session.js, docs/adr/0001). The board holds no OAuth app and no provider secret. Nothing
// about a session is stored.
import { fliskSession } from './flisk-session.js';
import { isSignOut } from './old-tab';

export interface AuthConfig {
  /** Where /start lives. Defaults to https://login.flisk.si */
  loginOrigin?: string;
  /** Raw base64url Ed25519 public key of login.flisk.si (not secret). */
  publicKey?: string;
  /** HMAC key for the session cookie (a long random string, a Worker secret). */
  sessionSecret?: string;
  /** Local development only: lets /auth/dev?login=name sign in without login.flisk.si. Ignored off localhost. */
  devLogin?: boolean;
}

export interface Who { id: string; login: string }

const auth = fliskSession({ slug: 'jobs', days: 14 });

// The shared file wants a number for a person. A local dev login gets one above anything GitHub hands out, so it stays apart.
const DEV_BASE = 2 ** 40;
const devId = (login: string) => DEV_BASE + [...login].reduce((h, c) => (h * 31 + c.charCodeAt(0)) % 2 ** 30, 7);
const ownerOf = (id: number) => (id >= DEV_BASE ? `dev_${id}` : `gh_${id}`);

const siteOf = (cfg: AuthConfig | undefined, origin: string) => ({
  PUBLIC_ORIGIN: origin,
  SESSION_SECRET: cfg?.sessionSecret,
  LOGIN_PUBLIC_KEY: cfg?.publicKey,
  LOGIN_ORIGIN: cfg?.loginOrigin,
});

/** The signed-in person, or null. */
export async function session(req: Request, cfg: AuthConfig | undefined, origin: string, now = Date.now()): Promise<Who | null> {
  const user = await auth.read(req, siteOf(cfg, origin), now);
  return user ? { id: ownerOf(user.id), login: user.login } : null;
}

/** /auth/start, /auth/done, /auth/dev and /auth/signout. Returns null for any other path. */
export async function authRoute(req: Request, cfg: AuthConfig | undefined, url: URL, origin: string, now = Date.now()): Promise<Response | null> {
  const p = url.pathname;
  if (!p.startsWith('/auth/')) return null;
  const env = siteOf(cfg, origin);
  if (isSignOut(p)) return new Response(null, { status: 302, headers: { location: '/', 'set-cookie': auth.signOut(env) } });
  if (!cfg?.sessionSecret) return new Response('sign-in is not set up on this board', { status: 503 });
  const local = !!cfg.devLogin && ['localhost', '127.0.0.1'].includes(url.hostname);
  if (p === '/auth/start' && local) return new Response(null, { status: 302, headers: { location: '/auth/dev?login=demo' } });
  if (p === '/auth/start') {
    if (!auth.ready(env)) return new Response('sign-in is not set up on this board', { status: 503 });
    return auth.start(req, env, { next: '/account' });
  }
  if (p === '/auth/done') {
    const { user, next } = await auth.done(req, env, now);
    return user ? auth.finish(env, user, next, now) : auth.failed(env, '/account?signin=failed');
  }
  // Local development only: never on a real host, and only when devLogin is set.
  if (p === '/auth/dev' && local) {
    const login = (url.searchParams.get('login') || 'dev').replace(/[^A-Za-z0-9-]/g, '').slice(0, 39) || 'dev';
    return auth.finish(env, { login, id: devId(login) }, '/account', now);
  }
  return null;
}
