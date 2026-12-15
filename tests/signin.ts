// Test helper: a stand-in for login.flisk.si. It makes a real Ed25519 key pair and signs the 60-second tokens the board
// checks, then runs the real /auth/start -> /auth/done round trip and returns the session cookie.
import { handle } from '../src/app';
import type { Ctx } from '../src/api';

const b64u = (buf: ArrayBuffer | Uint8Array) => btoa(String.fromCharCode(...new Uint8Array(buf))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
const enc = new TextEncoder();

export async function loginKeys() {
  const pair = (await crypto.subtle.generateKey('Ed25519', true, ['sign', 'verify'])) as CryptoKeyPair;
  return { privateKey: pair.privateKey, publicKey: b64u(await crypto.subtle.exportKey('raw', pair.publicKey)) };
}

export async function signToken(keys: { privateKey: CryptoKey }, p: { login: string; id: number; aud: string; exp?: number }, now = Date.now()) {
  const payload = b64u(enc.encode(JSON.stringify({ login: p.login, id: p.id, aud: p.aud, iat: Math.floor(now / 1000), exp: p.exp ?? Math.floor(now / 1000) + 60 })));
  return `${payload}.${b64u(await crypto.subtle.sign('Ed25519', keys.privateKey, enc.encode(payload)))}`;
}

const cookiesOf = (res: Response) => (res.headers.getSetCookie?.() ?? []).map((c) => c.split(';')[0]).filter((c) => !c.endsWith('='));

/** Signs in through the real routes and returns the Cookie header to send afterwards. */
export async function signIn(ctx: Ctx, keys: { privateKey: CryptoKey }, origin: string, login: string, id: number): Promise<string> {
  const start = await handle(new Request(`${origin}/auth/start`), ctx, origin);
  const state = cookiesOf(start).join('; ');
  const back = new URL(new URL(start.headers.get('location') as string).searchParams.get('return') as string);
  back.searchParams.set('flisk_token', await signToken(keys, { login, id, aud: origin }, ctx.now()));
  const done = await handle(new Request(back, { headers: { cookie: state } }), ctx, origin);
  return cookiesOf(done).join('; ');
}
