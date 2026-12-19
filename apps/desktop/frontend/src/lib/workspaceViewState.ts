import type { AuthState, KVRow, RequestSettings } from './types/models';
import type { ConflictDrafts } from './gitConflicts';

export type CollectionUnsavedDraft = {
  baseFingerprint: string;
  name: string;
  description: string;
  headers: KVRow[];
  variables: KVRow[];
  auth: AuthState;
  preRequestScriptJs: string;
  testScriptJs: string;
  settings: RequestSettings;
  pinnedEnvironmentIds: string[];
  defaultEnvironmentId: string;
};

export type GitWorkspaceViewState = {
  sideTab: 'changes' | 'history';
  selectedFilePaths: string[];
  conflictDrafts: ConflictDrafts;
  conflictRawMode: boolean;
};

export type ApiReferenceViewState = {
  filter: string;
  schemaFilter: string;
  navScrollTop: number;
  contentScrollTop: number;
};

export type EnvironmentMatrixViewState = {
  workspaceId: string;
  filter: string;
  scrollTop: number;
  scrollLeft: number;
};

export type LoadTestViewState = {
  selectedStepId: string;
  logOpen: boolean;
  follow: boolean;
};

export const collectionUnsavedDrafts = new Map<string, CollectionUnsavedDraft>();
export const gitWorkspaceViews = new Map<string, GitWorkspaceViewState>();
export const apiReferenceViews = new Map<string, ApiReferenceViewState>();
export const mockRouteFilters = new Map<string, string>();
export const mockScrollTops = new Map<string, { routes: number; logs: number }>();
export const runnerFailedOnly = new Map<string, boolean>();
export const runnerScrollTops = new Map<string, number>();
export const environmentMatrixViews = new Map<string, EnvironmentMatrixViewState>();
export const loadTestViews = new Map<string, LoadTestViewState>();
