import { methodConventionallyHasNoBody, RAW_BODY_CONTENT_TYPES } from './constants';
import { applyPathParams } from './pathParams';
import { appendQueryString } from './queryParams';

function splitCurlFormValue(raw: string): { value: string; contentType: string } {
  const match = /;type=([^;]+)$/i.exec(raw);
  if (!match) return { value: raw, contentType: '' };
  return { value: raw.slice(0, match.index), contentType: match[1].trim() };
}

type CurlRow = { key: string; value: string; enabled: boolean; isFile?: boolean; fileName?: string; contentType?: string };
type CurlAuth = {
  type: string;
  token?: string;
  username?: string;
  password?: string;
  keyName?: string;
  keyValue?: string;
  keyIn?: string;
  awsAccessKey?: string;
  awsSecretKey?: string;
  awsSessionToken?: string;
  awsRegion?: string;
  awsService?: string;
  jwtAddTo?: string;
  jwtHeaderPrefix?: string;
  jwtQueryParam?: string;
};

export const JWT_TOKEN_PLACEHOLDER = '{{jwtToken}}';

export function jwtHeaderValue(auth: { jwtHeaderPrefix?: string }) {
  return `${(auth.jwtHeaderPrefix ?? '').trim() || 'Bearer'} ${JWT_TOKEN_PLACEHOLDER}`;
}

type CurlRequest = {
  method: string;
  url: string;
  params: CurlRow[];
  pathParams?: CurlRow[];
  headers: CurlRow[];
  auth: CurlAuth;
  bodyType: string;
  body: string;
  bodyFilePath?: string;
  formData: CurlRow[];
  hostOverrides?: string;
};

function splitOverrideAddress(value: string): [string, string] {
  const match = /^(\[[^\]]+\]|[^:]+)(?::(\d+))?$/.exec(value.trim());
  if (match) return [match[1], match[2] ?? ''];
  return [`[${value.trim()}]`, ''];
}

function curlConnectTo(overrides: string): string[] {
  return overrides.split(/[,;\n]/).map(entry => entry.trim()).filter(entry => entry.includes('=')).map(entry => {
    const at = entry.indexOf('=');
    const [host, port] = splitOverrideAddress(entry.slice(0, at));
    const [target, targetPort] = splitOverrideAddress(entry.slice(at + 1));
    return `${host}:${port}:${target}:${targetPort}`;
  });
}

function hostOverrideFromCurl(value: string, connectTo: boolean): string {
  const match = /^\+?(\[[^\]]+\]|[^:]*):(\d*):(.+)$/.exec(value.trim());
  if (!match || !match[1] || match[1] === '*') return '';
  const [, host, port, rest] = match;
  const target = connectTo ? rest.replace(/:$/, '') : rest.split(',')[0];
  if (!target || target.startsWith(':')) return '';
  return `${host}${port ? `:${port}` : ''}=${target}`;
}

export function shellQuote(value: string): string {
  return `'${value.replace(/'/g, `'\\''`)}'`;
}

export function toCurl(req: CurlRequest): string {
  const parts: string[] = ['curl'];

  if (req.method !== 'GET') {
    parts.push(`-X ${req.method}`);
  }

  let urlStr = applyPathParams(req.url, req.pathParams);
  const activeParams = req.params.filter(p => p.enabled && p.key);
  if (req.auth.type === 'apikey' && req.auth.keyIn === 'query' && req.auth.keyName) {
    activeParams.push({ key: req.auth.keyName, value: req.auth.keyValue ?? '', enabled: true });
  }
  if (activeParams.length) {
    const query = activeParams.map(p => `${encodeURIComponent(p.key)}=${encodeURIComponent(p.value)}`).join('&');
    urlStr = appendQueryString(urlStr, query);
  }
  if (req.auth.type === 'jwt' && req.auth.jwtAddTo === 'query') {
    urlStr = appendQueryString(urlStr, `${encodeURIComponent((req.auth.jwtQueryParam ?? '').trim() || 'token')}=${JWT_TOKEN_PLACEHOLDER}`);
  }
  parts.push(shellQuote(urlStr));
  for (const target of curlConnectTo(req.hostOverrides ?? '')) parts.push(`--connect-to ${shellQuote(target)}`);

  switch (req.auth.type) {
    case 'bearer':
    case 'oauth2':
      if (req.auth.token) parts.push(`-H ${shellQuote(`Authorization: Bearer ${req.auth.token}`)}`);
      break;
    case 'basic':
      parts.push(`-u ${shellQuote(`${req.auth.username ?? ''}:${req.auth.password ?? ''}`)}`);
      break;
    case 'digest':
      parts.push('--digest', `-u ${shellQuote(`${req.auth.username ?? ''}:${req.auth.password ?? ''}`)}`);
      break;
    case 'aws':
      parts.push(`--aws-sigv4 ${shellQuote(`aws:amz:${req.auth.awsRegion ?? ''}:${req.auth.awsService ?? ''}`)}`);
      parts.push(`-u ${shellQuote(`${req.auth.awsAccessKey ?? ''}:${req.auth.awsSecretKey ?? ''}`)}`);
      if (req.auth.awsSessionToken) parts.push(`-H ${shellQuote(`x-amz-security-token: ${req.auth.awsSessionToken}`)}`);
      break;
    case 'apikey':
      if (req.auth.keyIn === 'header' && req.auth.keyName) {
        parts.push(`-H ${shellQuote(`${req.auth.keyName}: ${req.auth.keyValue ?? ''}`)}`);
      }
      break;
    case 'jwt':
      if (req.auth.jwtAddTo !== 'query') parts.push(`-H ${shellQuote(`Authorization: ${jwtHeaderValue(req.auth)}`)}`);
      break;
  }

  for (const h of req.headers) {
    if (h.enabled && h.key) {
      parts.push(`-H ${shellQuote(`${h.key}: ${h.value}`)}`);
    }
  }

  switch (req.bodyType) {
    case 'json':
    case 'text':
    case 'xml':
    case 'html':
    case 'javascript':
    case 'graphql': {
      const rawContentType = RAW_BODY_CONTENT_TYPES[req.bodyType];
      const hasOwnContentType = req.headers.some(h => h.enabled && h.key.toLowerCase() === 'content-type');
      const carriesBody = Boolean(req.body) || !methodConventionallyHasNoBody(req.method);
      if (!carriesBody) break;
      if (rawContentType && !hasOwnContentType) {
        parts.push(`-H ${shellQuote(`Content-Type: ${rawContentType}`)}`);
      }
      parts.push(`--data-raw ${shellQuote(req.body)}`);
      break;
    }
    case 'urlencoded': {
      const fields = req.formData.filter(r => r.enabled && r.key);
      for (const f of fields) {
        parts.push(`--data-urlencode ${shellQuote(`${f.key}=${f.value}`)}`);
      }
      break;
    }
    case 'form': {
      for (const f of req.formData) {
        if (f.enabled && f.key) {
          const suffix = f.contentType ? `;type=${f.contentType}` : '';
          if (f.isFile) {
            parts.push(`-F ${shellQuote(`${f.key}=@${f.value}${suffix}`)}`);
          } else {
            parts.push(`-F ${shellQuote(`${f.key}=${f.value}${suffix}`)}`);
          }
        }
      }
      break;
    }
    case 'binary':
      if (req.bodyFilePath) {
        parts.push(`--data-binary ${shellQuote(`@${req.bodyFilePath}`)}`);
      }
      break;
  }

  if (req.method === 'GET' && parts.some(part => /^(?:--data|-F )/.test(part))) parts.splice(1, 0, '-X GET');

  return parts.join(' \\\n  ');
}

export type ParsedCurl = Partial<{
  method: string;
  url: string;
  headers: { key: string; value: string }[];
  body: string;
  bodyFilePath: string;
  bodyType: string;
  formData: { key: string; value: string; isFile: boolean; contentType?: string }[];
  username: string;
  password: string;
  followRedirects: boolean;
  insecure: boolean;
  timeoutMs: number;
  proxyUrl: string;
  hostOverrides: string;
  authType: 'basic' | 'digest' | 'ntlm' | 'bearer' | 'aws';
  bearerToken: string;
  awsRegion: string;
  awsService: string;
  error: string;
}>;

export function parseCurl(input: string): ParsedCurl {
  const raw = normalizeCurlInput(input);
  const tokens = tokenise(raw);
  if (!tokens.length || !/^curl(?:\.exe)?$/i.test(tokens[0])) return {};
  const fail = (error: string): ParsedCurl => ({ error });

  const result: ParsedCurl = { method: 'GET', headers: [], formData: [] };
  const getQueryParts: string[] = [];
  let explicitMethod = false;
  let useGet = false;
  let sentAsForm = false;
  let sentAsJson = false;
  let authScheme: 'digest' | 'ntlm' | '' = '';
  let awsSigning = '';
  let uploadFile = '';
  const urlQueryParts: string[] = [];

  let i = 1;
  while (i < tokens.length) {
    const expanded = expandShortCluster(tokens[i]);
    if (expanded) tokens.splice(i, 1, ...expanded);
    const t = tokens[i];
    const request = readOptionValue(tokens, i, ['-X', '--request']);
    const header = readOptionValue(tokens, i, ['-H', '--header']);
    const url = readOptionValue(tokens, i, ['--url']);
    const cookie = readOptionValue(tokens, i, ['-b', '--cookie']);
    const data = readOptionValue(tokens, i, ['-d', '--data', '--data-ascii', '--data-raw']);
    const json = readOptionValue(tokens, i, ['--json']);
    const dataBinary = readOptionValue(tokens, i, ['--data-binary']);
    const dataUrlencode = readOptionValue(tokens, i, ['--data-urlencode']);
    const form = readOptionValue(tokens, i, ['-F', '--form']);
    const formString = readOptionValue(tokens, i, ['--form-string']);
    const user = readOptionValue(tokens, i, ['-u', '--user']);
    const userAgent = readOptionValue(tokens, i, ['-A', '--user-agent']);
    const referer = readOptionValue(tokens, i, ['-e', '--referer']);
    const maxTime = readOptionValue(tokens, i, ['-m', '--max-time']);
    const proxy = readOptionValue(tokens, i, ['-x', '--proxy']);
    const upload = readOptionValue(tokens, i, ['-T', '--upload-file']);
    const urlQuery = readOptionValue(tokens, i, ['--url-query']);
    const bearer = readOptionValue(tokens, i, ['--oauth2-bearer']);
    const awsSigv4 = readOptionValue(tokens, i, ['--aws-sigv4']);
    const resolve = readOptionValue(tokens, i, ['--resolve']);
    const connectTo = readOptionValue(tokens, i, ['--connect-to']);
    const ignored = readOptionValue(tokens, i, IGNORED_VALUE_FLAGS);

    if (request) {
      result.method = request.value.toUpperCase() || 'GET';
      explicitMethod = Boolean(request.value);
      i = request.index;
    } else if (header) {
      const raw = header.value;
      if (raw.startsWith('@')) return fail('headers read from a file (-H @file) are not supported; paste them inline');
      const colon = raw.indexOf(':');
      if (colon > 0) {
        result.headers!.push({ key: raw.slice(0, colon).trim(), value: raw.slice(colon + 1).trim() });
      }
      i = header.index;
    } else if (url) {
      if (url.value) result.url = cleanUrlToken(url.value);
      i = url.index;
    } else if (cookie) {
      if (looksLikeCookieHeader(cookie.value)) {
        const existing = result.headers!.find(h => h.key.toLowerCase() === 'cookie');
        if (existing) existing.value = `${existing.value}; ${cookie.value.trim()}`;
        else result.headers!.push({ key: 'Cookie', value: cookie.value.trim() });
      }
      i = cookie.index;
    } else if (data) {
      const literal = t === '--data-raw' || t.startsWith('--data-raw=');
      if (!literal && data.value.startsWith('@') && result.body === undefined && data.value.length > 1) {
        result.bodyType = 'binary';
        result.bodyFilePath = data.value.slice(1);
      } else {
        result.body = [result.body, data.value].filter(Boolean).join('&');
        result.bodyType = result.bodyType === 'binary' ? 'text' : result.bodyType ?? 'text';
        if (data.value) getQueryParts.push(data.value);
      }
      sentAsForm = true;
      if (!explicitMethod && (!result.method || result.method === 'GET')) result.method = 'POST';
      i = data.index;
    } else if (json) {
      if (json.value.startsWith('@') && result.body === undefined && json.value.length > 1) {
        result.bodyType = 'binary';
        result.bodyFilePath = json.value.slice(1);
      } else {
        result.body = (result.body ?? '') + json.value;
        result.bodyType = 'json';
      }
      sentAsJson = true;
      if (!explicitMethod && (!result.method || result.method === 'GET')) result.method = 'POST';
      i = json.index;
    } else if (dataBinary) {
      const v = dataBinary.value;
      if (v.startsWith('@')) {
        result.bodyType = 'binary';
        result.bodyFilePath = v.slice(1);
      } else {
        result.body = v;
        result.bodyType = 'text';
      }
      if (!explicitMethod && (!result.method || result.method === 'GET')) result.method = 'POST';
      i = dataBinary.index;
    } else if (dataUrlencode) {
      const row = parseDataUrlencode(dataUrlencode.value);
      if (row) {
        result.formData!.push(row);
      } else {
        result.body = [result.body, dataUrlencode.value].filter(Boolean).join('&');
      }
      const queryPart = encodeDataQuery(dataUrlencode.value);
      if (queryPart) getQueryParts.push(queryPart);
      result.bodyType = 'urlencoded';
      if (!explicitMethod && (!result.method || result.method === 'GET')) result.method = 'POST';
      i = dataUrlencode.index;
    } else if (form || formString) {
      const raw = (form ?? formString)!.value;
      const eq = raw.indexOf('=');
      if (eq > 0) {
        const key = raw.slice(0, eq);
        const { value: val, contentType } = splitCurlFormValue(raw.slice(eq + 1));
        const isFile = Boolean(form) && val.startsWith('@');
        result.formData!.push({ key, value: isFile ? val.slice(1) : val, isFile, ...(contentType ? { contentType } : {}) });
      }
      result.bodyType = 'form';
      if (!explicitMethod && (!result.method || result.method === 'GET')) result.method = 'POST';
      i = (form ?? formString)!.index;
    } else if (user) {
      const colon = user.value.indexOf(':');
      result.username = colon >= 0 ? user.value.slice(0, colon) : user.value;
      result.password = colon >= 0 ? user.value.slice(colon + 1) : '';
      i = user.index;
    } else if (userAgent) {
      if (userAgent.value) result.headers!.push({ key: 'User-Agent', value: userAgent.value });
      i = userAgent.index;
    } else if (referer) {
      if (referer.value) result.headers!.push({ key: 'Referer', value: referer.value });
      i = referer.index;
    } else if (maxTime) {
      const seconds = Number(maxTime.value);
      if (Number.isFinite(seconds) && seconds > 0) result.timeoutMs = Math.round(seconds * 1000);
      i = maxTime.index;
    } else if (proxy) {
      if (proxy.value) result.proxyUrl = proxy.value;
      i = proxy.index;
    } else if (resolve || connectTo) {
      const override = hostOverrideFromCurl((resolve ?? connectTo)!.value, Boolean(connectTo));
      if (override) result.hostOverrides = [result.hostOverrides, override].filter(Boolean).join(', ');
      i = (resolve ?? connectTo)!.index;
    } else if (upload) {
      if (!upload.value || upload.value === '-' || upload.value === '.') return fail('uploading from standard input (-T -) is not supported');
      uploadFile = upload.value;
      i = upload.index;
    } else if (urlQuery) {
      const part = encodeUrlQuery(urlQuery.value);
      if (part === null) return fail('--url-query values read from a file are not supported');
      if (part) urlQueryParts.push(part);
      i = urlQuery.index;
    } else if (bearer) {
      result.bearerToken = bearer.value;
      i = bearer.index;
    } else if (awsSigv4) {
      awsSigning = awsSigv4.value;
      i = awsSigv4.index;
    } else if (t === '--digest' || t === '--ntlm') {
      authScheme = t === '--digest' ? 'digest' : 'ntlm';
    } else if (t === '--basic') {
      authScheme = '';
    } else if (t === '--next' || t === '-:') {
      return fail('paste one request at a time; --next starts another request');
    } else if (t === '-L' || t === '--location' || t === '--location-trusted') {
      result.followRedirects = true;
    } else if (t === '-k' || t === '--insecure') {
      result.insecure = true;
    } else if (t === '-G' || t === '--get') {
      useGet = true;
    } else if (t === '-I' || t === '--head') {
      result.method = 'HEAD';
      explicitMethod = true;
    } else if (ignored) {
      i = ignored.index;
    } else if (!t.startsWith('-')) {
      setUrlCandidate(result, t);
    } else if (!isIgnorableFlag(t)) {
      return fail(`curl option ${t.split('=')[0]} is not supported`);
    }
    i++;
  }

  if (!result.url) return fail('the command has no URL');
  if (urlQueryParts.length) result.url = appendQueryParts(result.url, urlQueryParts);
  if (uploadFile) {
    const baseName = uploadFile.split(/[\\/]/).pop() ?? uploadFile;
    if (/^[a-z][a-z\d+.-]*:\/\/[^/?#]+\/(?:[^?#]*\/)?$/i.test(result.url)) result.url += encodeURIComponent(baseName);
    delete result.body;
    result.formData = [];
    result.bodyType = 'binary';
    result.bodyFilePath = uploadFile;
    if (!explicitMethod) result.method = 'PUT';
  }
  if (awsSigning) {
    const [, , region = '', service = ''] = awsSigning.split(':');
    result.authType = 'aws';
    if (region) result.awsRegion = region;
    if (service) result.awsService = service;
  } else if (result.bearerToken !== undefined) {
    result.authType = 'bearer';
  } else if (result.username !== undefined) {
    result.authType = authScheme || 'basic';
  }

  if (useGet && getQueryParts.length && result.url) {
    result.url = appendQueryParts(result.url, getQueryParts);
    delete result.body;
    delete result.bodyType;
    result.formData = [];
    if (!explicitMethod) result.method = 'GET';
  }

  const hasHeader = (name: string) => result.headers!.some(h => h.key.toLowerCase() === name);
  if (sentAsJson) {
    if (!hasHeader('content-type')) result.headers!.push({ key: 'Content-Type', value: 'application/json' });
    if (!hasHeader('accept')) result.headers!.push({ key: 'Accept', value: 'application/json' });
  } else if (sentAsForm && result.bodyType === 'text' && !hasHeader('content-type')) {
    if (looksUrlencoded(result.body ?? '')) result.bodyType = 'urlencoded';
    else result.headers!.push({ key: 'Content-Type', value: 'application/x-www-form-urlencoded' });
  }

  if (result.body && result.bodyType === 'text') {
    const ct = result.headers?.find(h => h.key.toLowerCase() === 'content-type')?.value ?? '';
    if (ct.includes('application/json')) result.bodyType = 'json';
    else if (ct.includes('application/javascript') || ct.includes('text/javascript')) result.bodyType = 'text';
    else if (ct.includes('application/xml') || ct.includes('text/xml')) result.bodyType = 'xml';
    else if (ct.includes('text/html')) result.bodyType = 'html';
    else if (ct.includes('application/x-www-form-urlencoded') && looksUrlencoded(result.body)) result.bodyType = 'urlencoded';
  }

  return result;
}

function looksUrlencoded(body: string) {
  if (!body || /[\s{}[\]"<>]/.test(body)) return false;
  return body.split('&').every(part => /^[^=&]+=[^=]*$/.test(part));
}

const SHORT_BOOLEAN_FLAGS = 'LkGIsSvfgiNqjnORZJlB0123468#';
const SHORT_VALUE_FLAGS = 'XHdFuAemxbocCDEKPQrTwyYztU';

function expandShortCluster(token: string): string[] | null {
  if (token.length <= 2 || !token.startsWith('-') || token.startsWith('--')) return null;
  const expanded: string[] = [];
  for (let index = 1; index < token.length; index += 1) {
    const flag = token[index];
    if (SHORT_BOOLEAN_FLAGS.includes(flag)) {
      expanded.push(`-${flag}`);
      continue;
    }
    if (SHORT_VALUE_FLAGS.includes(flag)) {
      expanded.push(`-${token.slice(index)}`);
      break;
    }
    return null;
  }
  return expanded.length > 1 ? expanded : null;
}

const IGNORED_BOOLEAN_FLAGS = new Set([
  '--anyauth',
  '--append',
  '--cert-status',
  '--compressed',
  '--compressed-ssh',
  '--create-dirs',
  '--crlf',
  '--disable',
  '--disable-eprt',
  '--disable-epsv',
  '--fail',
  '--fail-early',
  '--fail-with-body',
  '--false-start',
  '--globoff',
  '--http0.9',
  '--http1.0',
  '--http1.1',
  '--http2',
  '--http2-prior-knowledge',
  '--http3',
  '--http3-only',
  '--ignore-content-length',
  '--include',
  '--ipv4',
  '--ipv6',
  '--junk-session-cookies',
  '--list-only',
  '--location-trusted',
  '--netrc',
  '--netrc-optional',
  '--no-buffer',
  '--path-as-is',
  '--post301',
  '--post302',
  '--post303',
  '--progress-bar',
  '--proxy-insecure',
  '--raw',
  '--remote-header-name',
  '--remote-name',
  '--remote-name-all',
  '--remote-time',
  '--retry-all-errors',
  '--retry-connrefused',
  '--show-error',
  '--silent',
  '--ssl',
  '--ssl-reqd',
  '--sslv2',
  '--sslv3',
  '--suppress-connect-headers',
  '--tcp-fastopen',
  '--tcp-nodelay',
  '--tlsv1',
  '--tlsv1.0',
  '--tlsv1.1',
  '--tlsv1.2',
  '--tlsv1.3',
  '--tr-encoding',
  '--verbose',
  '--xattr',
]);

function isIgnorableFlag(token: string): boolean {
  if (/^-[A-Za-z0-9#]$/.test(token)) return SHORT_BOOLEAN_FLAGS.includes(token[1]);
  return IGNORED_BOOLEAN_FLAGS.has(token) || /^--no-[a-z0-9-]+$/.test(token);
}

function encodeUrlQuery(value: string): string | null {
  return value.startsWith('+') ? value.slice(1) : encodeDataQuery(value);
}

function encodeDataQuery(value: string): string | null {
  const eq = value.indexOf('=');
  const at = value.indexOf('@');
  if (at >= 0 && (eq < 0 || at < eq)) return null;
  if (eq < 0) return encodeURIComponent(value);
  const name = value.slice(0, eq);
  const content = encodeURIComponent(value.slice(eq + 1));
  return name ? `${name}=${content}` : content;
}

const IGNORED_VALUE_FLAGS = [
  '-c',
  '-C',
  '-D',
  '-E',
  '-K',
  '-o',
  '-P',
  '-Q',
  '-r',
  '-t',
  '-U',
  '-w',
  '-y',
  '-Y',
  '-z',
  '--abstract-unix-socket',
  '--cacert',
  '--capath',
  '--cert',
  '--cert-type',
  '--connect-timeout',
  '--ciphers',
  '--config',
  '--continue-at',
  '--cookie-jar',
  '--crlfile',
  '--curves',
  '--dns-servers',
  '--dump-header',
  '--egd-file',
  '--expect100-timeout',
  '--happy-eyeballs-timeout-ms',
  '--hostpubmd5',
  '--hostpubsha256',
  '--interface',
  '--keepalive-time',
  '--key',
  '--key-type',
  '--limit-rate',
  '--local-port',
  '--max-filesize',
  '--max-redirs',
  '--netrc-file',
  '--noproxy',
  '--output',
  '--output-dir',
  '--pass',
  '--pinnedpubkey',
  '--preproxy',
  '--proto',
  '--proto-default',
  '--proto-redir',
  '--proxy-cacert',
  '--proxy-header',
  '--proxy-user',
  '--pubkey',
  '--quote',
  '--random-file',
  '--range',
  '--request-target',
  '--retry',
  '--retry-delay',
  '--retry-max-time',
  '--socks4',
  '--socks4a',
  '--socks5',
  '--socks5-hostname',
  '--speed-limit',
  '--speed-time',
  '--stderr',
  '--time-cond',
  '--tls-max',
  '--tls13-ciphers',
  '--trace',
  '--trace-ascii',
  '--unix-socket',
  '--write-out',
];

function normalizeCurlInput(input: string): string {
  const continuation = /(?:\\|[\^`]\s*)\r?\n\s*/y;
  let quote = '';
  let out = '';
  for (let i = 0; i < input.length; i += 1) {
    const ch = input[i];
    if (quote !== "'" && quote !== '$') {
      continuation.lastIndex = i;
      const match = continuation.exec(input);
      if (match) {
        out += ' ';
        i += match[0].length - 1;
        continue;
      }
    }
    if (ch === '\\' && quote !== "'" && i + 1 < input.length) {
      out += ch + input[i + 1];
      i += 1;
      continue;
    }
    if (quote) {
      if (ch === (quote === '$' ? "'" : quote)) quote = '';
    } else if (ch === "'" || ch === '"') {
      quote = ch === "'" && input[i - 1] === '$' ? '$' : ch;
    }
    out += ch;
  }
  return out.trim();
}

function readOptionValue(tokens: string[], index: number, flags: string[]): { value: string; index: number } | null {
  const token = tokens[index];
  for (const flag of flags) {
    if (token === flag) {
      return tokens[index + 1] === undefined
        ? { value: '', index }
        : { value: tokens[index + 1], index: index + 1 };
    }
    if (flag.startsWith('--') && token.startsWith(`${flag}=`)) {
      return { value: token.slice(flag.length + 1), index };
    }
    if (/^-[A-Za-z]$/.test(flag) && token.startsWith(flag) && token.length > flag.length) {
      return { value: token.slice(flag.length), index };
    }
  }
  return null;
}

function cleanUrlToken(value: string): string {
  return value.replace(/^['"]|['"]$/g, '');
}

function looksLikeUrl(value: string): boolean {
  const clean = cleanUrlToken(value).trim();
  return /^[a-z][a-z\d+.-]*:\/\//i.test(clean)
    || /^localhost(?::|\/|$)/i.test(clean)
    || /^127(?:\.\d{1,3}){3}(?::|\/|$)/.test(clean)
    || /^\[[^\]]+\](?::|\/|$)/.test(clean)
    || /^[^\s/]+\.[^\s]+/.test(clean)
    || clean.startsWith('/')
    || clean.startsWith('{{');
}

const URL_SCHEME = /^[a-z][a-z\d+.-]*:\/\//i;

function setUrlCandidate(result: ParsedCurl, value: string) {
  const clean = cleanUrlToken(value);
  if (!result.url || !looksLikeUrl(result.url) || (URL_SCHEME.test(clean) && !URL_SCHEME.test(result.url))) {
    result.url = clean;
  }
}

function appendQueryParts(url: string, parts: string[]): string {
  const cleanParts = parts.map(part => part.trim()).filter(Boolean);
  if (!cleanParts.length) return url;
  const hashIndex = url.indexOf('#');
  const base = hashIndex >= 0 ? url.slice(0, hashIndex) : url;
  const hash = hashIndex >= 0 ? url.slice(hashIndex) : '';
  const separator = base.includes('?') ? (base.endsWith('?') || base.endsWith('&') ? '' : '&') : '?';
  return `${base}${separator}${cleanParts.join('&')}${hash}`;
}

function looksLikeCookieHeader(value: string): boolean {
  return value.trim().includes('=');
}

function parseDataUrlencode(value: string): { key: string; value: string; isFile: boolean } | null {
  const eq = value.indexOf('=');
  if (eq > 0) {
    return { key: value.slice(0, eq), value: value.slice(eq + 1), isFile: false };
  }
  const at = value.indexOf('@');
  if (at > 0) {
    return { key: value.slice(0, at), value: value.slice(at + 1), isFile: false };
  }
  return null;
}

const ANSI_C_ESCAPES: Record<string, string> = {
  a: '\x07', b: '\b', e: '\x1b', E: '\x1b', f: '\f', n: '\n', r: '\r', t: '\t', v: '\v',
  '\\': '\\', "'": "'", '"': '"', '?': '?',
};

function readAnsiCQuoted(input: string, start: number): { value: string; next: number } {
  let value = '';
  let i = start;
  while (i < input.length && input[i] !== "'") {
    if (input[i] !== '\\' || i + 1 >= input.length) {
      value += input[i];
      i++;
      continue;
    }
    const next = input[i + 1];
    if (next in ANSI_C_ESCAPES) {
      value += ANSI_C_ESCAPES[next];
      i += 2;
      continue;
    }
    const hex = next === 'x' ? /^[0-9a-fA-F]{1,2}/.exec(input.slice(i + 2)) : null;
    const unicode = next === 'u' ? /^[0-9a-fA-F]{1,4}/.exec(input.slice(i + 2)) : next === 'U' ? /^[0-9a-fA-F]{1,8}/.exec(input.slice(i + 2)) : null;
    const octal = /^[0-7]{1,3}/.exec(input.slice(i + 1));
    if (hex || unicode) {
      const digits = (hex ?? unicode)![0];
      value += String.fromCodePoint(Number.parseInt(digits, 16));
      i += 2 + digits.length;
    } else if (octal) {
      value += String.fromCharCode(Number.parseInt(octal[0], 8));
      i += 1 + octal[0].length;
    } else {
      value += `\\${next}`;
      i += 2;
    }
  }
  return { value, next: i < input.length ? i + 1 : i };
}

function tokenise(input: string): string[] {
  const tokens: string[] = [];
  let i = 0;
  let token = '';
  let inToken = false;
  const push = () => {
    if (inToken) tokens.push(token);
    token = '';
    inToken = false;
  };
  while (i < input.length) {
    const ch = input[i];
    if (ch === ' ' || ch === '\t' || ch === '\n' || ch === '\r') {
      push();
      i++;
      continue;
    }
    inToken = true;
    if (ch === '$' && input[i + 1] === "'") {
      const quoted = readAnsiCQuoted(input, i + 2);
      token += quoted.value;
      i = quoted.next;
      continue;
    }
    if (ch === "'") {
      i++;
      while (i < input.length && input[i] !== "'") {
        token += input[i];
        i++;
      }
      if (input[i] === "'") i++;
      continue;
    }
    if (ch === '"') {
      i++;
      while (i < input.length && input[i] !== '"') {
        if (input[i] === '\\' && i + 1 < input.length && '$`"\\\n'.includes(input[i + 1])) {
          i++;
          token += input[i];
        } else {
          token += input[i];
        }
        i++;
      }
      if (input[i] === '"') i++;
      continue;
    }
    if (ch === '\\' && i + 1 < input.length) {
      token += input[i + 1];
      i += 2;
      continue;
    }
    token += ch;
    i++;
  }
  push();
  return tokens;
}
