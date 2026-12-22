import type { KVRow, SavedRequest } from './types/models';

export type PromptVariable = { keys: string[]; label: string; fallback: string };

const TOKEN = /\{\{([^{}]*)\}\}/g;

export function parsePromptVariable(raw: string): { key: string; label: string; fallback: string } | null {
  const key = raw.trim();
  if (!key.startsWith('?')) return null;
  const at = key.indexOf('=');
  const label = key.slice(1, at < 0 ? undefined : at).trim();
  return label ? { key, label, fallback: at < 0 ? '' : key.slice(at + 1).trim() } : null;
}

export function collectPromptVariables(texts: string[], values: Record<string, string>, into: PromptVariable[] = []): PromptVariable[] {
  const seen = new Set<string>();
  const visit = (text: string) => {
    if (!text.includes('{{')) return;
    for (const match of text.matchAll(TOKEN)) {
      const raw = match[1].trim();
      if (!raw || seen.has(raw)) continue;
      seen.add(raw);
      const prompt = parsePromptVariable(raw);
      if (!prompt) {
        if (Object.prototype.hasOwnProperty.call(values, raw)) visit(values[raw]);
        continue;
      }
      const known = into.find(item => item.label === prompt.label);
      if (!known) into.push({ keys: [prompt.key], label: prompt.label, fallback: prompt.fallback });
      else {
        if (!known.keys.includes(prompt.key)) known.keys.push(prompt.key);
        known.fallback ||= prompt.fallback;
      }
    }
  };
  texts.forEach(visit);
  return into;
}

function strings(value: unknown): string[] {
  if (typeof value === 'string') return [value];
  if (Array.isArray(value)) return value.flatMap(strings);
  if (value && typeof value === 'object') return Object.values(value).flatMap(strings);
  return [];
}

export function requestPromptTexts(req: SavedRequest): string[] {
  const rows = (list?: KVRow[]) => (list ?? []).filter(row => row.enabled).flatMap(row => [row.key, row.value]);
  const form = req.bodyType === 'form' || req.bodyType === 'urlencoded';
  const unusedBody = (req.requestType === undefined || req.requestType === 'http') && (form || req.bodyType === 'none' || req.bodyType === 'binary');
  return [
    req.url,
    ...rows(req.params), ...rows(req.pathParams), ...rows(req.headers),
    ...(req.auth.type === 'none' || req.auth.type === 'inherit' ? [] : strings(req.auth)),
    ...(form ? rows(req.formRows) : []),
    ...(unusedBody ? [] : [req.bodyContent]),
    ...(req.bodyType === 'binary' ? [req.bodyFilePath] : []),
    ...(req.requestType === 'grpc' ? [req.grpcMethod ?? '', ...rows(req.grpcMetadata)] : []),
    ...(req.requestType === 'socketio' ? strings(req.sioArgs?.map(arg => arg.content)) : []),
    ...(req.requestType === 'kafka' ? strings(req.kafka) : []),
    ...(req.requestType === 'nats' ? strings(req.nats) : []),
    ...(req.requestType === 'amqp' ? strings(req.amqp) : []),
    ...(req.requestType === 'mqtt' ? strings(req.mqtt) : []),
    ...(req.requestType === 'mcp' ? [req.mcpName ?? '', req.mcpArguments ?? '', req.mcpCommand ?? '', ...rows(req.mcpEnv)] : []),
    ...(req.requestType === 'ai' ? [req.aiModel ?? '', req.aiSystem ?? '', req.aiPrompt ?? ''] : []),
    req.settings.hostOverrides ?? '',
  ];
}
