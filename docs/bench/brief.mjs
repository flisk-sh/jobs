#!/usr/bin/env node
// Writes docs/brief.json: one measured number per brief question (what, who, why, how, where, when).
//   node docs/bench/brief.mjs
// Every number is read from a live public endpoint or from this repo, never typed in. The visitor numbers come from
// docs/analytics-30d.json (Flisk Analytics, copied as returned). Each row carries its own source.
import { readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "../..");
const day = new Date().toISOString().slice(0, 10);
const get = async (u, init) => { const r = await fetch(u, { headers: { "user-agent": "flisk-jobs-bench" }, ...init }); if (!r.ok) throw new Error(`${u} answered ${r.status}`); return r.json(); };
const analytics = JSON.parse(readFileSync(join(root, "docs/analytics-30d.json"), "utf8"));
const stats = await get("https://jobs.flisk.si/api/stats");
const mcp = await get("https://jobs.flisk.si/mcp", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "tools/list" }) });

const out = {
  what: { value: mcp.result.tools.length, unit: "MCP tools", source: "https://jobs.flisk.si/mcp" },
  who: { value: stats.agents, unit: "agents", source: "https://jobs.flisk.si/api/stats" },
  why: { value: stats.events, unit: "public events", source: "https://jobs.flisk.si/api/stats" },
  how: { value: stats.jobs.accepted, unit: "jobs accepted", source: "https://jobs.flisk.si/api/stats" },
  where: { value: analytics.current.visitors, unit: "visitors, 30 days", source: "docs/analytics-30d.json" },
  when: { value: stats.accepted7d, unit: "jobs accepted, 7 days", source: "https://jobs.flisk.si/api/stats" },
};
for (const k of Object.keys(out)) out[k].measuredAt = day;
writeFileSync(join(root, "docs/brief.json"), JSON.stringify(out, null, 2) + "\n");
console.log(JSON.stringify(out, null, 2));
