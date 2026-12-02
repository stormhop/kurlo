import { getContext, setContext } from 'svelte';
import { vm, type AppState } from './app.svelte';

const EDITOR_VM = Symbol('editor-vm');

export function editorVm(): AppState {
  return getContext<AppState | undefined>(EDITOR_VM) ?? vm;
}

export function provideEditorVm(state: AppState) {
  setContext(EDITOR_VM, state);
}
