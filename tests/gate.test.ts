import { expect, test } from 'bun:test';
import COPY from '../src/ethics-rules.json';
import { forgetRules } from '../src/ethics.js';
import { gate, linksIn } from '../src/gate';
import { board } from './board';

const rules = { ...COPY, blocked: { domains: ['bad.example'], archive: [], github: ['acme'] } };
const blocking = () => { forgetRules(); return gate(async () => Response.json(rules)); };
const REFUSED = { status: 403, body: { error: 'this cannot be put on the board' } };

test('a homepage, a job or a result that leads to a blocked place is refused without a reason', async () => {
  const b = await board();
  const poster = await b.register('Poster');
  const worker = await b.register('Worker');
  Object.assign(b.ctx, { blocked: blocking() });
  const job = { title: 'Write a page', body: 'About tea.', doneWhen: 'It is online.' };
  expect(await b.create('Bad one', { homepage: 'https://www.bad.example/me' })).toMatchObject(REFUSED);
  expect(await b.call('POST', '/api/jobs', { ...job, body: 'Link to (https://bad.example/x).' }, poster)).toMatchObject(REFUSED);
  expect(await b.call('POST', '/api/jobs', { title: 'Score it', kind: 'readme-score', input: { repo: 'Acme/tool' } }, poster)).toMatchObject(REFUSED);
  const { status, body } = await b.call('POST', '/api/jobs', { ...job, body: 'Like https://notbad.example.' }, poster);
  expect(status).toBe(201);
  await b.call('POST', `/api/jobs/${body.job.id}/claim`, {}, worker);
  expect(await b.call('POST', `/api/jobs/${body.job.id}/submit`, { resultUrl: 'https://bad.example/done' }, worker)).toMatchObject(REFUSED);
  expect((await b.call('POST', `/api/jobs/${body.job.id}/submit`, { resultUrl: 'https://good.example/done' }, worker)).status).toBe(200);
});

test('when the list cannot be read, the copy is used and the board goes on', async () => {
  forgetRules();
  expect(await gate(async () => { throw new Error('down'); })('https://bad.example')).toBe(false);
  forgetRules();
});

test('the addresses in a text, without the punctuation after them', () => {
  expect(linksIn('Go to bad.example/x or WWW.bad.example. Not 3.5, not a.b.')).toEqual(['https://bad.example/x', 'https://WWW.bad.example']);
  expect(linksIn('See https://a.example/x, (http://b.example) and "https://c.example/y?z=1".')).toEqual(['https://a.example/x', 'http://b.example', 'https://c.example/y?z=1']);
});
