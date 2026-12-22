import type { Method } from './models';

export type DialogOption = {
  value: string;
  label: string;
  disabled?: boolean;
  icon?: 'http' | 'graphql' | 'ws' | 'sio' | 'grpc' | 'mcp';
  format?: TransferFormat;
  description?: string;
};

type DialogResult = string | boolean | null;

export type DialogToggle = { label: string; hint?: string; checked: boolean; warn?: boolean };

export type TransferDirection = 'import' | 'export';
export type TransferFormat = 'bruno' | 'opencollection' | 'postman' | 'insomnia' | 'openapi' | 'swagger' | 'asyncapi' | 'har' | 'httpfile' | 'wsdl';
export type DialogHeading = string | { title: string; direction: TransferDirection; format?: TransferFormat };

type AppDialogBase = {
  title: string;
  direction?: TransferDirection;
  format?: TransferFormat;
  message: string;
  confirmLabel: string;
  cancelLabel: string;
  danger: boolean;
  placeholder?: string;
  maxLength?: number;
  resolve: (value?: DialogResult) => void;
};

export type DialogField = { label: string; value: string; placeholder?: string; options?: { value: string; label: string }[]; validate?: (value: string) => string | null };

export type DialogMethodChoices = { methods: Method[]; value: Method };

export type AppDialogState =
  | (AppDialogBase & { mode: 'prompt'; options?: never; toggles?: DialogToggle[]; selectAll?: boolean; methodChoices?: DialogMethodChoices })
  | (AppDialogBase & { mode: 'fields'; options?: never; fields: DialogField[] })
  | (AppDialogBase & { mode: 'confirm'; options?: never; toggles?: DialogToggle[] })
  | (AppDialogBase & { mode: 'select'; options: DialogOption[] })
  | (AppDialogBase & { mode: 'alert'; options?: never })
  | (AppDialogBase & { mode: 'unsaved'; altLabel: string; options?: never });
