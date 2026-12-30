// The microphone (flisk-sh/flisk-inference ADR 0010): a person talks, and it types. The page has to show it and let its frame hear.
import { expect, test } from 'bun:test';
import { readFileSync } from 'node:fs';
import { withSecurityHeaders } from '../src/security-headers.ts';
test('only this page and the voice frame get the microphone, and the shared mic is served', () => {
  expect(withSecurityHeaders(new Response('')).headers.get('permissions-policy')).toContain('microphone=(self "https://inference.flisk.si")');
  expect(readFileSync(new URL('../public/voice-mic.js', import.meta.url), 'utf8')).toContain('/voice/frame');
});
