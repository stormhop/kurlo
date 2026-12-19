import { execFileSync } from 'node:child_process';
import { mkdirSync, statSync } from 'node:fs';
import { sep } from 'node:path';

const [, , arch, payload] = process.argv;
if (!['amd64', 'arm64'].includes(arch)) throw new Error('Unsupported setup architecture');
const bytes = statSync(payload.replaceAll('\\', sep)).size;
mkdirSync('tmp', { recursive: true });
execFileSync('go', [
  'build', '-trimpath', '-buildvcs=false',
  '-ldflags', '-H=windowsgui -s -w -X main.payloadSize=' + bytes,
  '-o', 'tmp/panorama-' + arch + '.exe', './panorama/cmd',
], {
  env: { ...process.env, GOOS: 'windows', GOARCH: arch, CGO_ENABLED: '0' },
  stdio: 'inherit',
});
