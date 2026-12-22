import { chooseEnvFileToImport, getEnvironment, setEnvironment } from '../../backend';
import { makeEnvironment } from '../../normalizers';
import { mkRow, clampName } from '../../constants';
import type { Collection, Environment, EnvironmentColor, KVRow, SecretSource, SidebarView, Workspace } from '../../types/models';
import { normalizeEnvironmentColor } from '../../environmentColors';
import { environmentForCollectionEntry, pinnedEnvironments, withoutPinnedEnvironment } from '../../collectionEnvironments';
import type { VariableSuggestion } from '../../variables';
import { templateVariableKey, variableTemplate } from '../../variables';
import { resolveDynamicVariable } from '../../dynamicVariables';
import { environmentRowValue, isLinkedSecretMarker, linkedSecretRef, normalizeSecretSources } from '../../linkedSecrets';
import { changedValues, enabledValues, environmentsForStore, mapEnvironmentBaselines, trackEnvironmentEdit } from '../../manualWorkspaceEdits';
import {
  addMatrixKey,
  buildEnvironmentMatrix,
  matrixKeyProblem,
  removeMatrixKey,
  renameMatrixKey,
  secretFor,
  setMatrixSecret,
  setMatrixValue,
  unsetMatrixValue,
} from '../../environmentMatrix';
import {
  effectiveEnvironmentRows,
  environmentChildren,
  environmentParentCandidates,
  inheritedEnvironmentRows,
  type InheritedRow,
} from '../../environmentInheritance';

export type EnvironmentView = 'single' | 'matrix';
export const ENVIRONMENT_VIEW_KEY = 'kurlo.environmentView.v1';

export type EnvironmentChanges = { environmentUpdates?: Record<string, string>; environmentRemoved?: string[] };

export function environmentValuesAfterChanges(values: Record<string, string>, changes: EnvironmentChanges) {
  const next = { ...values, ...changes.environmentUpdates };
  for (const key of changes.environmentRemoved ?? []) delete next[key];
  return next;
}

export function readEnvironmentView(): EnvironmentView {
  try {
    return localStorage.getItem(ENVIRONMENT_VIEW_KEY) === 'matrix' ? 'matrix' : 'single';
  } catch {
    return 'single';
  }
}

const VARIABLE_RESOLUTION_DEPTH = 20;

type EnvironmentHost = {
  trashEnvironment: (environment: import('../../types/models').Environment) => void;
  activeEnvironmentId: string;
  activeWorkspaceId: string;
  autosave: boolean;
  autosaveDelayMs: number;
  environmentMenuOpen: boolean;
  environmentToast: string;
  environmentToastTimer: ReturnType<typeof setTimeout> | null;
  environmentSaveState: 'idle' | 'dirty' | 'saving' | 'saved';
  environmentPersistTimer: ReturnType<typeof setTimeout> | null;
  environmentSavedTimer: ReturnType<typeof setTimeout> | null;
  environments: Environment[];
  environmentBaselines: Map<string, Environment>;
  collections: Collection[];
  environmentScopeKey: string;
  environmentScopePinnedIds: string[];
  environmentOutsideScopeId: string | null;
  workspaceBlocked: boolean;
  environmentView: EnvironmentView;
  workspaces: Workspace[];
  sidebarView: SidebarView;
  topView: string;
  activeEnvironment: Environment | undefined;
  activeWorkspaceEnvironments: Environment[];
  openPromptDialog: (title: string, initialValue?: string, message?: string) => Promise<string | null>;
  openNameDialog: (title: string, initialValue?: string, message?: string) => Promise<string | null>;
  openConfirmDialog: (title: string, message: string, confirmLabel?: string, danger?: boolean) => Promise<boolean>;
  openAlertDialog: (title: string, message: string) => Promise<unknown>;
  guardWorkspaceWritable: (action?: string) => boolean;
  persistRequestStore: () => Promise<boolean>;
  syncActiveEnvironmentFromBackend: () => Promise<void>;
  syncBackendEnvironment: () => Promise<void>;
  environmentValuesFor: (environmentId: string) => Record<string, string>;
  activeEnvironmentValues: () => Record<string, string>;
  environmentVariableSuggestions: (environmentId?: string) => VariableSuggestion[];
  activeSecretEnvironmentKeys: () => string[];
  activeSecretEnvironmentValues: () => string[];
  redactedActiveEnvironmentValues: () => Record<string, string>;
  selectEnvironment: (environmentId: string) => Promise<void>;
  showEnvironmentScopeToast: (message: string) => void;
  resolveTemplate: (value: string, values?: Record<string, string>) => string;
  environmentRowsWithTrailing: (rows: KVRow[]) => KVRow[];
  scheduleEnvironmentPersist: (delay?: number) => void;
  saveEnvironment: () => Promise<boolean>;
  mergeActiveEnvironmentValues: (values: Record<string, string>) => Promise<boolean>;
  updateWorkspaceEnvironments: (change: (environment: Environment) => KVRow[], onlyId?: string) => void;
  editEnvironments: (next: Environment[]) => void;
  changeEnvironmentsEverywhere: (change: (environment: Environment) => Environment) => void;
  hasUnsavedEnvironmentChanges: () => boolean;
  applyScriptChangesToSavedEnvironment: (environmentId: string, updates: Record<string, string>, removed: string[]) => void;
};

export function mergeEnvironmentRowsWithValues(rows: KVRow[], values: Record<string, string>, inherited: Map<string, InheritedRow> = new Map()) {
  const remaining = new Map(Object.entries(values));
  const next: KVRow[] = [];
  const trailing = rows.at(-1);
  const trailingIsBlank = Boolean(trailing && !trailing.key && !trailing.value && !trailing.description && !trailing.isFile);
  for (const row of rows) {
    const key = row.key.trim();
    if (!key) continue;
    if (!row.enabled) {
      next.push(row);
      continue;
    }
    if (!Object.prototype.hasOwnProperty.call(values, key)) continue;
    next.push(linkedSecretRef(row) ? row : { ...row, key, value: values[key], enabled: true });
    remaining.delete(key);
  }
  for (const [key, value] of remaining) {
    if (isLinkedSecretMarker(value)) continue;
    const inheritedRow = inherited.get(key);
    if (inheritedRow?.imported) continue;
    const source = inheritedRow?.row;
    if (source && source.value === value) continue;
    const row = mkRow();
    next.push({ ...row, ...source, id: row.id, key, value, enabled: true });
  }
  return [...next, trailingIsBlank ? trailing! : mkRow()];
}

export const environmentFeature = {
  environmentLabel(this: EnvironmentHost) {
    return this.activeEnvironment?.name ?? 'No environment';
  },
  environmentValuesFor(this: EnvironmentHost, environmentId: string) {
    const values: Record<string, string> = {};
    const environment = this.environments.find(candidate => candidate.id === environmentId && candidate.workspaceId === this.activeWorkspaceId);
    if (!environment) return values;
    for (const [key, { row }] of effectiveEnvironmentRows(this.environments, environment.id)) values[key] = environmentRowValue(row);
    return values;
  },
  activeEnvironmentValues(this: EnvironmentHost) {
    return this.environmentValuesFor(this.activeEnvironmentId);
  },
  environmentVariableSuggestions(this: EnvironmentHost, environmentId = this.activeEnvironmentId): VariableSuggestion[] {
    const environment = this.environments.find(candidate => candidate.id === environmentId && candidate.workspaceId === this.activeWorkspaceId);
    if (!environment) return [];
    return [...effectiveEnvironmentRows(this.environments, environment.id)].map(([key, { row, sourceId, sourceName, imported }]) => (
      {
        key,
        value: row.value,
        description: row.description,
        secret: (row.secret ?? false) || Boolean(linkedSecretRef(row)),
        ...(linkedSecretRef(row) ? { linked: linkedSecretRef(row) } : {}),
        source: { kind: 'environment' as const, id: sourceId, name: sourceName, ...(imported || linkedSecretRef(row) ? { readonly: true } : {}) },
      }
    ));
  },
  activeSecretEnvironmentKeys(this: EnvironmentHost) {
    return this.environmentVariableSuggestions()
      .filter(row => row.secret)
      .map(row => row.key);
  },
  activeSecretEnvironmentValues(this: EnvironmentHost) {
    return this.environmentVariableSuggestions()
      .filter(row => row.secret && row.value && !isLinkedSecretMarker(row.value))
      .map(row => row.value);
  },
  redactedActiveEnvironmentValues(this: EnvironmentHost) {
    const values = this.activeEnvironmentValues();
    const redacted = { ...values };
    for (const key of this.activeSecretEnvironmentKeys()) {
      redacted[key] = variableTemplate(key);
    }
    return redacted;
  },
  resolveTemplate(this: EnvironmentHost, value: string, values = this.activeEnvironmentValues()) {
    if (!value || !value.includes('{{')) return value;
    const substitute = (input: string) => input.replace(/\{\{([^{}]*)\}\}/g, (match, raw: string) => {
      if (Object.prototype.hasOwnProperty.call(values, raw.trim())) return values[raw.trim()];
      const key = templateVariableKey(raw);
      if (!key) return match;
      if (Object.prototype.hasOwnProperty.call(values, key)) return values[key];
      return resolveDynamicVariable(key) ?? match;
    });
    let resolved = substitute(value);
    for (let depth = 1; depth < VARIABLE_RESOLUTION_DEPTH && resolved.includes('{{'); depth += 1) {
      const next = substitute(resolved);
      if (next === resolved) break;
      resolved = next;
    }
    return resolved;
  },
  resolveRows(this: EnvironmentHost, rows: KVRow[], values = this.activeEnvironmentValues()) {
    return rows.map(row => ({ ...row, key: this.resolveTemplate(row.key, values), value: this.resolveTemplate(row.value, values) }));
  },
  environmentHasValues(this: EnvironmentHost, environment: Environment) {
    return environment.values.some(row => row.enabled && row.key.trim());
  },
  environmentValueCount(this: EnvironmentHost, environment: Environment) {
    return environment.values.filter(row => row.enabled && row.key.trim()).length;
  },
  async selectEnvironment(this: EnvironmentHost, environmentId: string) {
    if (!this.guardWorkspaceWritable('Environment selection')) return;
    this.activeEnvironmentId = environmentId;
    this.environmentMenuOpen = false;
    await setEnvironment(this.environmentValuesFor(environmentId));
    await this.persistRequestStore();
  },
  async useEnvironment(this: EnvironmentHost, environmentId: string) {
    await this.selectEnvironment(environmentId);
    const name = this.environments.find(environment => environment.id === environmentId)?.name ?? 'No environment';
    const message = environmentId ? `Using ${name}` : 'No environment selected';
    if (this.environmentToastTimer) clearTimeout(this.environmentToastTimer);
    this.environmentToast = message;
    this.environmentToastTimer = setTimeout(() => {
      if (this.environmentToast === message) this.environmentToast = '';
      this.environmentToastTimer = null;
    }, 1800);
  },
  showEnvironmentScopeToast(this: EnvironmentHost, message: string) {
    if (this.environmentToastTimer) clearTimeout(this.environmentToastTimer);
    this.environmentToast = message;
    this.environmentToastTimer = setTimeout(() => {
      if (this.environmentToast === message) this.environmentToast = '';
      this.environmentToastTimer = null;
    }, 2400);
  },
  async enterEnvironmentScope(this: EnvironmentHost, collection: Collection | null | undefined) {
    if (collection === undefined) return;
    const key = collection ? [collection.id, ...(collection.environmentIds ?? []), collection.defaultEnvironmentId ?? ''].join('\u001f') : '\u0000';
    if (key === this.environmentScopeKey) return;
    this.environmentScopeKey = key;
    const previousPins = this.environmentScopePinnedIds;
    const pins = pinnedEnvironments(collection ?? undefined, this.activeWorkspaceEnvironments).map(environment => environment.id);
    this.environmentScopePinnedIds = pins;
    if (this.workspaceBlocked) return;
    if (!pins.length) {
      const outside = this.environmentOutsideScopeId;
      this.environmentOutsideScopeId = null;
      if (outside === null || !previousPins.includes(this.activeEnvironmentId)) return;
      const target = this.activeWorkspaceEnvironments.some(environment => environment.id === outside) ? outside : '';
      if (target === this.activeEnvironmentId) return;
      await this.selectEnvironment(target);
      const name = this.environments.find(environment => environment.id === target)?.name;
      this.showEnvironmentScopeToast(name ? `Using ${name} again` : 'No environment selected');
      return;
    }
    if (!previousPins.length) this.environmentOutsideScopeId = this.activeEnvironmentId;
    const next = environmentForCollectionEntry(collection ?? undefined, this.activeWorkspaceEnvironments, this.activeEnvironmentId);
    if (next === null || next === this.activeEnvironmentId) return;
    await this.selectEnvironment(next);
    const name = this.environments.find(environment => environment.id === next)?.name ?? 'No environment';
    this.showEnvironmentScopeToast(`Using ${name} for ${collection?.name ?? ''}`);
  },
  async createEnvironment(this: EnvironmentHost) {
    if (!this.guardWorkspaceWritable('Creating environments')) return;
    const workspaceId = this.activeWorkspaceId || this.workspaces[0]?.id;
    if (!workspaceId) return;
    const name = await this.openNameDialog('New environment', `Environment ${this.activeWorkspaceEnvironments.length + 1}`, 'Create a set of variables reusable as {{name}} in requests.');
    if (!name) return;
    const environment = makeEnvironment(workspaceId, name);
    this.environments = [...this.environments, environment];
    this.activeEnvironmentId = environment.id;
    this.sidebarView = 'environments';
    this.topView = 'environment';
    await this.persistRequestStore();
  },
  async renameEnvironment(this: EnvironmentHost, environmentId: string, nextName: string) {
    if (!this.guardWorkspaceWritable('Renaming environments')) return;
    const environment = this.environments.find(candidate => candidate.id === environmentId);
    if (!environment) return;
    const name = clampName(nextName);
    if (!name || name === environment.name) return;
    this.editEnvironments(this.environments.map(candidate => candidate.id === environmentId ? { ...candidate, name } : candidate));
    if (this.autosave) await this.saveEnvironment();
  },
  async setEnvironmentProtected(this: EnvironmentHost, environmentId: string, isProtected: boolean) {
    if (!this.guardWorkspaceWritable('Environment changes')) return;
    this.changeEnvironmentsEverywhere(candidate => {
      if (candidate.id !== environmentId) return candidate;
      const { protected: _previous, ...rest } = candidate;
      return isProtected ? { ...rest, protected: true } : rest;
    });
    await this.persistRequestStore();
  },
  async setEnvironmentConfirmSend(this: EnvironmentHost, environmentId: string, confirmSend: boolean) {
    if (!this.guardWorkspaceWritable('Environment changes')) return;
    this.changeEnvironmentsEverywhere(candidate => {
      if (candidate.id !== environmentId) return candidate;
      const { confirmSend: _previous, ...rest } = candidate;
      return confirmSend ? { ...rest, confirmSend: true } : rest;
    });
    await this.persistRequestStore();
  },
  async setEnvironmentSandbox(this: EnvironmentHost, environmentId: string, sandbox: boolean) {
    if (!this.guardWorkspaceWritable('Environment changes')) return;
    this.changeEnvironmentsEverywhere(candidate => {
      if (candidate.id !== environmentId) return candidate;
      const { sandbox: _previous, ...rest } = candidate;
      return sandbox ? { ...rest, sandbox: true } : rest;
    });
    await this.persistRequestStore();
  },
  async setEnvironmentSecretSources(this: EnvironmentHost, environmentId: string, sources: SecretSource[]) {
    if (!this.guardWorkspaceWritable('Environment changes')) return false;
    const next = normalizeSecretSources(sources);
    this.changeEnvironmentsEverywhere(candidate => {
      if (candidate.id !== environmentId) return candidate;
      const { secretSources: _previous, ...rest } = candidate;
      return next.length ? { ...rest, secretSources: next } : rest;
    });
    return this.persistRequestStore();
  },
  async setEnvironmentColor(this: EnvironmentHost, environmentId: string, color: EnvironmentColor | '') {
    if (!this.guardWorkspaceWritable('Environment changes')) return;
    const next = normalizeEnvironmentColor(color);
    this.editEnvironments(this.environments.map(candidate => {
      if (candidate.id !== environmentId) return candidate;
      const { color: _previous, ...rest } = candidate;
      return next ? { ...rest, color: next } : rest;
    }));
    if (this.autosave) await this.saveEnvironment();
  },
  async setEnvironmentParent(this: EnvironmentHost, environmentId: string, parentId: string) {
    if (!this.guardWorkspaceWritable('Environment changes')) return;
    const environment = this.environments.find(candidate => candidate.id === environmentId);
    if (!environment) return;
    if (parentId && !environmentParentCandidates(this.environments, environment).some(candidate => candidate.id === parentId)) return;
    this.editEnvironments(this.environments.map(candidate => {
      if (candidate.id !== environmentId) return candidate;
      const { parentId: _previous, ...rest } = candidate;
      return parentId ? { ...rest, parentId } : rest;
    }));
    if (environmentId === this.activeEnvironmentId) await this.syncBackendEnvironment();
    if (this.autosave) await this.saveEnvironment();
  },
  async deleteEnvironment(this: EnvironmentHost, environmentId: string) {
    if (!this.guardWorkspaceWritable('Deleting environments')) return;
    const environment = this.environments.find(candidate => candidate.id === environmentId);
    if (!environment) return;
    const children = environmentChildren(this.environments, environmentId);
    const grandparent = this.environments.find(candidate => candidate.id === environment.parentId);
    const childNote = children.length
      ? ` ${children.map(child => child.name).join(', ')} ${children.length === 1 ? 'inherits' : 'inherit'} from it and will ${grandparent ? `inherit from ${grandparent.name} instead` : 'keep only the values set there'}.`
      : '';
    const confirmed = await this.openConfirmDialog('Delete environment', `Delete “${environment.name}” from this workspace?${childNote} You can restore it from Recently deleted until you quit Kurlo.`, 'Delete', true);
    if (!confirmed) return;
    this.trashEnvironment(environment);
    const baselines = new Map(this.environmentBaselines);
    baselines.delete(environmentId);
    this.environmentBaselines = baselines;
    this.environments = this.environments.filter(candidate => candidate.id !== environmentId);
    this.changeEnvironmentsEverywhere(candidate => {
      if (candidate.parentId !== environmentId) return candidate;
      const { parentId: _previous, ...rest } = candidate;
      return environment.parentId ? { ...rest, parentId: environment.parentId } : rest;
    });
    if (this.collections.some(collection => collection.environmentIds?.includes(environmentId))) {
      this.collections = this.collections.map(collection => withoutPinnedEnvironment(collection, environmentId));
    }
    if (this.activeEnvironmentId === environmentId) this.activeEnvironmentId = '';
    if (this.topView === 'environment') this.topView = 'overview';
    await this.persistRequestStore();
  },
  async openEnvironment(this: EnvironmentHost, environmentId: string) {
    if (!this.guardWorkspaceWritable('Environment editing')) return;
    this.activeEnvironmentId = environmentId;
    this.sidebarView = 'environments';
    this.topView = 'environment';
    await this.persistRequestStore();
  },
  environmentRowsWithTrailing(this: EnvironmentHost, rows: KVRow[]) {
    const next = rows.length ? rows : [mkRow()];
    const last = next.at(-1);
    return last && (last.key || last.value || last.description || last.isFile) ? [...next, mkRow()] : next;
  },
  editEnvironments(this: EnvironmentHost, next: Environment[]) {
    if (!this.autosave) this.environmentBaselines = trackEnvironmentEdit(this.environments, next, this.environmentBaselines);
    this.environments = next;
    this.scheduleEnvironmentPersist();
  },
  changeEnvironmentsEverywhere(this: EnvironmentHost, change: (environment: Environment) => Environment) {
    this.environments = this.environments.map(change);
    this.environmentBaselines = mapEnvironmentBaselines(this.environmentBaselines, change);
  },
  hasUnsavedEnvironmentChanges(this: EnvironmentHost) {
    return this.environmentBaselines.size > 0;
  },
  environmentsForStore(this: EnvironmentHost, environments: Environment[]) {
    return environmentsForStore(environments, this.environmentBaselines);
  },
  scheduleEnvironmentPersist(this: EnvironmentHost, delay = this.autosaveDelayMs) {
    if (!this.guardWorkspaceWritable('Environment changes')) return;
    if (!this.autosave) {
      if (this.environmentPersistTimer) {
        clearTimeout(this.environmentPersistTimer);
        this.environmentPersistTimer = null;
      }
      if (this.environmentSavedTimer) {
        clearTimeout(this.environmentSavedTimer);
        this.environmentSavedTimer = null;
      }
      this.environmentSaveState = this.environmentBaselines.size ? 'dirty' : 'idle';
      return;
    }
    this.environmentSaveState = 'saving';
    if (this.environmentPersistTimer) clearTimeout(this.environmentPersistTimer);
    if (this.environmentSavedTimer) clearTimeout(this.environmentSavedTimer);
    this.environmentPersistTimer = setTimeout(async () => {
      this.environmentPersistTimer = null;
      const ok = await this.persistRequestStore();
      this.environmentSaveState = ok ? 'saved' : 'dirty';
      if (ok) this.environmentSavedTimer = setTimeout(() => (this.environmentSaveState = 'idle'), 1800);
    }, delay);
  },
  async saveEnvironment(this: EnvironmentHost) {
    if (!this.guardWorkspaceWritable('Saving environment')) return false;
    if (this.environmentPersistTimer) {
      clearTimeout(this.environmentPersistTimer);
      this.environmentPersistTimer = null;
    }
    if (this.environmentSavedTimer) {
      clearTimeout(this.environmentSavedTimer);
      this.environmentSavedTimer = null;
    }
    this.environmentSaveState = 'saving';
    const baselines = this.environmentBaselines;
    this.environmentBaselines = new Map();
    const ok = await this.persistRequestStore();
    if (!ok && !this.environmentBaselines.size) this.environmentBaselines = baselines;
    this.environmentSaveState = ok ? 'saved' : 'dirty';
    if (ok) this.environmentSavedTimer = setTimeout(() => (this.environmentSaveState = 'idle'), 1800);
    return ok;
  },
  async discardEnvironmentChanges(this: EnvironmentHost) {
    if (!this.environmentBaselines.size) return;
    this.environments = environmentsForStore(this.environments, this.environmentBaselines);
    this.environmentBaselines = new Map();
    if (this.environmentSavedTimer) {
      clearTimeout(this.environmentSavedTimer);
      this.environmentSavedTimer = null;
    }
    this.environmentSaveState = 'idle';
    await this.syncBackendEnvironment();
  },
  updateEnvironmentRow(this: EnvironmentHost, environmentId: string, index: number, patch: Partial<KVRow>) {
    if (!this.guardWorkspaceWritable('Environment changes')) return;
    this.editEnvironments(this.environments.map(environment => {
      if (environment.id !== environmentId) return environment;
      const next = environment.values.map((row, rowIndex) => rowIndex === index ? { ...row, ...patch } : row);
      return { ...environment, values: this.environmentRowsWithTrailing(next) };
    }));
  },
  replaceEnvironmentRows(this: EnvironmentHost, environmentId: string, rows: KVRow[]) {
    if (!this.guardWorkspaceWritable('Environment changes')) return;
    this.editEnvironments(this.environments.map(environment => environment.id === environmentId
      ? { ...environment, values: this.environmentRowsWithTrailing(rows) }
      : environment));
  },
  setEnvironmentView(this: EnvironmentHost, view: EnvironmentView) {
    this.environmentView = view;
    try {
      localStorage.setItem(ENVIRONMENT_VIEW_KEY, view);
    } catch {}
  },
  updateWorkspaceEnvironments(this: EnvironmentHost, change: (environment: Environment) => KVRow[], onlyId = '') {
    if (!this.guardWorkspaceWritable('Environment changes')) return;
    this.editEnvironments(this.environments.map(environment => {
      if (environment.workspaceId !== this.activeWorkspaceId) return environment;
      if (onlyId && environment.id !== onlyId) return environment;
      const values = change(environment);
      return values === environment.values ? environment : { ...environment, values };
    }));
  },
  setEnvironmentMatrixValue(this: EnvironmentHost, environmentId: string, key: string, value: string) {
    const secret = secretFor(this.activeWorkspaceEnvironments, key);
    this.updateWorkspaceEnvironments(environment => setMatrixValue(environment, key, value, secret), environmentId);
  },
  unsetEnvironmentMatrixValue(this: EnvironmentHost, environmentId: string, key: string) {
    this.updateWorkspaceEnvironments(environment => unsetMatrixValue(environment, key), environmentId);
  },
  setEnvironmentVariableSecret(this: EnvironmentHost, key: string, secret: boolean) {
    this.updateWorkspaceEnvironments(environment => setMatrixSecret(environment, key, secret));
  },
  renameEnvironmentVariable(this: EnvironmentHost, from: string, to: string): string {
    const next = to.trim();
    if (next === from) return '';
    const problem = matrixKeyProblem(buildEnvironmentMatrix(this.activeWorkspaceEnvironments).map(row => row.key), next, from);
    if (problem) return problem;
    this.updateWorkspaceEnvironments(environment => renameMatrixKey(environment, from, next));
    return '';
  },
  async addEnvironmentVariable(this: EnvironmentHost) {
    if (!this.guardWorkspaceWritable('Environment changes')) return;
    const existing = buildEnvironmentMatrix(this.activeWorkspaceEnvironments).map(row => row.key);
    const inherits = this.activeWorkspaceEnvironments.some(environment => environment.parentId);
    let message = inherits
      ? 'Added empty to every environment that does not inherit; the others pick it up from their parent. Fill in the value each one should use.'
      : 'Added to every environment, empty. Fill in the value each one should use.';
    let draft = '';
    for (;;) {
      const name = await this.openPromptDialog('New variable', draft, message);
      if (name === null) return;
      const problem = matrixKeyProblem(existing, name);
      if (!problem) {
        const roots = new Set(this.activeWorkspaceEnvironments.filter(environment => !environment.parentId || !this.activeWorkspaceEnvironments.some(candidate => candidate.id === environment.parentId)).map(environment => environment.id));
        this.updateWorkspaceEnvironments(environment => roots.has(environment.id) ? addMatrixKey(environment, name.trim()) : environment.values);
        return;
      }
      message = problem;
      draft = name;
    }
  },
  async removeEnvironmentVariable(this: EnvironmentHost, key: string) {
    if (!this.guardWorkspaceWritable('Environment changes')) return;
    const ok = await this.openConfirmDialog('Delete variable', `Remove ${key} from every environment in this workspace?`, 'Delete', true);
    if (!ok) return;
    this.updateWorkspaceEnvironments(environment => removeMatrixKey(environment, key));
  },
  removeEnvironmentRow(this: EnvironmentHost, environmentId: string, index: number) {
    if (!this.guardWorkspaceWritable('Environment changes')) return;
    this.editEnvironments(this.environments.map(environment => {
      if (environment.id !== environmentId) return environment;
      const next = environment.values.length <= 1 ? [mkRow()] : environment.values.filter((_, rowIndex) => rowIndex !== index);
      return { ...environment, values: this.environmentRowsWithTrailing(next) };
    }));
  },
  async syncBackendEnvironment(this: EnvironmentHost) {
    await setEnvironment(this.activeEnvironmentValues());
  },
  async mergeActiveEnvironmentValues(this: EnvironmentHost, values: Record<string, string>) {
    if (!this.guardWorkspaceWritable('Environment sync')) return false;
    const environment = this.environments.find(candidate => candidate.id === this.activeEnvironmentId && candidate.workspaceId === this.activeWorkspaceId);
    if (!environment) return false;
    const nextValues = mergeEnvironmentRowsWithValues(environment.values, values, inheritedEnvironmentRows(this.environments, environment.id));
    if (JSON.stringify(environment.values) === JSON.stringify(nextValues)) return false;
    const before = enabledValues(environment.values);
    const updates = changedValues(before, values);
    const removed = Object.keys(before).filter(key => !(key in values));
    this.environments = this.environments.map(candidate => candidate.id === environment.id ? { ...candidate, values: nextValues } : candidate);
    this.applyScriptChangesToSavedEnvironment(environment.id, updates, removed);
    await this.persistRequestStore();
    return true;
  },
  async applyEnvironmentChangesFromResponse(this: EnvironmentHost, resp: EnvironmentChanges, environmentId: string) {
    const updates = resp.environmentUpdates ?? {};
    const removed = new Set(resp.environmentRemoved ?? []);
    const environment = this.environments.find(candidate => candidate.id === environmentId);
    if (environment && (Object.keys(updates).length || removed.size) && this.guardWorkspaceWritable('Environment sync')) {
      const values: Record<string, string> = {};
      for (const row of environment.values) {
        const key = row.key.trim();
        if (key && row.enabled && !removed.has(key)) values[key] = row.value;
      }
      Object.assign(values, updates);
      const nextValues = mergeEnvironmentRowsWithValues(environment.values, values, inheritedEnvironmentRows(this.environments, environment.id));
      this.environments = this.environments.map(candidate => candidate.id === environment.id ? { ...candidate, values: nextValues } : candidate);
      this.applyScriptChangesToSavedEnvironment(environment.id, updates, [...removed]);
      await this.persistRequestStore();
    }
    await this.syncBackendEnvironment();
  },
  applyScriptChangesToSavedEnvironment(this: EnvironmentHost, environmentId: string, updates: Record<string, string>, removed: string[]) {
    const saved = this.environmentBaselines.get(environmentId);
    if (!saved || (!Object.keys(updates).length && !removed.length)) return;
    const values = enabledValues(saved.values);
    for (const key of removed) delete values[key];
    Object.assign(values, updates);
    const nextValues = mergeEnvironmentRowsWithValues(saved.values, values, inheritedEnvironmentRows(this.environments, environmentId));
    this.environmentBaselines = trackEnvironmentEdit([], this.environments, new Map(this.environmentBaselines).set(environmentId, { ...saved, values: nextValues }));
  },
  async syncActiveEnvironmentFromBackend(this: EnvironmentHost) {
    await this.mergeActiveEnvironmentValues(await getEnvironment());
  },
  async importEnvFromFile(this: EnvironmentHost, environmentId: string) {
    const result = await chooseEnvFileToImport();
    if (result.error) {
      await this.openAlertDialog('Cannot import this file', result.error);
      return;
    }
    if (!result.values.length) {
      if (result.path) await this.openAlertDialog('Nothing to import', 'The file has no KEY=value lines.');
      return;
    }
    this.editEnvironments(this.environments.map(environment => {
      if (environment.id !== environmentId) return environment;
      const existing = new Map(environment.values.filter(r => r.key).map(r => [r.key, r]));
      for (const { key, value } of result.values) {
        if (existing.has(key)) {
          existing.set(key, { ...existing.get(key)!, value });
        } else {
          existing.set(key, { ...mkRow(), key, value });
        }
      }
      const merged = Array.from(existing.values());
      return { ...environment, values: this.environmentRowsWithTrailing(merged) };
    }));
  },
};
