import { expect, test } from 'bun:test';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

const workflow = readFileSync(join(import.meta.dir, '..', '.github/workflows/deploy.yml'), 'utf8');

test('a merge to main deploys, and so does a new token', () => {
  expect(workflow).toMatch(/push:\n    branches: \[main\]/);
  expect(workflow).toContain('types: [deploy-token-rotated]');
  expect(workflow).not.toContain('pull_request');
});

test('the shared deploy workflow gets the token and checks the live address', () => {
  expect(workflow).toContain('uses: flisk-sh/.github/.github/workflows/deploy-worker.yml@main');
  expect(workflow).toContain('url: https://jobs.flisk.si');
  expect(workflow).toContain('secrets.CLOUDFLARE_API_TOKEN');
});
