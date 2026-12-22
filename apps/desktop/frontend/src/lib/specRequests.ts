import type { KVRow, SavedRequest } from './types/models';
import { DEFAULT_REQUEST_SETTINGS, mkRow } from './constants';
import { asyncApiImport, savedRequest } from './asyncapi';
import { buildApiReference, operationDetail, requestOperationKeys, type ApiReferenceModel } from './apiReference';
import { specReference } from './apiSpecs';
import { asArray, asText, emptyAuthState, isRecord } from './utils';
import type { AuthState } from './types/models';

export type SpecRequests = { requests: SavedRequest[]; variables: KVRow[] };

export const GRPC_TARGET_VARIABLE = 'grpcTarget';

function protoRequests(spec: Record<string, unknown>, specId: string, collectionId: string, collection: string): SpecRequests {
  const model = buildApiReference(spec);
  const services = asArray(spec.services).filter(isRecord);
  const requests = services.flatMap(service => asArray(service.methods).filter(isRecord).map(method => {
    const key = asText(method.fullName);
    const detail = operationDetail(model, key);
    return {
      ...savedRequest({
        name: asText(method.name),
        collectionId,
        collection,
        folderPath: services.length > 1 ? [asText(service.name)] : [],
        requestType: 'grpc',
        method: 'POST',
        url: `{{${GRPC_TARGET_VARIABLE}}}`,
        requestTab: 'body',
        headers: [],
        auth: emptyAuthState() as AuthState,
        bodyContent: detail?.sections[0]?.contents[0]?.example || '{}',
        requestNotes: asText(method.description),
        grpcMethod: key,
        grpcProtoFilePath: specReference(specId),
        grpcUseReflection: false,
      }),
      settings: { ...DEFAULT_REQUEST_SETTINGS, grpcUseReflection: false },
      settingsOverrides: { grpcUseReflection: true },
    } as SavedRequest;
  }));
  return { requests, variables: [{ ...mkRow(), key: GRPC_TARGET_VARIABLE, value: 'localhost:50051', enabled: true, description: 'gRPC server' }] };
}

export function requestsFromSpec(spec: unknown, specId: string, collectionId: string, collection: string): SpecRequests {
  if (isRecord(spec) && spec.protobuf) return protoRequests(spec, specId, collectionId, collection);
  return asyncApiImport(spec, collectionId, collection, specReference(specId));
}

export type SpecChange = { key: string; title: string; label: string; kind: 'added' | 'changed' | 'removed'; details: string[]; requests: SavedRequest[] };

type Field = { type: string; constraints: string };

function fieldsOf(model: ApiReferenceModel, key: string): Map<string, Field> {
  const fields = new Map<string, Field>();
  for (const section of operationDetail(model, key)?.sections ?? []) {
    for (const content of section.contents) {
      if (content.example && !content.rows.length && content.mediaType !== 'message') fields.set(`${section.title} schema`, { type: content.example, constraints: '' });
      const path: string[] = [];
      for (const row of content.rows) {
        path.length = row.depth;
        path.push(row.name);
        fields.set(`${section.title}: ${path.join('.')}`, { type: row.type, constraints: [...row.constraints, ...(row.required ? ['required'] : []), ...row.enumValues].join(' · ') });
      }
    }
    for (const header of section.headers) fields.set(`${section.title} header: ${header.name}`, { type: header.type, constraints: '' });
  }
  return fields;
}

function describeChange(name: string, before: Field | undefined, after: Field | undefined): string {
  if (name.endsWith(' schema')) return `${name} changed`;
  if (!before) return `${name} added${after?.constraints.split(' · ').includes('required') ? ' (required)' : ''}`;
  if (!after) return `${name} removed`;
  if (before.type !== after.type) return `${name}: ${before.type} → ${after.type}`;
  return `${name}: ${before.constraints || 'no limits'} → ${after.constraints || 'no limits'}`;
}

export function compareSpecs(before: unknown, after: unknown, requests: SavedRequest[]): SpecChange[] {
  const old = buildApiReference(before);
  const next = buildApiReference(after);
  const users = new Map<string, SavedRequest[]>();
  for (const request of requests) for (const key of requestOperationKeys(old, request)) users.set(key, [...(users.get(key) ?? []), request]);
  const known = new Map(old.operations.map(operation => [operation.key, operation]));
  const changes: SpecChange[] = [];
  for (const operation of next.operations) {
    const previous = known.get(operation.key);
    known.delete(operation.key);
    const base = { key: operation.key, title: operation.summary || operation.path, label: operation.method, requests: users.get(operation.key) ?? [] };
    if (!previous) {
      changes.push({ ...base, kind: 'added', details: [] });
      continue;
    }
    const left = fieldsOf(old, operation.key);
    const right = fieldsOf(next, operation.key);
    const details = [...new Set([...left.keys(), ...right.keys()])]
      .filter(name => left.get(name)?.type !== right.get(name)?.type || left.get(name)?.constraints !== right.get(name)?.constraints)
      .map(name => describeChange(name, left.get(name), right.get(name)));
    if (previous.path !== operation.path) details.unshift(`${previous.path} → ${operation.path}`);
    if (previous.method !== operation.method) details.unshift(`${previous.method} → ${operation.method}`);
    if (!previous.deprecated && operation.deprecated) details.unshift('deprecated');
    if (details.length) changes.push({ ...base, kind: 'changed', details });
  }
  for (const operation of known.values()) changes.push({ key: operation.key, title: operation.summary || operation.path, label: operation.method, kind: 'removed', details: [], requests: users.get(operation.key) ?? [] });
  const order = { removed: 0, changed: 1, added: 2 };
  return changes.sort((a, b) => order[a.kind] - order[b.kind]);
}
