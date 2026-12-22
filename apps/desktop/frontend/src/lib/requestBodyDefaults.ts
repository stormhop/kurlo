import {
  DEFAULT_GRAPHQL_QUERY,
  DEFAULT_GRAPHQL_VARIABLES,
  serializeGraphQLPayload,
} from './graphql';
import type { BodyType, KVRow, RawBodyType, RequestType, SIOArg } from './types/models';

export const DEFAULT_GRPC_MESSAGE = '{}';

type BodyDefaults = {
  bodyType: BodyType;
  rawBodyType: RawBodyType;
  bodyContent: string;
};

const GRAPHQL_BODY_DEFAULT: BodyDefaults = {
  bodyType: 'graphql',
  rawBodyType: 'json',
  bodyContent: serializeGraphQLPayload({
    query: DEFAULT_GRAPHQL_QUERY,
    variables: DEFAULT_GRAPHQL_VARIABLES,
    operationName: '',
  }),
};

export const REQUEST_BODY_DEFAULTS: Record<RequestType, BodyDefaults> = {
  http: { bodyType: 'none', rawBodyType: 'json', bodyContent: '' },
  graphql: GRAPHQL_BODY_DEFAULT,
  ws: { bodyType: 'text', rawBodyType: 'text', bodyContent: '' },
  socketio: { bodyType: 'text', rawBodyType: 'text', bodyContent: '' },
  kafka: { bodyType: 'text', rawBodyType: 'text', bodyContent: '' },
  mqtt: { bodyType: 'text', rawBodyType: 'text', bodyContent: '' },
  nats: { bodyType: 'text', rawBodyType: 'text', bodyContent: '' },
  amqp: { bodyType: 'text', rawBodyType: 'text', bodyContent: '' },
  grpc: { bodyType: 'json', rawBodyType: 'json', bodyContent: '' },
  mcp: { bodyType: 'none', rawBodyType: 'json', bodyContent: '' },
  ai: { bodyType: 'none', rawBodyType: 'json', bodyContent: '' },
};

export function requestBodyDefaultsFor(type: RequestType): BodyDefaults & {
  bodyFilePath: string;
  bodyFileName: string;
  formRows: KVRow[];
} {
  return {
    ...REQUEST_BODY_DEFAULTS[type],
    bodyFilePath: '',
    bodyFileName: '',
    formRows: [],
  };
}

const NEW_MESSAGE_TYPES: RequestType[] = ['ws', 'socketio', 'mqtt', 'kafka', 'nats', 'amqp'];

export function newRequestBodyDefaultsFor(type: RequestType): ReturnType<typeof requestBodyDefaultsFor> {
  const defaults = requestBodyDefaultsFor(type);
  return NEW_MESSAGE_TYPES.includes(type) ? { ...defaults, bodyType: 'json', rawBodyType: 'json' } : defaults;
}

export function defaultBodyContentFor(type: RequestType): string {
  return REQUEST_BODY_DEFAULTS[type].bodyContent;
}

export function defaultSocketIOArg(id = '1'): SIOArg {
  return { id, content: '', bodyType: 'json', encoding: 'base64' };
}

export function defaultSocketIOArgs(): SIOArg[] {
  return [defaultSocketIOArg()];
}
