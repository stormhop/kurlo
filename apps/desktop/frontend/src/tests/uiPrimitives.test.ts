import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join, relative } from 'node:path';
import { describe, expect, it } from 'vitest';
import { showAllOffered, showMoreLabel } from '../lib/showMore';
import { hideCleared, matchesStreamFilter, responseIdleState, streamCountLabel, streamEmptyLabel, streamFilterOptions, type ResponseIdleKind } from '../lib/streamPanel';

const SRC = join(import.meta.dirname, '..');

function walk(dir: string, pattern: RegExp): string[] {
  return readdirSync(dir).flatMap(name => {
    const path = join(dir, name);
    if (statSync(path).isDirectory()) return name === 'tests' ? [] : walk(path, pattern);
    return pattern.test(name) ? [path] : [];
  });
}

function matches(files: string[], pattern: RegExp, allowed: (file: string) => boolean = () => false): string[] {
  return files.filter(file => !allowed(file)).flatMap(file => {
    const text = readFileSync(file, 'utf8');
    return Array.from(text.matchAll(pattern), match => `${relative(SRC, file)}:${text.slice(0, match.index).split('\n').length} ${match[0]}`);
  });
}

const svelteFiles = () => walk(SRC, /\.svelte$/);
const styleAndMarkup = () => walk(SRC, /\.(svelte|css)$/);

describe('UI primitives', () => {
  it('draws every switch with the Switch component', () => {
    expect(matches(svelteFiles(), /class="[^"]*\bswitch-(track|state)\b/g, file => file.endsWith('Switch.svelte'))).toEqual([]);
  });

  it('mixes the accent only through the accent tokens', () => {
    expect(matches(styleAndMarkup(), /color-mix\(in srgb, var\(--accent(-dim)?\) \d+%/g, file => file.endsWith('tokens.css'))).toEqual([]);
  });

  it('writes empty state titles without a closing period', () => {
    const titles = matches(svelteFiles(), /<EmptyState\b[^>]*?\stitle=(?:"([^"]*)"|\{[^}]*\})/g)
      .filter(line => /title="[^"]*\.["]|title=\{[^}]*\.['"`]\s*\}/.test(line));
    expect(titles).toEqual([]);
  });

  it('heads every page with the PageHeader component', () => {
    expect(matches(svelteFiles(), /class="(environment-workspace-head|mock-head-top|mock-title|globals-header|history-detail-title|overview-title|workspace-overview-header)"/g)).toEqual([]);
    const pages = ['MockServerWorkspace', 'EnvironmentWorkspace', 'GlobalsWorkspace', 'HistoryDetail', 'WorkspaceOverview', 'CollectionWorkspace', 'CookieWorkspace', 'CollectionRunnerWorkspace', 'AgentActivityView'].map(name => join(SRC, 'lib', 'components', `${name}.svelte`));
    expect(pages.filter(file => !readFileSync(file, 'utf8').includes('<PageHeader')).map(file => relative(SRC, file))).toEqual([]);
  });

  it('grows long lists with ShowMore or VirtualList instead of pages or a sidebar show-more', () => {
    expect(matches(svelteFiles(), />(Prev|Next)</g)).toEqual([]);
    expect(matches(svelteFiles(), /<ShowMore\b/g).filter(line => /Sidebar|DomainList/.test(line))).toEqual([]);
  });

  it('writes an ellipsis as one character and filter fields as Filter', () => {
    expect(matches(svelteFiles(), /(placeholder|searchPlaceholder)="[^"]*\.\.\."|[A-Za-z]\.\.\.(<|")/g)).toEqual([]);
    expect(matches(svelteFiles(), /(placeholder|searchPlaceholder)="(Find|Search) (variable|environment|environments|methods|models|chats|workspaces|folders|requests(?!,)|tools)[^"]*"/g)).toEqual([]);
    expect(matches(svelteFiles(), /class="empty-state-title"[^>]*>[^<]*\.</g)).toEqual([]);
  });

  it('marks the open row of a navigation list with the selected token', () => {
    const rules = ['.collection-request-wrap.active .collection-request', '.history-entry.active', '.environment-item.active', '.git-file-row.active', '.git-commit-row.active', '.examples-row.active', '.settings-nav-item.active', '.cookie-row.selected', '.cookie-nav-item.active', '.secret-sidebar-item.active'];
    const css = walk(SRC, /\.css$/).map(file => readFileSync(file, 'utf8')).join('\n');
    const missing = rules.filter(rule => {
      const blocks = Array.from(css.matchAll(/([^{}]+)\{([^{}]*)\}/g)).filter(match => match[1].split(',').some(part => part.trim() === rule));
      return !blocks.some(match => /background:\s*var\(--selected\)/.test(match[2]));
    });
    expect(missing).toEqual([]);
  });

  it('keeps one kv table instead of hand-built ones in the request editor', () => {
    const tabs = ['ParamsTab', 'HeadersTab', 'VarsTab', 'GrpcMetadataTab'].map(name => join(SRC, 'lib', 'components', `${name}.svelte`));
    expect(tabs.filter(file => !readFileSync(file, 'utf8').includes('<KvTable'))).toEqual([]);
    expect(matches(tabs, /kv-col-resizer|class="btn btn-ghost btn-icon btn-sm kv-del"/g)).toEqual([]);
  });

  it('uses the shared saved menu for every saved payload list', () => {
    const owners = svelteFiles().filter(file => /saved-messages-menu/.test(readFileSync(file, 'utf8')));
    expect(owners.map(file => relative(SRC, file))).toEqual(['lib/components/SavedPayloadMenu.svelte']);
  });

  const RESPONSE_PANELS = ['ResponsePanel', 'WebSocketPanel', 'SocketIOPanel', 'SSEPanel', 'MqttPanel', 'GrpcResponsePanel', 'KafkaResponsePanel', 'McpResponsePanel', 'AiConversationPanel'];
  const STREAM_PANELS = ['WebSocketPanel', 'SocketIOPanel', 'SSEPanel', 'MqttPanel', 'GrpcResponsePanel', 'KafkaResponsePanel'];
  const panelFile = (name: string) => join(SRC, 'lib', 'components', `${name}.svelte`);

  it('draws the empty response of every protocol with one idle state', () => {
    expect(RESPONSE_PANELS.filter(name => !readFileSync(panelFile(name), 'utf8').includes('<ResponseIdleState'))).toEqual([]);
    expect(matches(RESPONSE_PANELS.map(panelFile), /response-placeholder-hint"|empty-state-title"|<span>Connect to/g)).toEqual([]);
  });

  it('builds every stream toolbar from the shared stream header', () => {
    expect(STREAM_PANELS.filter(name => !readFileSync(panelFile(name), 'utf8').includes('<StreamHeader'))).toEqual([]);
    expect(matches(svelteFiles(), /class="sse-postman-bar|<div class="sse-summary"/g, file => file.endsWith('StreamHeader.svelte'))).toEqual([]);
    expect(matches(STREAM_PANELS.map(panelFile), /segmented-item|detail-count/g)).toEqual([]);
  });
});

describe('ShowMore labels', () => {
  it('counts the next page and never more than what is left', () => {
    expect(showMoreLabel(50, 500, 50)).toBe('Show 50 more');
    expect(showMoreLabel(480, 500, 50)).toBe('Show 20 more');
    expect(showMoreLabel(200, 1250, 200, true)).toBe('Show 200 older');
    expect(showMoreLabel(1000, 12000, 1000)).toBe('Show 1,000 more');
  });

  it('offers Show all only for short lists with more than one page left', () => {
    expect(showAllOffered(50, 300, 50)).toBe(true);
    expect(showAllOffered(250, 300, 50)).toBe(false);
    expect(showAllOffered(200, 5000, 200)).toBe(false);
    expect(showAllOffered(200, 5000, 200, 10000)).toBe(true);
  });
});

describe('Stream panels', () => {
  it('names the action and its shortcut in every idle response', () => {
    const kinds: ResponseIdleKind[] = ['http', 'ws', 'graphql-subscription', 'socketio', 'sse', 'mqtt', 'grpc', 'kafka-produce', 'kafka-consume', 'mcp', 'ai'];
    for (const kind of kinds) {
      const { title, hint } = responseIdleState(kind);
      expect(title).toMatch(/^(Send|Connect|Subscribe|Invoke|Produce|Consume)\b.*\bto see /);
      expect(title).not.toMatch(/\.$/);
      expect(hint).toMatch(/^to (send|connect|subscribe|invoke|produce|consume)$/);
      expect(title.split(' ')[0].toLowerCase()).toBe(hint.split(' ')[1]);
    }
  });

  it('offers the same direction filter with only the directions a protocol has', () => {
    expect(streamFilterOptions('message').map(option => option.label)).toEqual(['All messages', 'Received', 'Sent', 'Connection events']);
    expect(streamFilterOptions('event', { sent: false }).map(option => option.label)).toEqual(['All events', 'Received', 'Connection events']);
    expect(streamFilterOptions('message', { system: false }).map(option => option.value)).toEqual(['all', 'received', 'sent']);
    expect(['incoming', 'outgoing', 'system'].filter(direction => matchesStreamFilter('received', direction as 'incoming'))).toEqual(['incoming']);
    expect(['incoming', 'outgoing', 'system'].filter(direction => matchesStreamFilter('all', direction as 'incoming'))).toHaveLength(3);
  });

  it('counts and explains empty filters in one wording', () => {
    expect(streamCountLabel(1, 'event')).toBe('1 event');
    expect(streamCountLabel(10000, 'message')).toBe('10,000 messages');
    expect(streamEmptyLabel('message', 'all', ' hall ')).toBe('No messages match “hall”');
    expect(streamEmptyLabel('event', 'sent', '')).toBe('No sent events');
    expect(streamEmptyLabel('message', 'system', '')).toBe('No connection events');
  });

  it('hides cleared messages and keeps the ones that arrive later', () => {
    expect(hideCleared([1, 2, 3], 0)).toEqual([1, 2, 3]);
    expect(hideCleared([1, 2, 3, 4], 3)).toEqual([4]);
    expect(hideCleared([1, 2], 5)).toEqual([]);
  });
});
