import type { VariableSource } from './variables';

export type VariableEditor = {
  save: (key: string, value: string, source?: VariableSource) => Promise<boolean | void> | boolean | void;
  remove: (key: string, source: VariableSource) => Promise<boolean | void> | boolean | void;
  addTarget: () => VariableSource;
  open?: (source: VariableSource) => Promise<void> | void;
};

let current: VariableEditor | null = null;

export function registerVariableEditor(editor: VariableEditor) {
  current = editor;
  return () => {
    if (current === editor) current = null;
  };
}

export function variableEditor(): VariableEditor | null {
  return current;
}
