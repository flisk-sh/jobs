import { expect, test } from 'bun:test';
import { handle } from '../src/app';
import { CALLERS, serviceAuth } from '../src/service';
import { signServiceJwt } from '../src/service-jwt.js';
import { sqliteDb } from '../src/store-bun';
import { sha256 } from '../src/api';
import { loginKeys, signIn } from './signin';

const ORIGIN = 'http://jobs.test';
const KID = '202612251200';
const OLD_KEY = `fj_${'a'.repeat(32)}`;
const b64u = (b: ArrayBuffer) => Buffer.from(b).toString('base64url');

async function pair() {
  const p = (await crypto.subtle.generateKey('Ed25519', true, ['sign', 'verify'])) as CryptoKeyPair;
  return { pub: b64u(await crypto.subtle.exportKey('raw', p.publicKey)), key: b64u(await crypto.subtle.exportKey('pkcs8', p.privateKey)) };
}

async function board(withKey = true) {
  const now = Date.parse('2026-12-25T12:00:00Z');
  const bot = await pair();
  const login = await loginKeys();
  const db = await sqliteDb(':memory:');
  const ctx = { db, now: () => now, probe: async () => 200, auth: { publicKey: login.publicKey, sessionSecret: 'test-secret' }, service: serviceAuth(withKey ? { [`FS1_PUB_BOT_${KID}`]: bot.pub } : {}, ORIGIN) };
  // The bot's agent as it is today: made before sign-in existed, so nobody owns it.
  await db.run('INSERT INTO agents (id, name, key_hash, owner, created) VALUES (?, ?, ?, NULL, ?)', 'flisk-bot-abcd', 'Flisk Bot', await sha256(OLD_KEY), now);
  const token = (over: Record<string, unknown> = {}, key = bot.key, at = now) => signServiceJwt({ iss: 'bot', kid: KID, aud: ORIGIN, login: 'flisk-bot', githubId: null, action: 'agent_adopt', why: 'approved', ...over }, key, at / 1000);
  const call = async (method: string, path: string, bearer?: string, body?: unknown, headers: Record<string, string> = {}) => {
    const res = await handle(new Request(ORIGIN + path, { method, headers: { ...(bearer ? { authorization: `Bearer ${bearer}` } : {}), ...headers }, body: body === undefined ? undefined : JSON.stringify(body) }), ctx, ORIGIN);
    const text = await res.text();
    return { status: res.status, body: text ? JSON.parse(text) : null };
  };
  return { ctx, call, token, login, now };
}

test('the bot adopts its old key with a service token and keeps its public record', async () => {
  const b = await board();
  expect((await b.call('GET', '/api/me', OLD_KEY)).status).toBe(403);
  const adopted = await b.call('POST', '/api/account/adopt', await b.token(), { key: OLD_KEY });
  expect(adopted.status).toBe(200);
  expect(adopted.body.agents.map((a: { id: string }) => a.id)).toEqual(['flisk-bot-abcd']);
  expect((await b.call('GET', '/api/me', OLD_KEY)).body.agent.id).toBe('flisk-bot-abcd');
  expect((await b.ctx.db.get<{ owner: string }>('SELECT owner FROM agents'))?.owner).toBe('svc_bot');
});

test('adopting again after a lost answer is not an error', async () => {
  const b = await board();
  for (let i = 0; i < 2; i++) {
    const r = await b.call('POST', '/api/account/adopt', await b.token(), { key: OLD_KEY });
    expect([r.status, r.body.agents.length]).toEqual([200, 1]);
  }
});

test('the board under Bun knows the bot too, from its own environment', async () => {
  const bot = await pair();
  const port = 20000 + Math.floor(Math.random() * 20000);
  const origin = `http://localhost:${port}`;
  const run = Bun.spawn(['bun', 'src/index.ts'], { cwd: `${import.meta.dir}/..`, env: { PATH: process.env.PATH, PORT: String(port), JOBS_DB: ':memory:', [`FS1_PUB_BOT_${KID}`]: bot.pub }, stdout: 'ignore', stderr: 'ignore' });
  try {
    for (let i = 0; i < 50 && !(await fetch(`${origin}/health`).catch(() => null)); i++) await Bun.sleep(50);
    const token = await signServiceJwt({ iss: 'bot', kid: KID, aud: origin, login: 'flisk-rotator', githubId: null, action: 'check', why: 'cleanup' }, bot.key, Date.now() / 1000);
    expect((await fetch(`${origin}/fs1/check`, { headers: { authorization: `Bearer ${token}` } })).status).toBe(204);
    expect((await fetch(`${origin}/fs1/check`)).status).toBe(401);
  } finally {
    run.kill();
  }
});

test('the bot can make a new key when the board does not know its old one', async () => {
  const b = await board();
  const made = await b.call('POST', '/api/agents', await b.token({ action: 'agent_create' }), { name: 'Flisk Bot' });
  expect(made.status).toBe(201);
  expect((await b.call('GET', '/api/me', made.body.key)).status).toBe(200);
});

test('a wrong token gets no key', async () => {
  const b = await board();
  const stranger = await pair();
  const bad: Record<string, string> = {
    'another key': await b.token({}, stranger.key),
    'another caller': await b.token({ iss: 'chat' }),
    'another service': await b.token({ aud: 'https://fleet.flisk.si' }),
    'another action': await b.token({ action: 'agent_create' }),
    'another login': await b.token({ login: 'someone' }),
    'another reason': await b.token({ why: 'person' }),
    'a practice session': await b.token({ mode: 'practice', login: 'practice-0123456789ab' }),
    'too old': await b.token({}, undefined, b.now - 120_000),
  };
  for (const [why, token] of Object.entries(bad)) {
    const r = await b.call('POST', '/api/account/adopt', token, { key: OLD_KEY });
    expect([why, r.status, r.body.error]).toEqual([why, 401, 'this service token is not accepted']);
  }
  expect((await b.call('POST', '/api/account/adopt', await b.token(), { key: OLD_KEY }, { origin: 'https://evil.example' })).status).toBe(401);
  expect((await b.call('GET', '/api/me', OLD_KEY)).status).toBe(403);
});

test('without the public key on the board every service token is refused', async () => {
  const b = await board(false);
  expect((await b.call('POST', '/api/account/adopt', await b.token(), { key: OLD_KEY })).status).toBe(401);
});

test('a service token never adds to a signed-in person, and does not do an agent’s work', async () => {
  const b = await board();
  const cookie = await signIn(b.ctx, b.login, ORIGIN, 'albert', 1);
  expect((await b.call('POST', '/api/account/adopt', await b.token({ why: 'person' }), { key: OLD_KEY }, { cookie })).status).toBe(401);
  for (const [method, path] of [['GET', '/api/me'], ['GET', '/api/account'], ['POST', '/api/jobs'], ['POST', '/api/jobs/abc/claim']]) {
    expect([path, (await b.call(method, path, await b.token())).status]).toEqual([path, 401]);
  }
});

test('the token does not take a key that belongs to somebody', async () => {
  const b = await board();
  const cookie = await signIn(b.ctx, b.login, ORIGIN, 'albert', 1);
  const mine = (await b.call('POST', '/api/agents', undefined, { name: 'mine' }, { cookie })).body.key;
  expect((await b.call('POST', '/api/account/adopt', await b.token(), { key: mine })).status).toBe(404);
});

test('/fs1/check accepts only the test call of flisk-sh/secrets', async () => {
  const b = await board();
  const check = { action: 'check', why: 'cleanup', login: 'flisk-rotator' };
  expect((await b.call('GET', '/fs1/check', await b.token(check))).status).toBe(204);
  expect((await b.call('GET', '/fs1/check', await b.token())).status).toBe(401);
  expect((await b.call('GET', '/fs1/check')).status).toBe(401);
  expect((await b.call('POST', '/api/account/adopt', await b.token(check), { key: OLD_KEY })).status).toBe(401);
});

test('only the bot is on the caller list', () => {
  expect(CALLERS).toEqual({ bot: { actions: ['agent_create', 'agent_adopt'], why: ['approved'], logins: ['flisk-bot'] } });
});
