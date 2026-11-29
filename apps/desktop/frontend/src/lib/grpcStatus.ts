const CANONICAL_GRPC_CODES: Record<string, string> = {
  ok: 'OK',
  canceled: 'CANCELLED',
  cancelled: 'CANCELLED',
  unknown: 'UNKNOWN',
  invalidargument: 'INVALID_ARGUMENT',
  deadlineexceeded: 'DEADLINE_EXCEEDED',
  notfound: 'NOT_FOUND',
  alreadyexists: 'ALREADY_EXISTS',
  permissiondenied: 'PERMISSION_DENIED',
  resourceexhausted: 'RESOURCE_EXHAUSTED',
  failedprecondition: 'FAILED_PRECONDITION',
  aborted: 'ABORTED',
  outofrange: 'OUT_OF_RANGE',
  unimplemented: 'UNIMPLEMENTED',
  internal: 'INTERNAL',
  unavailable: 'UNAVAILABLE',
  dataloss: 'DATA_LOSS',
  unauthenticated: 'UNAUTHENTICATED',
  streaming: 'STREAMING',
};

export function canonicalGrpcCode(code = ''): string {
  const key = code.replace(/[\s_-]/g, '').toLowerCase();
  return CANONICAL_GRPC_CODES[key] ?? code;
}
