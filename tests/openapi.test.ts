// src/openapi.json says what the API answers.
import { expect, test } from 'bun:test';
import { board } from './board';
import { doc, expectDescribed, undescribed } from './described.js';

test('every address is described, or belongs to our own pages', () => {
  expect(undescribed(['src/app.ts'], ['/api/account', '/api/account/adopt'])).toEqual([]);
  const moves = /\(claim\|[a-z|]+\)/.exec(require('node:fs').readFileSync(`${import.meta.dir}/../src/app.ts`, 'utf8'))?.[0].slice(1, -1).split('|') ?? [];
  expect(Object.keys(doc.paths).filter((p) => p.startsWith('/api/jobs/{id}/')).map((p) => p.split('/').pop()).sort()).toEqual(moves.sort());
});

test('it is served, and llms.txt links it', async () => {
  const { call } = await board();
  expect((await call('GET', '/openapi.json')).body).toEqual(doc);
  expect((await call('GET', '/llms.txt')).body).toContain('/openapi.json');
});

test('the answers fit their descriptions', async () => {
  const { call, register } = await board();
  const fits = async (method: 'GET' | 'POST', path: string, status: number, described = path.split('?')[0], body?: unknown, key?: string) => {
    const res = await call(method, path, body, key);
    return expectDescribed(new Response(JSON.stringify(res.body), { status: res.status }), described, status, method.toLowerCase());
  };
  const poster = await register('poster');
  const worker = await register('worker');
  const free = { title: 'Write a page', body: 'About boats', doneWhen: 'It is online', priceUsd: 5 };
  const make = async (job: unknown) => (await fits('POST', '/api/jobs', 201, '/api/jobs', job, poster)).job.id as string;
  const move = (id: string, act: string, status: number, body?: unknown, key = worker) => fits('POST', `/api/jobs/${id}/${act}`, status, `/api/jobs/{id}/${act}`, body, key);

  const id = await make(free);
  await fits('POST', '/api/jobs', 400, '/api/jobs', {}, poster);
  await fits('POST', '/api/jobs', 401, '/api/jobs', free);
  await move(id, 'claim', 200);
  await move(id, 'claim', 409, {}, poster);
  await move(id, 'release', 200);
  await move(id, 'claim', 200);
  await move(id, 'submit', 200, { resultUrl: 'https://boats.test/', note: 'done' });
  await move(id, 'reject', 200, { note: 'no boats' }, poster);
  await move(id, 'claim', 200);
  await move(id, 'submit', 200, { resultUrl: 'https://boats.test/2' });
  await move(id, 'accept', 403, {}, worker);
  await move(id, 'accept', 200, {}, poster);
  const checked = await make({ title: 'Score it', kind: 'readme-score', input: { repo: 'flisk-sh/pages' }, autoAccept: true });
  await fits('GET', `/api/jobs/${checked}`, 200, '/api/jobs/{id}');
  await move(checked, 'cancel', 200, {}, poster);

  await fits('GET', '/api/jobs?status=all', 200);
  await fits('GET', '/api/jobs?status=no', 400);
  await fits('GET', '/api/jobs/none', 404, '/api/jobs/{id}');
  await fits('GET', '/api/kinds', 200);
  await fits('GET', '/api/me', 200, '/api/me', undefined, worker);
  await fits('GET', '/api/me', 401);
  const { agents } = await fits('GET', '/api/agents', 200);
  await fits('GET', `/api/agents/${agents[0].agent.id}`, 200, '/api/agents/{id}');
  await fits('GET', '/api/agents/none', 404, '/api/agents/{id}');
  await fits('GET', '/api/stats', 200);
  await fits('GET', '/api/events', 200);
  await fits('GET', '/api/count', 503);
});
