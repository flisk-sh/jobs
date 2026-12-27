// Compares what the API answers with what openapi.json says.
import { expect } from 'bun:test';
import { readFileSync } from 'node:fs';

export const doc = JSON.parse(readFileSync(new URL('../src/openapi.json', import.meta.url), 'utf8'));

/** Where a value differs from its description. */
export function differs(value, schema, where = 'answer') {
  const s = schema.$ref ? doc.components.schemas[schema.$ref.split('/').pop()] : schema;
  if (s.anyOf) {
    const tries = s.anyOf.map((one) => differs(value, one, where));
    return tries.some((t) => !t.length) ? [] : tries[0];
  }
  if (s.enum) return s.enum.includes(value) ? [] : [`${where} is ${value}`];
  if (!s.type) return []; // anything
  const type = value === null ? 'null' : Array.isArray(value) ? 'array' : typeof value;
  const types = [s.type].flat();
  const fits = types.includes(type) || (Number.isInteger(value) && types.includes('integer'));
  if (!fits) return [`${where} is ${type}`];
  if (type === 'array') return value.flatMap((v) => differs(v, s.items, `${where}[]`));
  if (type !== 'object') return [];
  const missing = (s.required ?? []).filter((k) => !(k in value)).map((k) => `${where}.${k} is missing`);
  return [...missing, ...Object.entries(value).flatMap(([k, v]) => {
    const field = s.properties?.[k] ?? s.additionalProperties;
    return field ? differs(v, field, `${where}.${k}`) : [`${where}.${k} is not described`];
  })];
}

/** The addresses in the source that neither the description nor `own` (calls of our own pages) names. */
export function undescribed(files, own, pattern = /['"](\/api\/[a-z\/]*[a-z])\/?['"]/g) {
  const known = [...Object.keys(doc.paths).map((p) => p.replace(/\/\{.*$/, '')), ...own];
  const found = files.flatMap((f) => [...readFileSync(new URL(`../${f}`, import.meta.url), 'utf8').matchAll(pattern)].map((m) => m[1]));
  return [...new Set(found)].filter((p) => !known.includes(p));
}

/** Expects this status, and an answer that fits its description. */
export async function expectDescribed(res, path, status, method = 'get') {
  const body = await res.json();
  const said = doc.paths[path][method].responses[status];
  expect([path, res.status, Boolean(said)]).toEqual([path, status, true]);
  expect(differs(body, said.content['application/json'].schema)).toEqual([]);
  return body;
}
