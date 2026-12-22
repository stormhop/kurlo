type Discovery = { error: string };
type ErrorTarget = { requestError: string; loading: boolean };

export function clearDiscoveryError(target: ErrorTarget, discovery: Discovery) {
  if (discovery.error && target.requestError === discovery.error) target.requestError = '';
}

export function showDiscoveryError(target: ErrorTarget, discovery: Discovery, error: unknown) {
  discovery.error = String(error).replace(/^Error: /, '');
  if (!target.loading) target.requestError = discovery.error;
}
