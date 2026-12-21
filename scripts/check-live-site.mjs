#!/usr/bin/env node
import { setTimeout as sleep } from 'node:timers/promises';

const [target, commit, version] = process.argv.slice(2);
if (!['production', 'preview'].includes(target) || !commit || !version) {
  console.error('usage: check-live-site.mjs production|preview COMMIT VERSION');
  process.exit(1);
}
const site = process.env.LIVE_SITE_URL || (target === 'production' ? 'https://kurlo.dev' : 'https://next.kurlo.dev');
const attempts = Number(process.env.CHECK_ATTEMPTS || 5);
const delay = Number(process.env.CHECK_DELAY_MS || 5000);

async function get(path) {
  const response = await fetch(`${site}${path}`, { cache: 'no-store', signal: AbortSignal.timeout(20_000) });
  if (!response.ok) throw new Error(`${path} answered ${response.status}`);
  return { headers: response.headers, text: await response.text() };
}

async function check() {
  const deploy = JSON.parse((await get('/deploy.json')).text);
  if (deploy.commit !== commit) throw new Error(`the site serves commit ${deploy.commit}, expected ${commit}`);

  const home = await get('/');
  const hidden = /noindex/i.test(home.headers.get('x-robots-tag') ?? '');
  if (hidden !== (target === 'preview')) {
    throw new Error(hidden ? 'kurlo.dev is hidden from search engines' : 'the preview is open to search engines');
  }
  const assets = [...new Set([...home.text.matchAll(/(?:href|src)="(\/_astro\/[^"]+\.(?:css|js))"/g)].map(match => match[1]))];
  if (!assets.length) throw new Error('the home page has no styles or scripts');

  const download = await get('/download/');
  if (!download.text.includes(`/releases/download/v${version}/`)) throw new Error(`/download/ does not link to v${version}`);

  for (const path of ['/docs/', '/changelog/', '/llms.txt', '/schemas/kurlo-workspace-yaml-v1.schema.json', ...assets]) await get(path);
}

for (let attempt = 1; attempt <= attempts; attempt++) {
  try {
    await check();
    console.log(`${site} serves ${commit} with Kurlo ${version} downloads.`);
    process.exit(0);
  } catch (error) {
    const reason = error.cause?.message ? `${error.message}: ${error.cause.message}` : error.message;
    console.error(`Attempt ${attempt} of ${attempts}: ${reason}`);
    if (attempt < attempts) await sleep(delay);
  }
}
console.error(`::error::${site} failed its checks`);
process.exit(1);
