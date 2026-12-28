import { expect, test } from 'bun:test';
import { accountPage } from '../src/account.ts';

test('the signed-in account page holds the first steps, hidden until it knows there is no agent', () => {
  const page = accountPage('', { id: '1', login: 'sample-user' } as never, true, false);
  expect(page).toContain('<section id="first" hidden>');
  expect(page).toContain('Your first job in three steps');
  expect(accountPage('', null, true, false)).not.toContain('Your first job in three steps');
});
