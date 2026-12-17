import { getCollection } from 'astro:content';
import { DOCS_HOME, DOCS_SECTIONS, docsSectionPages, docsTopicPages } from '../../docs.sidebar.mjs';
import { SITE_NAME } from '../../site.constants.mjs';
import { absolute } from '../../site.config.mjs';

type SidebarItem = { label: string; link: string };

export type LlmsPage = { group: string; label: string; url: string; description: string; body: string };

export const LLMS_SUMMARY =
  'Kurlo is a free, open-source (MIT) desktop API client for HTTP, GraphQL, gRPC, WebSocket, Socket.IO, SSE, Kafka, MQTT, SOAP, MCP, and AI requests. No account, no seats, no cloud, no telemetry: collections are plain YAML files on your disk, and Git is how a team shares them.';

export const LLMS_DETAILS = [
  'It runs Postman `pm.*` scripts as written, links variables to thirteen secret managers (Vault, 1Password, AWS, GCP, Azure, Passwork, KeePassXC, and more), and imports Postman v2/v3, Insomnia v4, Bruno, OpenAPI, AsyncAPI, WSDL, `.http`, HAR, and cURL. It also includes an intercepting Capture proxy, a local mock server, a collection runner, k6 load testing, OpenAPI sync and API reference, and browser CORS/CSP emulation.',
  'Inside the app, Agent mode runs and edits requests with your own model, Claude Code, or Codex behind per-change approvals. From the terminal, `kurlo mcp` is an MCP server (`npx -y @kurlo/cli mcp install` configures Claude Code, Cursor, Codex, VS Code, and other clients), while `kurlo run`, `kurlo load`, `kurlo docs`, `kurlo openapi`, and `kurlo proxy` cover CI and automation.',
];

function pageLink(id: string): string {
  const slug = id.replace(/(^|\/)index$/, '').replace(/\/$/, '');
  return slug ? `/${slug}/` : '/';
}

const ENTITIES: Record<string, string> = { '&lt;': '<', '&gt;': '>', '&quot;': '"', '&#39;': "'", '&nbsp;': ' ', '&amp;': '&' };

function removeTags(text: string): string {
  let previous;
  do {
    previous = text;
    text = text.replace(/<\/?[A-Za-z][A-Za-z0-9.-]*(\s[^<>]*)?\/?>/g, '');
  } while (text !== previous);
  return text;
}

function stripTags(line: string): string {
  const withCode = line.replace(/<code>([\s\S]*?)<\/code>/g, (_, code: string) => `\`${code}\``);
  return withCode
    .split(/(`[^`]*`)/)
    .map(part => (part.startsWith('`') ? part : removeTags(part)))
    .join('')
    .replace(/&(lt|gt|quot|#39|nbsp|amp);/g, entity => ENTITIES[entity]);
}

export function cleanBody(body: string): string {
  let fenced = false;
  const lines: string[] = [];
  for (const line of body.split('\n')) {
    if (/^\s*(```|~~~)/.test(line)) {
      fenced = !fenced;
      lines.push(line);
      continue;
    }
    if (fenced) {
      lines.push(line);
      continue;
    }
    if (/^\s*import\s.+from\s/.test(line) || /^\s*!\[[^\]]*\]\([^)]*\)\s*$/.test(line)) continue;
    const text = stripTags(line);
    if (text.trim() === '' && line.trim() !== '') continue;
    lines.push(text === line ? line : text.trim());
  }
  return lines
    .join('\n')
    .replace(/\]\(\/(?!\/)/g, `](${absolute('/')}`)
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

export async function llmsPages(): Promise<LlmsPage[]> {
  const entries = await getCollection('docs');
  const byLink = new Map(entries.map(entry => [pageLink(entry.id), entry]));
  const pages: LlmsPage[] = [];
  const add = (group: string, item: SidebarItem) => {
    if (!item.link.startsWith('/')) return;
    const entry = byLink.get(item.link);
    if (!entry) return;
    const topics = docsTopicPages(item.link);
    const cleaned = cleanBody(entry.body ?? '');
    const topicLines = topics.map(topic => {
      const desc = byLink.get(topic.link)?.data.description ?? '';
      return `- [${topic.label}](${absolute(topic.link)})${desc ? `: ${desc}` : ''}`;
    });
    const body = topicLines.length
      ? [cleaned, '## In this guide', topicLines.join('\n')].filter(Boolean).join('\n\n')
      : cleaned;
    pages.push({
      group,
      label: item.label,
      url: absolute(item.link),
      description: entry.data.description ?? '',
      body,
    });
  };
  add('Docs', { label: 'Overview', link: DOCS_HOME });
  for (const section of DOCS_SECTIONS) {
    for (const item of docsSectionPages(section)) add(section.label, item);
  }
  return pages;
}

export function textResponse(body: string): Response {
  return new Response(`${body.trim()}\n`, { headers: { 'Content-Type': 'text/plain; charset=utf-8' } });
}

export function llmsHeader(): string {
  return [`# ${SITE_NAME}`, '', `> ${LLMS_SUMMARY}`, '', ...LLMS_DETAILS.flatMap(line => [line, ''])].join('\n');
}
