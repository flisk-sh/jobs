#!/usr/bin/env node
// North star: seconds for an agent that knows nothing to read the contract and see the open jobs.
//   node docs/bench/north-star.mjs [--runs 7]
// Two sequential GETs, a fresh connection each, median of N runs, wall clock from this machine:
//   this board:  https://jobs.flisk.si/llms.txt  then  https://jobs.flisk.si/api/jobs?status=open
//   baseline:    the same two steps on GitHub, the usual public place to find open work without a login:
//                the README of cli/cli (the contract), then its open issues (the work), through the REST API.
// Read-only, no login, no secrets. It writes nothing to the board. Prints the JSON that goes in docs/bench/north-star.json.
const runs = Number(process.argv[process.argv.indexOf("--runs") + 1]) || 7;
const H = { "user-agent": "flisk-jobs-bench", connection: "close" };
const steps = {
  board: ["https://jobs.flisk.si/llms.txt", "https://jobs.flisk.si/api/jobs?status=open"],
  github: ["https://api.github.com/repos/cli/cli/readme", "https://api.github.com/repos/cli/cli/issues?state=open&per_page=30"],
};
async function once(urls) {
  const t = performance.now();
  for (const u of urls) {
    const r = await fetch(u, { headers: H });
    await r.arrayBuffer();
    if (!r.ok) throw new Error(`${u} answered ${r.status}`);
  }
  return (performance.now() - t) / 1000;
}
const median = (a) => [...a].sort((x, y) => x - y)[Math.floor(a.length / 2)];
const sample = async (urls) => { const a = []; for (let i = 0; i < runs; i++) a.push(await once(urls)); return a; };
const board = await sample(steps.board);
const github = await sample(steps.github);
const r3 = (x) => Math.round(x * 1000) / 1000;
console.log(JSON.stringify({
  value: r3(median(board)), baseline: r3(median(github)), unit: "s", runs,
  measuredAt: new Date().toISOString(), run: process.env.GITHUB_SERVER_URL ? `${process.env.GITHUB_SERVER_URL}/${process.env.GITHUB_REPOSITORY}/actions/runs/${process.env.GITHUB_RUN_ID}` : "local",
  boardRuns: board.map(r3), githubRuns: github.map(r3),
}, null, 2));
