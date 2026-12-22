import type { DialogField } from './types/dialog';
import { variableTemplate, type VariableSource, type VariableSuggestion } from './variables';
import { focusTextTarget, replaceTextRange, textTargetRange, type TextTarget, type TextTargetState } from './textEditing';

const VARIABLE_NAME = /^[\p{L}\p{N}_.-]+$/u;
const SCOPE_RANK = { request: 0, environment: 1, collection: 2, global: 3 };

type VariableHost = {
  autosave: boolean;
  collectionImportToast: string;
  activeEnvironment: { id: string; name: string } | null | undefined;
  collections: { id: string; name: string }[];
  variableSuggestions: VariableSuggestion[];
  activeCollectionId: () => string;
  setVariableValue: (key: string, value: string, source?: VariableSource) => Promise<boolean>;
  openFieldsDialog: (title: string, message: string, fields: DialogField[], confirmLabel: string) => Promise<string[] | null>;
  openConfirmDialog: (title: string, message: string, confirmLabel?: string) => Promise<boolean>;
  openAlertDialog: (heading: string, message: string) => Promise<void>;
};

export function canSetAsVariable(target: TextTarget, state: TextTargetState): boolean {
  if (!state.selection.trim() || state.readOnly || state.secret || /\{\{|\}\}/.test(state.selection)) return false;
  const element = target.kind === 'code' ? target.view.dom : target.el;
  return Boolean(element.closest('.variable-input-wrap, [data-variables]'));
}

export function variableTargets(host: Pick<VariableHost, 'activeEnvironment' | 'collections' | 'activeCollectionId'>): VariableSource[] {
  const collection = host.collections.find(candidate => candidate.id === host.activeCollectionId());
  return [
    ...(host.activeEnvironment ? [{ kind: 'environment' as const, id: host.activeEnvironment.id, name: host.activeEnvironment.name }] : []),
    ...(collection ? [{ kind: 'collection' as const, id: collection.id, name: collection.name }] : []),
    { kind: 'global' as const, id: '', name: 'Globals' },
  ];
}

export function selectedVariableValue(target: TextTarget, selection: string, start: number): string {
  if (target.kind !== 'field' || !target.el.classList.contains('url-input') || !target.el.value.slice(0, start).includes('?')) return selection;
  try {
    return decodeURIComponent(selection);
  } catch {
    return selection;
  }
}

export async function setSelectionAsVariable(host: VariableHost, target: TextTarget, state: TextTargetState) {
  const range = textTargetRange(target);
  if (!range || !canSetAsVariable(target, state)) return false;
  const value = selectedVariableValue(target, state.selection, range.from);
  const targets = variableTargets(host);
  const preview = value.length > 80 ? `${value.slice(0, 80)}…` : value;
  const answers = await host.openFieldsDialog('Set as variable', `Puts “${preview}” in a variable and uses the variable here.`, [
    { label: 'Name', value: '', placeholder: 'e.g. userId', validate: name => !name.trim() ? '' : VARIABLE_NAME.test(name.trim()) ? null : 'Use letters, numbers, dots, dashes and underscores.' },
    { label: 'Save to', value: '0', options: targets.map((source, index) => ({ value: String(index), label: source.kind === 'global' ? 'Globals' : `${source.kind === 'environment' ? 'Environment' : 'Collection'} · ${source.name}` })) },
  ], 'Set variable');
  if (!answers) {
    focusTextTarget(target);
    return false;
  }
  const name = answers[0].trim();
  const source = targets[Number(answers[1])];
  const existing = host.variableSuggestions.find(candidate => candidate.key === name);
  const sameScope = existing?.source?.kind === source.kind;
  if (existing?.source && !sameScope && SCOPE_RANK[existing.source.kind] < SCOPE_RANK[source.kind]) {
    await host.openAlertDialog('Name already in use', `{{${name}}} already comes from ${existing.source.name}, which wins over ${source.name}. Choose another name.`);
    return false;
  }
  if (existing && sameScope && (existing.linked || existing.source?.readonly)) {
    await host.openAlertDialog('Name already in use', `{{${name}}} is read from a secret manager. Choose another name.`);
    return false;
  }
  const unchanged = existing && sameScope && existing.value === value;
  if (existing && sameScope && !unchanged && !await host.openConfirmDialog('Replace the variable', `{{${name}}} already has another value in ${source.name}. Other requests that use it get the new value too.`, 'Replace')) return false;
  if (!unchanged && !await host.setVariableValue(name, value, source)) {
    await host.openAlertDialog('Variable not saved', `Kurlo could not save {{${name}}} to ${source.name}. The text was not changed.`);
    return false;
  }
  const replaced = replaceTextRange(target, range, state.selection, variableTemplate(name));
  if (!unchanged && !host.autosave && source.kind !== 'collection') {
    const toast = `{{${name}}} is ready to use. Save ${source.name} to keep it.`;
    host.collectionImportToast = toast;
    setTimeout(() => { if (host.collectionImportToast === toast) host.collectionImportToast = ''; }, 4000);
  }
  return replaced;
}
