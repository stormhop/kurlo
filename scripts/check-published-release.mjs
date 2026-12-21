#!/usr/bin/env node
import { appendFileSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { setTimeout as sleep } from 'node:timers/promises';

const tag = process.argv[2];
if (!/^v\d+\.\d+\.\d+(-[0-9A-Za-z.-]+)?$/.test(tag ?? '')) {
  console.error('usage: check-published-release.mjs vX.Y.Z');
  process.exit(1);
}
const version = tag.slice(1);
const candidate = version.includes('-');
const repo = process.env.UPDATE_REPOSITORY || 'stormhop/kurlo';
const npmRegistry = process.env.NPM_REGISTRY_URL || 'https://registry.npmjs.org';
const mcpRegistry = process.env.MCP_REGISTRY_URL || 'https://registry.modelcontextprotocol.io';
const attempts = Number(process.env.CHECK_ATTEMPTS || 20);
const delay = Number(process.env.CHECK_DELAY_MS || 30_000);
const jobs = JSON.parse(process.env.JOB_RESULTS || '{}');

const platforms = {
  'darwin-universal': 'kurlo-darwin-universal',
  'darwin-universal-app': 'kurlo-darwin-universal.app.zip',
  'windows-amd64': `kurlo-${version}-windows-amd64-portable.exe`,
  'windows-arm64': `kurlo-${version}-windows-arm64-portable.exe`,
  'linux-amd64': 'kurlo-linux-amd64',
  'linux-amd64-appimage': `kurlo-${version}-linux-amd64.AppImage`,
};
const files = [
  ...Object.values(platforms).flatMap(name => [name, `${name}.minisig`]),
  `kurlo-${version}-darwin-universal.dmg`,
  ...['amd64', 'arm64'].flatMap(arch => [`kurlo-${version}-windows-${arch}-installer.exe`, `kurlo-${version}-windows-${arch}.msix`]),
  ...['chromium', 'firefox'].map(browser => `kurlo-cookie-sync-${version}-${browser}.zip`),
  'latest.json',
  'SHA256SUMS.txt',
  'SHA256SUMS.txt.minisig',
];
const packages = ['cli', ...['darwin', 'linux', 'win32'].flatMap(os => [`${os}-arm64`, `${os}-x64`])];

function gh(...args) {
  return execFileSync('gh', args, { encoding: 'utf8' });
}

async function json(url) {
  const response = await fetch(url, { cache: 'no-store', signal: AbortSignal.timeout(20_000) });
  if (!response.ok) throw new Error(`${url} answered ${response.status}`);
  return response.json();
}

function expect(condition, message) {
  if (!condition) throw new Error(message);
}

function checkGitHub() {
  const release = JSON.parse(gh('release', 'view', tag, '-R', repo, '--json', 'isDraft,isPrerelease,assets'));
  expect(!release.isDraft, `${tag} is still a draft`);
  expect(release.isPrerelease === candidate, `${tag} has the wrong pre-release flag`);
  const latest = JSON.parse(gh('release', 'view', '-R', repo, '--json', 'tagName')).tagName;
  expect((latest === tag) === !candidate, `the latest release is ${latest}`);

  const assets = new Map(release.assets.map(asset => [asset.name, asset]));
  const missing = files.filter(name => !(assets.get(name)?.size > 0));
  expect(!missing.length, `missing files: ${missing.join(', ')}`);

  const manifest = JSON.parse(gh('release', 'download', tag, '-R', repo, '-p', 'latest.json', '-O', '-'));
  expect(manifest.version.replace(/^v/, '') === version, `latest.json describes ${manifest.version}`);
  for (const [platform, name] of Object.entries(platforms)) {
    const entry = manifest.platforms[platform];
    const url = `https://github.com/${repo}/releases/download/${tag}/${name}`;
    expect(entry?.url === url, `latest.json has a wrong ${platform} link`);
    expect(entry.signature === `${url}.minisig`, `latest.json has a wrong ${platform} signature`);
    expect(assets.get(name).digest === `sha256:${entry.sha256}`, `latest.json has a wrong ${platform} checksum`);
  }
  return `${files.length} files, ${Object.keys(platforms).length} update builds with matching checksums`;
}

async function checkNpm() {
  await Promise.all(packages.map(async name => {
    const url = `${npmRegistry}/@kurlo%2f${name}`;
    const { 'dist-tags': tags, versions } = await json(url);
    expect(versions?.[version], `@kurlo/${name}@${version} is not on npm`);
    expect(tags.latest === version, `@kurlo/${name} latest is ${tags.latest}`);
  }));
  return `${packages.length} packages`;
}

async function checkMcp() {
  const { server } = await json(`${mcpRegistry}/v0/servers/dev.kurlo%2Fkurlo/versions/${version}`);
  expect(server?.version === version, `the registry has ${server?.version}`);
  return 'dev.kurlo/kurlo';
}

async function run(name, check) {
  let reason = '';
  for (let attempt = 1; attempt <= attempts; attempt++) {
    try {
      const detail = await check();
      console.log(`${name}: ${detail}`);
      return { name, ok: true, detail };
    } catch (error) {
      reason = String(error.stderr || error.message).trim().split('\n')[0];
      console.error(`${name}, attempt ${attempt} of ${attempts}: ${reason}`);
      if (attempt < attempts) await sleep(delay);
    }
  }
  console.error(`::error::${name}: ${reason}`);
  return { name, ok: false, detail: reason };
}

const finished = name => !(name in jobs) || jobs[name].result === 'success';
const checks = [];
if (finished('publish')) checks.push(run('GitHub release', checkGitHub));
if (!candidate && finished('npm')) checks.push(run('npm', checkNpm));
if (!candidate && finished('mcp-registry')) checks.push(run('MCP Registry', checkMcp));
const results = await Promise.all(checks);

const cell = text => text.replaceAll('|', '\\|');
const lines = [`## Kurlo ${tag}`, ''];
if (Object.keys(jobs).length) {
  lines.push('| Job | Result |', '|---|---|', ...Object.entries(jobs).map(([name, job]) => `| ${name} | ${job.result} |`), '');
}
if (results.length) {
  lines.push('| Published | Check | Details |', '|---|---|---|', ...results.map(result => `| ${result.name} | ${result.ok ? 'passed' : '**failed**'} | ${cell(result.detail)} |`), '');
}
lines.push(finished('publish') ? `[Release page](https://github.com/${repo}/releases/tag/${tag})` : 'Nothing was published.', '');
if (process.env.GITHUB_STEP_SUMMARY) appendFileSync(process.env.GITHUB_STEP_SUMMARY, `${lines.join('\n')}\n`);
else console.log(`\n${lines.join('\n')}`);
process.exit(results.every(result => result.ok) ? 0 : 1);
