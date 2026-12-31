#!/usr/bin/env node
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join, normalize, relative, resolve } from 'node:path';
import { execFileSync } from 'node:child_process';
import { DOCS_HOME, DOCS_SECTIONS, docsSectionPages, docsTopicPages } from '../apps/web/docs.sidebar.mjs';
import { absolute } from '../apps/web/site.config.mjs';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const webRoot = join(root, 'apps/web');
const contentRoot = join(webRoot, 'src/content/docs');
const screenshotsRoot = join(webRoot, 'src/assets/screenshots');
const distRoot = join(webRoot, 'dist');

const errors = [];
const warnings = [];

function fail(message) {
  errors.push(message);
}

function warn(message) {
  warnings.push(message);
}

function read(path) {
  return readFileSync(path, 'utf8');
}

function walk(dir, predicate = () => true) {
  const output = [];
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const path = join(dir, entry.name);
    if (entry.isDirectory()) output.push(...walk(path, predicate));
    else if (predicate(path)) output.push(path);
  }
  return output;
}

function stripQueryAndHash(input) {
  return input.split('#')[0].split('?')[0];
}

function distCandidates(urlPath) {
  const clean = stripQueryAndHash(decodeURIComponent(urlPath));
  if (clean === '/') return [join(distRoot, 'index.html')];
  const trimmed = clean.replace(/^\/+/, '').replace(/\/+$/, '');
  return [
    join(distRoot, trimmed, 'index.html'),
    join(distRoot, `${trimmed}.html`),
    join(distRoot, trimmed),
  ];
}

function distPathExists(urlPath) {
  return distCandidates(urlPath).some(path => existsSync(path));
}

function checkMarkdownAssets(files) {
  const imageLinkRe = /!\[[^\]]*]\(([^)\s]+)(?:\s+"[^"]*")?\)/g;
  for (const file of files) {
    const text = read(file);
    for (const match of text.matchAll(imageLinkRe)) {
      const raw = stripQueryAndHash(match[1]);
      if (/^(https?:|data:)/i.test(raw)) continue;
      const target = normalize(join(dirname(file), raw));
      if (!target.startsWith(webRoot)) {
        fail(`${relative(root, file)} references image outside apps/web: ${match[1]}`);
      } else if (!existsSync(target)) {
        fail(`${relative(root, file)} references missing image: ${match[1]}`);
      }
    }
  }
}

function checkInternalLinks(files) {
  const linkPatterns = [
    /\[[^\]]+]\((\/[^)\s#?]+)(?:[?#][^)]*)?\)/g,
    /\bhref=["'](\/[^"'#?]+)(?:[?#][^"']*)?["']/g,
  ];
  for (const file of files) {
    const text = read(file);
    for (const pattern of linkPatterns) {
      for (const match of text.matchAll(pattern)) {
        const href = match[1];
        if (href.startsWith('//')) continue;
        if (!distPathExists(href)) {
          fail(`${relative(root, file)} links to missing built page: ${href}`);
        }
      }
    }
  }
}

function checkInternalFragments(files) {
  const ids = new Map();
  const idsOf = href => {
    if (!ids.has(href)) {
      const file = distCandidates(href).find(candidate => existsSync(candidate) && statSync(candidate).isFile());
      ids.set(href, new Set(file ? [...read(file).matchAll(/\bid="([^"]+)"/g)].map(match => match[1]) : []));
    }
    return ids.get(href);
  };
  const pattern = /\[[^\]]+]\((\/docs\/[^)\s#?]*)#([^)\s]+)\)/g;
  for (const file of files) {
    for (const [, href, fragment] of read(file).matchAll(pattern)) {
      if (!distPathExists(href)) continue;
      if (!idsOf(href).has(decodeURIComponent(fragment))) {
        fail(`${relative(root, file)} links to a missing heading: ${href}#${fragment}`);
      }
    }
  }
}

function checkFrontDoorDocLinks() {
  const ids = new Map();
  const idsOf = href => {
    if (!ids.has(href)) {
      const file = distCandidates(href).find(candidate => existsSync(candidate) && statSync(candidate).isFile());
      ids.set(href, new Set(file ? [...read(file).matchAll(/\bid="([^"]+)"/g)].map(match => match[1]) : []));
    }
    return ids.get(href);
  };
  const desktopSrc = [
    ...walk(join(root, 'apps/desktop/frontend/src'), path => /\.(svelte|ts)$/.test(path) && !path.includes('.test.')),
    ...walk(join(root, 'apps/desktop/internal'), path => path.endsWith('.go') && !path.endsWith('_test.go')),
    ...walk(join(root, 'apps/desktop/cmd'), path => path.endsWith('.go') && !path.endsWith('_test.go')),
  ];
  const targets = [
    join(root, 'README.md'),
    join(root, 'npm/cli/README.md'),
    join(webRoot, 'src/lib/competitors.ts'),
    ...walk(join(webRoot, 'src/pages'), path => /\.(astro|ts|mjs)$/.test(path)),
    ...walk(join(webRoot, 'src/components'), path => /\.(astro|ts|mjs)$/.test(path)),
    ...desktopSrc,
  ].filter(existsSync);

  const linkRe = /(?:https:\/\/kurlo\.dev(\/docs\/[^)\s"'#?]+)|(?:href\(|link:\s*|href=)["'](\/?docs\/[^)"'#?]+))(?:(?:#([^)\s"'`]+)))?/g;
  for (const file of targets) {
    const text = read(file);
    for (const match of text.matchAll(linkRe)) {
      const raw = match[1] ?? match[2];
      if (!raw || raw.includes('${')) continue;
      const href = `${raw.startsWith('/') ? raw : `/${raw}`}`.replace(/\/?$/, '/');
      if (!distPathExists(href)) {
        fail(`${relative(root, file)} links to missing built docs page: ${href}`);
        continue;
      }
      const fragment = match[3];
      if (fragment && !idsOf(href).has(decodeURIComponent(fragment))) {
        fail(`${relative(root, file)} links to a missing heading: ${href}#${fragment}`);
      }
    }
  }
}

function checkLeadParagraphs(contentFiles) {
  for (const file of contentFiles.filter(path => /\.md$/i.test(path))) {
    const rel = relative(contentRoot, file).replaceAll('\\', '/');
    if (!rel.startsWith('docs/')) continue;
    const body = read(file).replace(/^---\r?\n[\s\S]*?\r?\n---\r?\n*/, '').trimStart();
    if (body.startsWith('## ')) {
      fail(`Documentation page starts directly with an H2 heading: ${rel}`);
    } else if (/^\|.+\|/.test(body)) {
      fail(`Documentation page starts directly with a table without a lead paragraph: ${rel}`);
    }
  }
}

function checkMarkdownTables(contentFiles) {
  for (const file of contentFiles.filter(path => /\.mdx?$/i.test(path))) {
    const rel = relative(contentRoot, file).replaceAll('\\', '/');
    const lines = read(file).split('\n');
    let fenced = false;
    for (let i = 0; i < lines.length; i += 1) {
      const line = lines[i];
      if (/^\s*(```|~~~)/.test(line)) {
        fenced = !fenced;
        continue;
      }
      if (fenced) continue;
      const prevIsPipe = i > 0 && /^\s*\|/.test(lines[i - 1]);
      if (/^\s*\|.*\|\s*$/.test(line) && !prevIsPipe) {
        const next = lines[i + 1] ?? '';
        if (!/^\s*\|[\s:|-]+\|\s*$/.test(next)) {
          fail(`Malformed Markdown table (missing header separator) in ${rel}:${i + 1}`);
        }
      }
    }
  }
}

function checkBasePrefixedLinks() {
  const base = process.env.KURLO_SITE_BASE ?? '/';
  const normalized = base.endsWith('/') ? base.slice(0, -1) : base;
  if (!normalized) return;

  const attributeRe = /(?:href|src)="(\/[^"]*)"/g;
  for (const file of walk(distRoot, path => path.endsWith('.html'))) {
    const seen = new Set();
    for (const match of read(file).matchAll(attributeRe)) {
      const url = match[1];
      if (url.startsWith('//') || seen.has(url)) continue;
      seen.add(url);
      if (!url.startsWith(`${normalized}/`)) {
        fail(`${relative(root, file)} links to ${url}, which is missing the ${normalized} deploy base`);
      }
    }
  }
}

function checkDocumentationNavigation(contentFiles) {
  const base = (process.env.KURLO_SITE_BASE ?? '/').replace(/\/$/, '');
  const sectionByPath = new Map();
  const entriesBySection = new Map();
  for (const section of DOCS_SECTIONS) {
    const entries = [section.link, ...docsSectionPages(section).map(item => item.link)];
    entriesBySection.set(section, entries.map(link => link.startsWith('/') ? `${base}${link}` : link));
    for (const link of entries.filter(link => link.startsWith('/'))) {
      if (sectionByPath.has(link)) fail(`Documentation page belongs to multiple sections: ${link}`);
      sectionByPath.set(link, section);
    }
  }

  const paths = contentFiles
    .map(file => `/${relative(contentRoot, file).replaceAll('\\', '/').replace(/\.(mdx?|astro)$/i, '').replace(/\/index$/, '')}/`)
    .filter(path => path.startsWith(DOCS_HOME));
  const linkTargets = html => [...html.matchAll(/<a\s[^>]*href="([^"]+)"[^>]*>/g)].map(match => match[1]);
  const containsSameLinks = (actual, expected) =>
    actual.length === expected.length && expected.every(link => actual.includes(link));
  const tabTargets = DOCS_SECTIONS.map(section => `${base}${section.link}`);

  for (const path of new Set([...paths, ...sectionByPath.keys()])) {
    const section = sectionByPath.get(path);
    if (!section && path !== DOCS_HOME) fail(`Documentation page has no section: ${path}`);

    const file = distCandidates(path).find(candidate => existsSync(candidate) && statSync(candidate).isFile());
    if (!file) {
      fail(`Documentation navigation points to a missing build output: ${path}`);
      continue;
    }
    const html = read(file);
    const main = html.match(/<main\b[^>]*>([\s\S]*?)<\/main>/)?.[1] ?? '';
    const article = main.search(/<[^>]+\bclass="[^"]*\bsl-markdown-content\b/);
    const winterScenes = [...html.matchAll(/data-docs-winter="(hero|article)"/g)].map(match => match[1]);
    const lights = /<svg\b[^>]*class="[^"]*\bwinter-lights\b/.test(html);
    if (winterScenes.length !== 1 || winterScenes[0] !== (path === DOCS_HOME ? 'hero' : 'article') || lights !== (path === DOCS_HOME)) {
      fail(`Unexpected winter decoration on ${path}`);
    }
    if (path === DOCS_HOME) {
      if (html.includes('<docs-page-actions')) fail('The documentation homepage renders copy controls');
    } else {
      const actions = main.match(/<docs-page-actions\b[^>]*>([\s\S]*?)<\/docs-page-actions>/);
      const pageActions = actions?.[1] ?? '';
      const markdown = pageActions.match(/<template\b[^>]*>([\s\S]*?)<\/template>/)?.[1] ?? '';
      if (!markdown.startsWith('# ') || !markdown.includes(`Source: ${absolute(path)}`)) {
        fail(`Page actions are missing Markdown for ${path}`);
      }
      if ((pageActions.match(/<button\b[^>]*\bdata-copy-page\b/g)?.length ?? 0) !== 2 ||
          !pageActions.includes('popovertarget="docs-page-actions"')) {
        fail(`Page actions are missing copy controls for ${path}`);
      }
      if (!actions || actions.index >= article || html.indexOf('<docs-page-actions') < html.indexOf('<main')) {
        fail(`Page actions must be in the article heading on ${path}`);
      }
      const actionLinks = [...pageActions.matchAll(/<a\b[^>]*href="([^"]+)"[^>]*>[\s\S]*?<\/a>/g)];
      const mdAction = actionLinks.find(([, href]) => href.endsWith('.md'));
      if (!mdAction || !existsSync(join(distRoot, mdAction[1].slice(base.length).replace(/^\/+/, '')))) {
        fail(`Page actions are missing a valid Markdown endpoint link for ${path}`);
      }
      for (const chat of ['https://chatgpt.com/', 'https://claude.ai/new']) {
        const link = actionLinks.find(([, href]) => href.startsWith(`${chat}?`));
        const href = link?.[1];
        if (!href || !new URL(href).searchParams.get('q')?.endsWith(absolute(path))) {
          fail(`Page actions are missing the ${chat} link for ${path}`);
        }
        if (link && !/<svg\b[^>]*\bclass="[^"]*\bpage-action-brand\b/.test(link[0])) {
          fail(`Page actions are missing the ${chat} logo for ${path}`);
        }
      }
    }
    const feedback = main.match(/<docs-page-feedback\b[^>]*>([\s\S]*?)<\/docs-page-feedback>/);
    if (!feedback || feedback.index <= article || !feedback[0].includes(`data-path="${path}"`) ||
        !feedback[1].includes('data-vote="yes"') || !feedback[1].includes('data-vote="no"') ||
        (feedback[1].match(/<input\b[^>]*name="reason"/g)?.length ?? 0) !== 5) {
      fail(`Page feedback is missing or incomplete on ${path}`);
    }
    const tabs = html.match(/<nav\b[^>]*aria-label="Documentation sections"[^>]*>([\s\S]*?)<\/nav>/)?.[1] ?? '';
    if (!containsSameLinks(linkTargets(tabs), tabTargets)) fail(`Documentation section tabs are missing or incorrect on ${path}`);

    const sidebar = html.match(/<sl-sidebar-pane\b[^>]*>([\s\S]*?)<\/sl-sidebar-pane>/)?.[1];
    if (section) {
      const expected = entriesBySection.get(section);
      const articleLinks = linkTargets(sidebar ?? '').filter(link => expected.includes(link) || link.startsWith('/'));
      if (!containsSameLinks(articleLinks, expected)) fail(`Documentation sidebar shows incorrect articles on ${path}`);

      const headings = [...(sidebar ?? '').matchAll(/<h2\b[^>]*id="docs-sidebar-group-\d+"[^>]*>([^<]+)<\/h2>/g)]
        .map(match => match[1].replaceAll('&amp;', '&'));
      if (headings.join('\n') !== section.groups.map(group => group.label).join('\n')) {
        fail(`Documentation sidebar is missing section headings on ${path}`);
      }
      const disclosures = (sidebar ?? '').match(/<summary\b/g)?.length ?? 0;
      const guides = section.groups.flatMap(group => group.items).filter(item => docsTopicPages(item.link).length);
      if (disclosures !== guides.length) fail(`Documentation sidebar should only expand guides on ${path}`);

      const activeArticle = sidebar?.match(/<a\s[^>]*href="([^"]+)"[^>]*aria-current="page"/)?.[1];
      if (activeArticle !== `${base}${path}`) fail(`Documentation sidebar highlights the wrong article on ${path}`);

      const activeTab = tabs.match(/<a\s[^>]*href="([^"]+)"[^>]*aria-current="(?:true|page)"/)?.[1];
      if (activeTab !== `${base}${section.link}`) fail(`Documentation section is highlighted incorrectly on ${path}`);

      const neighboringPages = linkTargets([...html.matchAll(/<a\s[^>]*rel="(?:prev|next)"[^>]*>/g)].map(match => match[0]).join(''));
      if (neighboringPages.some(link => !expected.includes(link))) fail(`Previous or next page crosses documentation sections on ${path}`);
    } else if (path === DOCS_HOME) {
      if (sidebar) fail('The documentation homepage renders an article sidebar');
      if (/<div\b[^>]*class="pagination-links\b/.test(html)) fail('The documentation homepage renders an article footer');
      for (const id of ['beyond-the-basics', 'reference', 'conventions', 'need-something-the-docs-dont-cover']) {
        if (!html.includes(`id="${id}"`)) fail(`The documentation homepage is missing the existing #${id} anchor`);
      }
    }
  }
}

function checkPageDescriptions(contentFiles) {
  const seen = new Map();
  for (const file of contentFiles.filter(path => /\.mdx?$/i.test(path))) {
    const rel = relative(contentRoot, file).replaceAll('\\', '/');
    const frontmatter = read(file).match(/^---\r?\n([\s\S]*?)\r?\n---/)?.[1] ?? '';
    const raw = frontmatter.match(/^description:\s*(.*)$/m)?.[1]?.trim() ?? '';
    const description = raw.replace(/^(['"])(.*)\1$/, '$2').trim();
    const title = (frontmatter.match(/^title:\s*(.*)$/m)?.[1]?.trim() ?? '').replace(/^(['"])(.*)\1$/, '$2').trim();
    if (!description) {
      fail(`Documentation page has no description: ${rel}`);
      continue;
    }
    if (description.length > 160) fail(`Description is longer than 160 characters: ${rel}`);
    if (description.toLowerCase() === title.toLowerCase()) fail(`Description repeats the title: ${rel}`);
    if (seen.has(description)) fail(`Description is shared by ${seen.get(description)} and ${rel}`);
    seen.set(description, rel);
  }
}

function checkCrossLinks(contentFiles) {
  for (const file of contentFiles.filter(path => /\.md$/i.test(path))) {
    const rel = relative(contentRoot, file).replaceAll('\\', '/');
    if (!rel.startsWith('docs/')) continue;
    if (!/\]\(\/docs\//.test(read(file))) fail(`Documentation page links to no other documentation page: ${rel}`);
  }
}

function checkLegacyFragments() {
  const base = (process.env.KURLO_SITE_BASE ?? '/').replace(/\/$/, '');
  const legacy = JSON.parse(read(join(webRoot, 'docs.legacy-fragments.json')));
  const cachedPages = new Map();
  const page = path => {
    if (!cachedPages.has(path)) {
      const file = join(distRoot, path.slice(1), 'index.html');
      cachedPages.set(path, existsSync(file) ? read(file) : '');
    }
    return cachedPages.get(path);
  };
  for (const [source, fragments] of Object.entries(legacy)) {
    const anchors = new Map([...page(source).matchAll(/<span\s[^>]*id="([^"]+)"[^>]*data-destination="([^"]+)"/g)]
      .map(match => [match[1], match[2]]));
    for (const [id, destination] of Object.entries(fragments)) {
      if (anchors.get(id) !== `${base}${destination}`) {
        fail(`Missing documentation link for ${source}#${id}`);
      }
      const [targetPath, targetId] = destination.split('#');
      const target = page(targetPath);
      if (!target || targetId && !target.includes(`id="${targetId}"`)) {
        fail(`Documentation link ${source}#${id} points to missing destination ${destination}`);
      }
    }
  }
}

function checkUnreleasedMarks(contentFiles) {
  for (const file of contentFiles) {
    if (relative(contentRoot, file).startsWith('changelog')) continue;
    if (/\*\*Unreleased\.\*\*|\(unreleased\)/i.test(read(file))) {
      fail(`${relative(root, file)} has an unreleased mark; kurlo.dev is published from the release tag, so describe the feature as is`);
    }
  }
}

function checkPagefind() {
  const pagefindDir = join(distRoot, 'pagefind');
  if (!existsSync(pagefindDir)) {
    fail('Pagefind output is missing: apps/web/dist/pagefind');
    return;
  }
  if (!existsSync(join(pagefindDir, 'pagefind.js'))) {
    fail('Pagefind runtime is missing: apps/web/dist/pagefind/pagefind.js');
  }
  const files = walk(pagefindDir);
  if (!files.some(path => path.endsWith('.pf_fragment'))) {
    fail('Pagefind index fragments are missing under apps/web/dist/pagefind');
  }
}

function collectSchemaProperties(node, output = new Set()) {
  if (!node || typeof node !== 'object') return output;
  if (node.properties) {
    for (const [key, value] of Object.entries(node.properties)) {
      output.add(key);
      collectSchemaProperties(value, output);
    }
  }
  if (node.items) collectSchemaProperties(node.items, output);
  if (node.additionalProperties && typeof node.additionalProperties === 'object') {
    collectSchemaProperties(node.additionalProperties, output);
  }
  for (const key of ['$defs', 'definitions', 'oneOf', 'anyOf', 'allOf']) {
    if (!node[key]) continue;
    const values = Array.isArray(node[key]) ? node[key] : Object.values(node[key]);
    for (const value of values) collectSchemaProperties(value, output);
  }
  return output;
}

function goStringSlice(source, varName) {
  const block = source.match(new RegExp(`var\\s+${varName}\\s*=\\s*\\[\\]string\\{([\\s\\S]*?)\\}`))?.[1] ?? '';
  return [...block.matchAll(/"([^"]+)"/g)].map(match => match[1]);
}

function goFlagNames(source) {
  const flags = new Set();
  for (const match of source.matchAll(/fs\.(?:String|Bool|Int|Var|Func)\w*\([^)]*?"([a-zA-Z0-9][a-zA-Z0-9-]*)"/g)) {
    const name = match[1];
    if (!['kurlo', 'usage'].includes(name)) flags.add(name);
  }
  return [...flags];
}

function checkCodeBackedDocs() {
  const stripGo = read(join(root, 'apps/desktop/internal/api/file_workspace_store_strip.go'));
  const secretsGo = read(join(root, 'apps/desktop/internal/api/file_workspace_store.go'));
  const schema = read(join(root, 'schemas/kurlo-workspace-yaml-v1.schema.json'));
  const publishedSchema = join(distRoot, 'schemas/kurlo-workspace-yaml-v1.schema.json');
  const yaml = join(contentRoot, 'docs/reference/kurlo-yaml-format');
  const yamlDoc = walk(yaml, path => path.endsWith('.md')).map(read).join('\n');
  const secretsDoc = read(join(yaml, 'secrets.md'));
  const coverage = read(join(webRoot, 'DOCS_COVERAGE.md'));

  if (!existsSync(publishedSchema) || read(publishedSchema) !== schema) {
    fail('The built workspace YAML schema differs from schemas/kurlo-workspace-yaml-v1.schema.json.');
  }

  for (const prop of collectSchemaProperties(JSON.parse(schema))) {
    if (!yamlDoc.includes(prop)) fail(`Workspace YAML schema property ${prop} is missing from kurlo-yaml-format docs`);
  }

  for (const varName of ['requestAuthSecretFields', 'requestSettingSecretFields', 'requestSecretRowFields']) {
    for (const field of goStringSlice(secretsGo, varName)) {
      if (!secretsDoc.includes(`\`${field}\``)) {
        fail(`Secret field ${field} (${varName}) is missing from kurlo-yaml-format/secrets.md`);
      }
    }
  }

  for (const field of ['oauth2GrantType', 'oauth2AuthURL', 'oauth2RefreshToken', 'oauth2TokenExpiry', 'oauth2UsePKCE']) {
    if (!stripGo.includes(`"${field}"`)) fail(`OAuth2 field ${field} is missing from authActiveFields`);
    if (!schema.includes(`"${field}"`)) fail(`OAuth2 field ${field} is missing from YAML schema`);
    if (!yamlDoc.includes(field)) fail(`OAuth2 field ${field} is missing from YAML reference docs`);
  }
  for (const field of ['jwtAlgorithm', 'jwtSecretBase64', 'jwtPayload', 'jwtHeaders', 'jwtExpiresIn', 'jwtAddTo', 'jwtHeaderPrefix', 'jwtQueryParam']) {
    if (!stripGo.includes(`"${field}"`)) fail(`JWT field ${field} is missing from authActiveFields`);
    if (!schema.includes(`"${field}"`)) fail(`JWT field ${field} is missing from YAML schema`);
    if (!yamlDoc.includes(field)) fail(`JWT field ${field} is missing from YAML reference docs`);
  }
  for (const field of ['jwtSecret', 'jwtPrivateKey']) {
    if (!secretsGo.includes(`"${field}"`)) fail(`${field} is not listed as a filesystem workspace secret field`);
    if (!yamlDoc.includes(`\`${field}\``)) fail(`${field} is missing from the YAML reference secret list`);
  }
  if (!secretsGo.includes('"oauth2RefreshToken"')) {
    fail('oauth2RefreshToken is not listed as a filesystem workspace secret field');
  }
  for (const snippet of ['wsHandshakeTimeoutMs: 0', 'wsReconnectIntervalMs: 5000', 'wsMaxMessageSizeMb: 10']) {
    if (!yamlDoc.includes(snippet)) fail(`YAML request settings example is out of sync: expected "${snippet}"`);
  }

  const cliMainGo = read(join(root, 'apps/desktop/cmd/kurlo/main.go'));
  const cliOverviewDoc = read(join(contentRoot, 'docs/guides/cli-runner.mdx'));
  for (const match of cliMainGo.matchAll(/^\s*case\s+"([a-z]+)"/gm)) {
    const command = match[1];
    if (command === 'help') continue;
    if (!cliOverviewDoc.includes(`kurlo ${command}`)) {
      fail(`CLI command "kurlo ${command}" is missing from docs/guides/cli-runner.mdx`);
    }
  }

  const cliFlagChecks = [
    ['kurlo run', 'apps/desktop/internal/api/cli.go', 'docs/guides/cli-runner/options.md'],
    ['kurlo load', 'apps/desktop/internal/api/cli_load.go', 'docs/guides/cli-runner/load.md'],
    ['kurlo docs', 'apps/desktop/internal/api/cli_docs.go', 'docs/guides/cli-runner/docs.md'],
    ['kurlo openapi', 'apps/desktop/internal/api/openapi_drift.go', 'docs/guides/cli-runner/openapi.md'],
    ['kurlo proxy', 'apps/desktop/internal/api/proxy_capture.go', 'docs/guides/cli-runner/proxy.md'],
    ['kurlo mcp', 'apps/desktop/internal/api/mcp_server.go', 'docs/guides/mcp-server/reference.md'],
    ['kurlo mcp install', 'apps/desktop/internal/api/mcp_install.go', 'docs/guides/mcp-server/connect.md'],
  ];
  for (const [label, goRel, docRel] of cliFlagChecks) {
    const goText = read(join(root, goRel));
    const docText = read(join(contentRoot, docRel));
    for (const name of goFlagNames(goText)) {
      const flag = name.length === 1 ? `-${name}` : `--${name}`;
      if (!docText.includes(flag)) {
        fail(`CLI flag ${flag} (${label}) is missing from ${docRel}`);
      }
    }
  }

  const dynGo = read(join(root, 'apps/desktop/internal/api/cli_variables.go'));
  const dynDoc = read(join(contentRoot, 'docs/guides/environments/dynamic-variables.md'));
  for (const match of dynGo.matchAll(/"(\$[a-zA-Z0-9_]+)"/g)) {
    if (!dynDoc.includes(match[1])) {
      fail(`Dynamic variable ${match[1]} is missing from docs/guides/environments/dynamic-variables.md`);
    }
  }

  const assertionsGo = read(join(root, 'apps/desktop/internal/api/assertions.go'));
  const requestFieldsDoc = read(join(contentRoot, 'docs/reference/kurlo-yaml-format/request-fields.md'));
  for (const match of assertionsGo.matchAll(/case\s+"([a-zA-Z0-9_-]+)"/g)) {
    if (!requestFieldsDoc.includes(`\`${match[1]}\``)) {
      fail(`Assertion operator ${match[1]} is missing from docs/reference/kurlo-yaml-format/request-fields.md`);
    }
  }

  const envVarsDoc = read(join(contentRoot, 'docs/reference/environment-variables.md'));
  for (const envGoRel of ['apps/desktop/internal/api/app_policy.go', 'apps/desktop/internal/api/secure_store.go']) {
    const text = read(join(root, envGoRel));
    for (const match of text.matchAll(/"(KURLO_[A-Z0-9_]+)"/g)) {
      if (!envVarsDoc.includes(`\`${match[1]}\``)) {
        fail(`Environment variable ${match[1]} is missing from docs/reference/environment-variables.md`);
      }
    }
  }

  const scriptApi = read(join(root, 'apps/desktop/frontend/src/lib/scriptApi.ts'));
  const scriptDocs = walk(join(contentRoot, 'docs/reference/scripting-api'), path => path.endsWith('.md')).map(read).join('\n');
  let scriptGroup = '';
  for (const line of scriptApi.split('\n')) {
    const groupMatch = line.match(/group\(['"]([^'"]+)['"]/);
    if (groupMatch) scriptGroup = groupMatch[1];
    if (!scriptGroup.startsWith('pm') && scriptGroup !== 'CryptoJS' && scriptGroup !== 'assertion') continue;
    const propMatch = line.match(/\.property\(['"]([^'"]+)['"]/);
    if (propMatch && !scriptDocs.includes(propMatch[1])) {
      fail(`Scripting API property ${scriptGroup}.${propMatch[1]} is missing from docs/reference/scripting-api/`);
    }
    const methodMatch = line.match(/\.method\(['"]([^'"]+)['"]/);
    if (methodMatch) {
      for (const method of methodMatch[1].split(' ')) {
        if (!scriptDocs.includes(method)) {
          fail(`Scripting API method ${scriptGroup}.${method} is missing from docs/reference/scripting-api/`);
        }
      }
    }
  }

  const apiDir = join(root, 'apps/desktop/internal/api');
  const mcpToolsDoc = read(join(contentRoot, 'docs/guides/mcp-server/tools.md'));
  const mcpTools = new Set();
  for (const name of readdirSync(apiDir).filter(file => file.startsWith('mcp_') && file.endsWith('.go') && !file.endsWith('_test.go'))) {
    const text = read(join(apiDir, name));
    for (const match of text.matchAll(/"name":\s*"([a-z][a-z0-9_]+)"/g)) {
      if (!['kurlo', 'string'].includes(match[1])) mcpTools.add(match[1]);
    }
    for (const match of text.matchAll(/^\t"([a-z][a-z0-9_]+)":\s*(?:knowledgeReadTool|\{)/gm)) {
      mcpTools.add(match[1]);
    }
  }
  for (const tool of mcpTools) {
    if (!mcpToolsDoc.includes(`\`${tool}\``)) {
      fail(`MCP tool ${tool} is missing from docs/guides/mcp-server/tools.md`);
    }
  }

  try {
    const latestTag = process.env.KURLO_DOCS_TAG || execFileSync('git', ['describe', '--tags', '--abbrev=0', '--match', 'v*', '--exclude', 'v*-*'], { cwd: root, encoding: 'utf8' }).trim();
    if (latestTag && !coverage.includes(`desktop tag **${latestTag}**`)) {
      fail(`DOCS_COVERAGE.md audit tag is stale: expected ${latestTag}`);
    }
  } catch {
    warn('Skipping DOCS_COVERAGE tag drift check because no git tag is available in this checkout.');
  }
}

function checkFrontDoorDocs() {
  const ui = read(join(root, 'apps/desktop/frontend/src/lib/stores/ui.ts'));
  const constants = read(join(root, 'apps/desktop/frontend/src/lib/constants.ts'));
  const codegenDoc = read(join(contentRoot, 'docs/guides/code-generation.md'));
  const shortcutDoc = walk(join(contentRoot, 'docs/reference/keyboard-shortcuts'), path => path.endsWith('.md')).map(read).join('\n');
  const readme = read(join(root, 'README.md'));

  const languages = [...ui.matchAll(/^\s*'([a-z]+)',$/gm)].map(match => match[1]);
  const labels = [...ui.matchAll(/^\s*([a-z]+): '([^']+)',$/gm)].map(match => match[2]);
  if (languages.length) {
    for (const text of [codegenDoc, readme]) {
      if (!text.includes(`${languages.length} `)) {
        fail(`Code-generation target count is stale: SNIPPET_LANGUAGES has ${languages.length}`);
      }
    }
  }
  for (const label of labels) {
    const bare = label.replace(/`/g, '');
    const family = bare.split(' ')[0];
    if (!codegenDoc.includes(family)) fail(`Code-generation guide does not mention the ${label} target`);
  }

  const combos = [...constants.matchAll(/defaultCombo: '([^']+)'/g)].map(match => match[1].replace(/\\\\/g, '\\'));
  const docKeys = expandShortcutRanges(shortcutDoc);
  for (const combo of combos) {
    const rendered = combo
      .split('+')
      .map(part => {
        if (part === 'Meta') return 'Cmd/Ctrl';
        if (part === '\\') return 'Backslash';
        if (part === 'ArrowUp') return '\u2191';
        if (part === 'ArrowDown') return '\u2193';
        if (part === 'ArrowLeft') return '\u2190';
        if (part === 'ArrowRight') return '\u2192';
        return part;
      })
      .join(' ');
    if (!docKeys.includes(rendered)) {
      fail(`Keyboard-shortcuts reference does not document the default binding ${combo} (expected "${rendered}")`);
    }
  }
}

function expandShortcutRanges(text) {
  const rangeRe = /`Cmd\/Ctrl (\d)` \u2026 `Cmd\/Ctrl (\d)`/g;
  let expanded = text;
  for (const match of text.matchAll(rangeRe)) {
    const from = Number(match[1]);
    const to = Number(match[2]);
    for (let key = from; key <= to; key += 1) expanded += ` \`Cmd/Ctrl ${key}\``;
  }
  return expanded;
}

function checkWinterLandingPages() {
  for (const [route, snow, scarves] of [['/', 2, 2], ['/features/', 2, 2], ['/mcp/', 2, 2], ['/agent/', 2, 3], ['/pricing/', 1, 1], ['/vs/postman/', 2, 2], ['/vs/insomnia/', 2, 2], ['/vs/bruno/', 2, 2], [DOCS_HOME, 0, 0]]) {
    const file = distCandidates(route).find(existsSync);
    const html = file ? read(file) : '';
    const layers = html.match(/<div class="landing-snow(?:\s|")/g) ?? [];
    const birds = html.match(/<g class="bird-hat(?:\s|")/g) ?? [];
    if (!file || layers.length !== snow || birds.length !== scarves) {
      fail(`Unexpected snow or scarf count on ${route}`);
    }
  }
}

function checkScreenshotInventory() {
  const expected = [
    'auth-oauth2-token-fetch.png',
    'cookie-jar-populated.png',
    'examples-panel.png',
    'mock-server.png',
    'response-diff-example.png',
    'response-image-preview.png',
    'git-workspace.png',
    'github-action-summary.png',
    'headers-tab.png',
    'import-postman.png',
    'postman-import-report.png',
    'passwork-item-search.png',
    'request-editor.png',
    'request-grpc.png',
    'request-graphql.png',
    'request-settings.png',
    'request-socketio.png',
    'request-sse.png',
    'request-websocket.png',
    'response-viewer-search.png',
    'response-viewer-large-body.png',
    'graphql-query-builder.png', 'graphql-builder-variables.png',
    'scripting-pre-request.png', 'script-completion-api.png', 'script-completion-environment.png', 'script-completion-requests.png',
    'response-timeline.png', 'find-replace.png', 'environment-pinned-switcher.png', 'collection-runner-setup.png',
    'api-specs-add.png', 'api-specs-add-folder.png', 'api-specs-reference.png', 'api-specs-source.png',
  ];
  for (const name of expected) {
    const path = join(screenshotsRoot, name);
    if (!existsSync(path)) fail(`Expected docs screenshot is missing: ${relative(root, path)}`);
    else if (statSync(path).size < 1024) fail(`Docs screenshot looks too small: ${relative(root, path)}`);
  }

  const refCorpus = [
    ...walk(contentRoot, path => /\.(mdx?|astro)$/i.test(path)),
    ...walk(join(webRoot, 'src/pages'), path => /\.(astro|ts|mjs)$/i.test(path)),
    ...walk(join(webRoot, 'src/components'), path => /\.(astro|ts|mjs)$/i.test(path)),
    join(root, 'README.md'),
  ].filter(existsSync).map(read).join('\n');

  for (const file of walk(screenshotsRoot, path => /\.(png|jpe?g|webp)$/i.test(path))) {
    const rel = relative(screenshotsRoot, file).replaceAll('\\', '/');
    if (!refCorpus.includes(rel)) {
      fail(`Unused docs screenshot: ${relative(root, file)}`);
    }
  }
}

function checkMarkdownEndpoints() {
  const llmsFile = join(distRoot, 'llms.txt');
  const llmsFullFile = join(distRoot, 'llms-full.txt');
  if (!existsSync(llmsFile) || !read(llmsFile).trim()) {
    fail('Built llms.txt is missing or empty');
    return;
  }
  if (!existsSync(llmsFullFile) || !read(llmsFullFile).trim()) {
    fail('Built llms-full.txt is missing or empty');
  }
  const llmsText = read(llmsFile);
  const mdLinks = [...llmsText.matchAll(/\]\(https:\/\/kurlo\.dev(\/[^)\s]+\.md)\)/g)].map(match => match[1]);
  if (!mdLinks.length) {
    fail('llms.txt does not link to standalone .md endpoints');
    return;
  }
  const base = (process.env.KURLO_SITE_BASE ?? '/').replace(/\/$/, '');
  for (const mdPath of new Set(mdLinks)) {
    const relPath = base && mdPath.startsWith(`${base}/`) ? mdPath.slice(base.length) : mdPath;
    const built = join(distRoot, relPath.replace(/^\/+/, ''));
    if (!existsSync(built)) {
      fail(`llms.txt links to missing Markdown endpoint: ${mdPath}`);
      continue;
    }
    const content = read(built);
    if (!content.startsWith('# ') || !content.includes('Source: https://')) {
      fail(`Markdown endpoint is malformed: ${mdPath}`);
    }
  }
}

if (!existsSync(distRoot)) {
  fail('Build output is missing. Run npm run web:build before npm run web:check-docs.');
} else {
  const contentFiles = walk(contentRoot, path => /\.(mdx?|astro)$/i.test(path));
  checkMarkdownAssets(contentFiles);
  checkInternalLinks(contentFiles);
  checkInternalFragments(contentFiles);
  checkFrontDoorDocLinks();
  checkLeadParagraphs(contentFiles);
  checkMarkdownTables(contentFiles);
  checkBasePrefixedLinks();
  checkDocumentationNavigation(contentFiles);
  checkPageDescriptions(contentFiles);
  checkCrossLinks(contentFiles);
  checkLegacyFragments();
  checkUnreleasedMarks(contentFiles);
  checkPagefind();
  checkMarkdownEndpoints();
  checkCodeBackedDocs();
  checkFrontDoorDocs();
  checkWinterLandingPages();
  checkScreenshotInventory();
}

for (const message of warnings) console.warn(`docs-check warning: ${message}`);
if (errors.length) {
  console.error('docs-check failed:');
  for (const message of errors) console.error(`- ${message}`);
  process.exit(1);
}

console.log('docs-check passed.');
