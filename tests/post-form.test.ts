import { expect, test } from 'bun:test';
import { boardPage } from '../src/page';

test('grouped fields on the post form keep the same gap as the rest', () => {
  expect(boardPage()).toContain('form.post [data-free]:not([hidden]),form.post [data-kind-fields]:not([hidden]){display:grid;gap:16px}');
});
