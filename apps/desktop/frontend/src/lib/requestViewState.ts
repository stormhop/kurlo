import type { ResponseSearchOptions } from './response-render';
import type { StreamFilter } from './streamPanel';

export type AiPanelViewState = {
  tab: 'chat' | 'raw' | 'tests';
  reply: string;
  composerError: string;
  stickToBottom: boolean;
  chatScrollTop: number;
  rawScrollTop: number;
  testsScrollTop: number;
  openThinking: string[];
  rawOpen: string[];
  rawExpanded: string[];
};

export type HttpResponseViewState = {
  searchOpen: boolean;
  search: string;
  searchOptions: ResponseSearchOptions;
  filterOpen: boolean;
  filter: string;
  bodyPage: number;
  bodyScrollTop: number;
  headersScrollTop: number;
  cookiesScrollTop: number;
  diffScrollTop: number;
  timelineScrollTop: number;
  foldedLines: number[];
  diffCollapsed: boolean;
};

export type GrpcPanelViewState = {
  messageFilter: StreamFilter;
  expandedIds: string[];
  clearedThrough: number | null;
  visibleCount: number;
  messagesScrollTop: number;
  metadataScrollTop: number;
  trailersScrollTop: number;
  search: string;
  searchOpen: boolean;
};

export type KafkaPanelViewState = {
  query: string;
  topic: string;
  detail: 'value' | 'key' | 'headers' | 'metadata';
  selectedKey: string;
  tab: 'messages' | 'scripts';
  searchOpen: boolean;
  clearedCount: number;
  listScrollTop: number;
  detailScrollTop: number;
  ranMode?: string;
};

export type BrokerPanelViewState = {
  query: string;
  address: string;
  detail: 'value' | 'headers' | 'metadata';
  tab: 'messages' | 'scripts';
  searchOpen: boolean;
  clearedCount: number;
  selectedIndex: number;
  ranListening?: boolean;
};

export type McpPanelViewState = {
  tab: 'result' | 'raw' | 'stderr' | 'notifications';
  scrollTops: Record<'result' | 'raw' | 'stderr' | 'notifications', number>;
};

export type StreamPanelViewState = {
  searchQuery: string;
  searchOpen: boolean;
  filter: StreamFilter;
  responseTab: 'messages' | 'headers' | 'connection';
  topicFilter: string;
  atTop: boolean;
  following: boolean;
  expandedIds: string[];
  visibleCount: number;
  listScrollTop: number;
  secondaryScrollTop: number;
};

export function defaultHttpResponseViewState(): HttpResponseViewState {
  return {
    searchOpen: false,
    search: '',
    searchOptions: { caseSensitive: false, wholeWord: false, regex: false },
    filterOpen: false,
    filter: '',
    bodyPage: 0,
    bodyScrollTop: 0,
    headersScrollTop: 0,
    cookiesScrollTop: 0,
    diffScrollTop: 0,
    timelineScrollTop: 0,
    foldedLines: [],
    diffCollapsed: true,
  };
}
