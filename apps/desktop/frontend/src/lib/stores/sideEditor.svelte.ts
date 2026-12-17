import type { SavedRequest } from '../types/models';
import type { AppState } from './app.svelte';

type Fields = Record<PropertyKey, unknown>;

const NEUTRAL_FIELDS: Fields = {
  requestTab: 'params',
  responseSearchOpen: false,
  responseSearch: '',
  responseSearchTotal: 0,
  responseSearchCounting: false,
  responseFilterOpen: false,
  responseFilter: '',
  responseFilterQuery: '',
  copiedBody: false,
  savedResponse: false,
  beautifiedBody: false,
  sioMessageTypeMenuOpen: false,
  openFormTypeMenuId: null,
  oauth2Loading: false,
  oauth2DevicePrompt: null,
  oauth2RequestId: '',
  grpcServiceDefinition: { source: '', services: [], methods: [] },
  grpcServiceStatus: '',
  grpcServiceError: '',
  mcpCatalog: null,
  mcpCatalogLoading: false,
  mcpCatalogError: '',
  aiModelsLoading: false,
  aiModelsError: null,
  ensureRequestExamples: async () => {},
};

export function createSideEditor(host: AppState, request: () => SavedRequest): AppState {
  const prototype = Object.getPrototypeOf(host) as object;
  const descriptors = Object.getOwnPropertyDescriptors(prototype) as Record<PropertyKey, PropertyDescriptor>;

  function view(read: () => Fields, write?: Fields): AppState {
    const methods: Fields = Object.create(null);
    const proxy: AppState = new Proxy(host, {
      get(target, key) {
        const fields = read();
        if (Object.hasOwn(fields, key)) return fields[key];
        const descriptor = Object.hasOwn(descriptors, key) ? descriptors[key] : undefined;
        if (typeof descriptor?.value === 'function' && key !== 'constructor') {
          return methods[key] ??= descriptor.value.bind(proxy);
        }
        if (descriptor?.get && !descriptor.set) return descriptor.get.call(proxy);
        return Reflect.get(target, key, target);
      },
      set(_target, key, value) {
        if (write) write[key] = value;
        return true;
      },
    });
    return proxy;
  }

  const filled = $derived.by(() => {
    const current = request();
    const files = host.requestFiles;
    const fields: Fields = {
      ...NEUTRAL_FIELDS,
      requestFiles: {
        root: files.root,
        entries: files.entries,
        get active() { return files.entries.get(current.id); },
        select: async () => {},
      },
    };
    view(() => fields, fields).fillRequestEditor(current);
    return { ...fields };
  });

  return view(() => filled);
}
