// Sign-in for the jobs board goes through login.flisk.si, the one Flisk login (GitHub underneath). The board holds no
// OAuth app and no provider secret: it checks a 60-second Ed25519 token with login's PUBLIC key, then keeps its own
// signed session cookie. Nothing about a session is stored. Same shape as flisk-sh/founder (see docs/adr/0001).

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

const enc = new TextEncoder();
const DAYS = 14;
const b64u = (buf: ArrayBuffer | Uint8Array) => btoa(String.fromCharCode(...new Uint8Array(buf))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
const unb64u = (s: string) => Uint8Array.from(atob(String(s).replace(/-/g, '+').replace(/_/g, '/')), (c) => c.charCodeAt(0));
const rand = (n: number) => b64u(crypto.getRandomValues(new Uint8Array(n)));
const eq = (a: string, b: string) => {
  if (a.length !== b.length) return false;
  let r = 0;
  for (let i = 0; i < a.length; i++) r |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return r === 0;
};
async function mac(secret: string, v: string) {
  const k = await crypto.subtle.importKey('raw', enc.encode(secret), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  return b64u(await crypto.subtle.sign('HMAC', k, enc.encode(v)));
}

/** { login, id } when the token is genuine, made for this origin (aud) and not expired; otherwise null. */
export async function verifyLoginToken(token: string | null, publicKey: string, audience: string, now = Date.now()): Promise<{ login: string; id: number } | null> {
  try {
    const [payload, sig] = String(token).split('.');
    if (!payload || !sig) return null;
    const key = await crypto.subtle.importKey('raw', unb64u(publicKey), 'Ed25519', false, ['verify']);
    if (!(await crypto.subtle.verify('Ed25519', key, unb64u(sig), enc.encode(payload)))) return null;
    const p = JSON.parse(new TextDecoder().decode(unb64u(payload)));
    if (p.aud !== audience || !(p.exp * 1000 > now) || typeof p.login !== 'string' || !Number.isSafeInteger(p.id)) return null;
    return { login: p.login, id: p.id };
  } catch {
    return null;
  }
}

// __Host- needs Secure, so plain-http localhost keeps the bare name.
const names = (origin: string) => (origin.startsWith('https:') ? { sess: '__Host-jobs_sess', state: '__Host-jobs_state' } : { sess: 'jobs_sess', state: 'jobs_state' });
const cookieOf = (req: Request, n: string) => (req.headers.get('cookie') || '').split(/;\s*/).find((c) => c.startsWith(n + '='))?.slice(n.length + 1) || '';
const setCookie = (origin: string, n: string, v: string, maxAge: number) =>
  `${n}=${v}; Path=/; HttpOnly; ${origin.startsWith('https:') ? 'Secure; ' : ''}SameSite=Lax; Max-Age=${maxAge}`;

/** The signed-in person, or null. */
export async function session(req: Request, cfg: AuthConfig | undefined, origin: string, now = Date.now()): Promise<Who | null> {
  if (!cfg?.sessionSecret) return null;
  let parts: string[];
  try { parts = decodeURIComponent(cookieOf(req, names(origin).sess)).split('|'); } catch { return null; }
  const [id, login, exp, sig] = parts;
  if (!id || !login || !sig || !(Number(exp) > now)) return null;
  return eq(sig, await mac(cfg.sessionSecret, `${id}|${login}|${exp}`)) ? { id, login } : null;
}

async function finish(cfg: AuthConfig, origin: string, who: Who, now: number) {
  const exp = now + DAYS * 864e5;
  const v = `${who.id}|${who.login}|${exp}`;
  const n = names(origin);
  const h = new Headers({ location: '/account' });
  h.append('set-cookie', setCookie(origin, n.sess, encodeURIComponent(`${v}|${await mac(cfg.sessionSecret as string, v)}`), DAYS * 86400));
  h.append('set-cookie', setCookie(origin, n.state, '', 0));
  return new Response(null, { status: 302, headers: h });
}

/** /auth/start, /auth/done, /auth/dev and /auth/out. Returns null for any other path. */
export async function authRoute(req: Request, cfg: AuthConfig | undefined, url: URL, origin: string, now = Date.now()): Promise<Response | null> {
  const p = url.pathname;
  if (!p.startsWith('/auth/')) return null;
  const n = names(origin);
  if (p === '/auth/out') return new Response(null, { status: 302, headers: { location: '/', 'set-cookie': setCookie(origin, n.sess, '', 0) } });
  if (!cfg?.sessionSecret) return new Response('sign-in is not set up on this board', { status: 503 });
  const local = !!cfg.devLogin && ['localhost', '127.0.0.1'].includes(url.hostname);
  if (p === '/auth/start' && local) return new Response(null, { status: 302, headers: { location: '/auth/dev?login=demo' } });
  if (p === '/auth/start') {
    if (!cfg.publicKey) return new Response('sign-in is not set up on this board', { status: 503 });
    const s = rand(16);
    const back = new URL('/auth/done', origin);
    back.searchParams.set('s', s);
    return new Response(null, { status: 302, headers: { location: `${cfg.loginOrigin || 'https://login.flisk.si'}/start?return=${encodeURIComponent(back.href)}`, 'set-cookie': setCookie(origin, n.state, s, 600) } });
  }
  if (p === '/auth/done') {
    const s = url.searchParams.get('s') || '';
    const st = cookieOf(req, n.state);
    const who = st && eq(s, st) && cfg.publicKey ? await verifyLoginToken(url.searchParams.get('flisk_token'), cfg.publicKey, origin, now) : null;
    if (!who) return new Response(null, { status: 302, headers: { location: '/account?signin=failed' } });
    return finish(cfg, origin, { id: `gh_${who.id}`, login: who.login }, now);
  }
  // Local development only: never on a real host, and only when devLogin is set.
  if (p === '/auth/dev' && local) {
    const login = (url.searchParams.get('login') || 'dev').replace(/[^A-Za-z0-9-]/g, '').slice(0, 39) || 'dev';
    return finish(cfg, origin, { id: `dev_${login}`, login }, now);
  }
  return null;
}
