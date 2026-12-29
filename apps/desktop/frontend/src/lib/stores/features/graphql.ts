import { openFileDialog, readTextFile, sendHttpRequest } from '../../backend';
import type { RunnableHttpOptions } from './requestSerialization';
import { emptyAuthConfig, emptyHttpRequest } from '../../wire';
import type { HttpRequest } from '../../backend';
import {
  DEFAULT_GRAPHQL_QUERY,
  DEFAULT_GRAPHQL_VARIABLES,
  GRAPHQL_INTROSPECTION_QUERY,
  buildGraphQLRequestBody,
  graphQLOperationType,
  parseGraphQLConnectionPayload,
  formatGraphQLQuery,
  graphQLRedirectedAddress,
  graphQLSchemaStatusError,
  graphQLSchemaValidationError,
  normalizeGraphQLSchemaText,
  parseGraphQLPayload,
  parseGraphQLVariables,
  serializeGraphQLPayload,
  type GraphQLPayload,
} from '../../graphql';
import type { ResolvedProxy } from '../../proxy';
import type { RequestTab, RequestType, SavedRequest } from '../../types/models';
import { newRequestId, prettyJson } from '../../utils';

type GraphQLHost = {
  activeRequestId: string;
  graphqlOperationName: string;
  graphqlConnectionPayload: string;
  graphqlQuery: string;
  graphqlSchema: string;
  graphqlSchemaError: string;
  graphqlSchemaLoading: boolean;
  graphqlSchemaOperationToken: number;
  graphqlSchemaStatus: string;
  graphqlVariables: string;
  requestTab: RequestTab;
  requestType: RequestType;
  url: string;
  activeSecretEnvironmentKeys: () => string[];
  activeSecretEnvironmentValues: () => string[];
  currentGraphQLPayload: () => GraphQLPayload;
  environmentValuesForRequest: (req: Pick<SavedRequest, 'collectionId'>, envValues?: Record<string, string>) => Record<string, string>;
  fetchGraphQLSchema: () => Promise<void>;
  graphQLSchemaAddress: (address: string) => string;
  fetchGraphQLSchemaUrl: (schemaUrl: string) => Promise<{ body: string; status: string; statusCode: number }>;
  graphQLBodyForSend: (payload?: GraphQLPayload) => string;
  graphQLPayloadError: (payload?: GraphQLPayload) => string;
  importGraphQLSchemaText: (source: string, label?: string) => void;
  normalizeRequestUrlForSend: (rawUrl: string) => string;
  requestWithCollectionDefaults: (req: SavedRequest) => SavedRequest;
  resolveProxyFields: (overrideUrl: string) => ResolvedProxy;
  resolveTemplate: (value: string, values?: Record<string, string>) => string;
  savedRequestToRunnableHttpRequest: (req: SavedRequest, envValues?: Record<string, string>, secretValues?: string[], secretKeys?: string[], requestId?: string, options?: RunnableHttpOptions) => HttpRequest;
  scheduleActiveRequestPersist: () => void;
  snapshotActiveRequest: (options?: { forPersistence?: boolean }) => SavedRequest;
  syncBackendEnvironment: () => Promise<void>;
};

export const graphqlFeature = {
  currentGraphQLPayload(this: GraphQLHost): GraphQLPayload {
    return {
      query: this.graphqlQuery,
      variables: this.graphqlVariables,
      operationName: this.graphqlOperationName,
      connectionPayload: this.graphqlConnectionPayload,
    };
  },

  graphQLBodyContentForStore(this: GraphQLHost): string {
    return serializeGraphQLPayload(this.currentGraphQLPayload());
  },

  graphQLBodyForSend(this: GraphQLHost, payload = this.currentGraphQLPayload()) {
    return buildGraphQLRequestBody(payload);
  },

  graphQLPayloadFromRequest(this: GraphQLHost, req: Pick<SavedRequest, 'bodyContent'>) {
    return parseGraphQLPayload(req.bodyContent);
  },

  graphqlIsSubscription(this: GraphQLHost): boolean {
    return this.requestType === 'graphql' && graphQLOperationType(this.currentGraphQLPayload()) === 'subscription';
  },

  graphQLPayloadError(this: GraphQLHost, payload = this.currentGraphQLPayload()) {
    try {
      this.graphQLBodyForSend(payload);
      return '';
    } catch (error) {
      return error instanceof Error ? error.message : String(error);
    }
  },

  beautifyGraphQLQuery(this: GraphQLHost) {
    this.graphqlQuery = formatGraphQLQuery(this.graphqlQuery.trim() ? this.graphqlQuery : DEFAULT_GRAPHQL_QUERY);
    this.scheduleActiveRequestPersist();
  },

  graphQLSubscriptionError(this: GraphQLHost, payload = this.currentGraphQLPayload()) {
    const error = this.graphQLPayloadError(payload);
    if (error) return error;
    try {
      parseGraphQLConnectionPayload(this.resolveTemplate(payload.connectionPayload ?? '', this.environmentValuesForRequest(this.snapshotActiveRequest())));
      return '';
    } catch (e) {
      return e instanceof Error ? e.message : String(e);
    }
  },

  graphQLPayloadHasContent(this: GraphQLHost, source: string) {
    const payload = parseGraphQLPayload(source);
    let variablesHaveContent: boolean;
    try {
      variablesHaveContent = Object.keys(parseGraphQLVariables(payload.variables)).length > 0;
    } catch {
      const cleanVariables = payload.variables.trim();
      variablesHaveContent = Boolean(cleanVariables && cleanVariables !== '{}' && cleanVariables !== DEFAULT_GRAPHQL_VARIABLES.trim());
    }
    return Boolean(
      payload.query.trim() && payload.query.trim() !== DEFAULT_GRAPHQL_QUERY.trim()
      || variablesHaveContent
      || payload.operationName.trim()
      || (payload.connectionPayload ?? '').trim()
    );
  },

  graphQLSchemaAddress(this: GraphQLHost, address: string) {
    return this.normalizeRequestUrlForSend(this.resolveTemplate(address.trim(), this.environmentValuesForRequest(this.snapshotActiveRequest())));
  },

  async fetchGraphQLSchemaUrl(this: GraphQLHost, schemaUrl: string): Promise<{ body: string; status: string; statusCode: number }> {
    const target = schemaUrl.trim();
    if (!target) return { body: '', status: '', statusCode: 0 };
    const resolvedUrl = this.graphQLSchemaAddress(target);
    if (!window.go?.api?.App?.SendRequest) {
      const resp = await fetch(resolvedUrl, { headers: { Accept: 'application/json, application/graphql, text/plain, */*' } });
      const body = await resp.text();
      if (!resp.ok) throw new Error(`Failed to load schema: ${resp.status} ${resp.statusText}`.trim());
      return { body, status: `${resp.status} ${resp.statusText}`.trim(), statusCode: resp.status };
    }
    const requestId = `graphql-schema-url-${this.activeRequestId || newRequestId()}-${Date.now()}`;
    const effectiveSettings = this.requestWithCollectionDefaults(this.snapshotActiveRequest()).settings;
    const resp = await sendHttpRequest({
      ...emptyHttpRequest(),
      requestId,
      method: 'GET',
      url: resolvedUrl,
      params: [],
      headers: [{ key: 'Accept', value: 'application/json, application/graphql, text/plain, */*', enabled: true, isFile: false, fileName: '', contentType: '' }],
      auth: emptyAuthConfig(),
      bodyType: 'none',
      body: '',
      bodyFilePath: '',
      formData: [],
      followRedirects: effectiveSettings.followRedirects,
      timeoutMs: effectiveSettings.timeoutMs,
      httpVersion: effectiveSettings.httpVersion,
      enableSSLVerification: effectiveSettings.enableSSLVerification,
      followOriginalMethod: effectiveSettings.followOriginalMethod,
      followAuthorizationHeader: effectiveSettings.followAuthorizationHeader,
      removeRefererHeader: effectiveSettings.removeRefererHeader,
      encodeUrlAutomatically: effectiveSettings.encodeUrlAutomatically,
      disableCookieJar: effectiveSettings.disableCookieJar,
      maxRedirects: effectiveSettings.maxRedirects,
      hostOverrides: this.resolveTemplate(effectiveSettings.hostOverrides ?? '', this.environmentValuesForRequest(this.snapshotActiveRequest())),
      ...this.resolveProxyFields(effectiveSettings.proxyUrl ?? ''),
      browserEmulation: effectiveSettings.browserEmulation,
      browserOrigin: effectiveSettings.browserOrigin,
      browserWithCredentials: effectiveSettings.browserWithCredentials,
      browserEnforceCORS: effectiveSettings.browserEnforceCORS,
      browserEnforceCSP: effectiveSettings.browserEnforceCSP,
      browserCSP: effectiveSettings.browserCSP,
      wholeBody: true,
    });
    if (resp.error && !(resp.statusCode >= 400)) throw new Error(resp.error);
    const statusError = graphQLSchemaStatusError(resp);
    if (statusError) throw new Error(`Failed to load schema: ${statusError}`);
    return { body: resp.body, status: resp.status || 'Schema imported', statusCode: resp.statusCode };
  },

  importGraphQLSchemaText(this: GraphQLHost, source: string, label = 'Schema imported') {
    this.graphqlSchema = normalizeGraphQLSchemaText(source);
    const validationError = this.graphqlSchema ? graphQLSchemaValidationError(this.graphqlSchema) : '';
    this.graphqlSchemaError = validationError;
    this.graphqlSchemaStatus = this.graphqlSchema ? (validationError ? 'Schema imported with issues' : label) : 'Selected schema file is empty';
    this.scheduleActiveRequestPersist();
  },

  async importGraphQLSchemaFromUrl(this: GraphQLHost, schemaUrl: string) {
    if (!schemaUrl.trim() || this.graphqlSchemaLoading) return;
    const ownerId = this.activeRequestId;
    const operationToken = ++this.graphqlSchemaOperationToken;
    const stillOwned = () => this.activeRequestId === ownerId && this.graphqlSchemaOperationToken === operationToken;
    this.graphqlSchemaLoading = true;
    this.graphqlSchemaStatus = '';
    this.graphqlSchemaError = '';
    let introspect = false;
    try {
      try { await this.syncBackendEnvironment(); } catch {}
      if (!stillOwned()) return;
      const resp = await this.fetchGraphQLSchemaUrl(schemaUrl);
      if (!stillOwned()) return;
      const validationError = graphQLSchemaValidationError(resp.body);
      if (validationError) throw new Error(validationError);
      this.importGraphQLSchemaText(resp.body, resp.status || 'Schema imported from URL');
    } catch (error) {
      if (!stillOwned()) return;
      introspect = Boolean(this.url.trim()) && this.graphQLSchemaAddress(schemaUrl) === this.graphQLSchemaAddress(this.url);
      if (!introspect) this.graphqlSchemaError = error instanceof Error ? error.message : String(error);
    } finally {
      if (stillOwned()) this.graphqlSchemaLoading = false;
    }
    if (introspect) await this.fetchGraphQLSchema();
  },

  async importGraphQLSchemaFromFile(this: GraphQLHost) {
    if (this.graphqlSchemaLoading) return false;
    const ownerId = this.activeRequestId;
    const operationToken = ++this.graphqlSchemaOperationToken;
    const stillOwned = () => this.activeRequestId === ownerId && this.graphqlSchemaOperationToken === operationToken;
    const path = await openFileDialog('Import GraphQL schema');
    if (!stillOwned()) return true;
    if (!path) return true;
    this.graphqlSchemaLoading = true;
    this.graphqlSchemaStatus = '';
    this.graphqlSchemaError = '';
    try {
      const content = await readTextFile(path);
      if (!stillOwned()) return true;
      this.importGraphQLSchemaText(content, `Imported ${path.split('/').pop() ?? 'schema file'}`);
    } catch (error) {
      if (stillOwned()) this.graphqlSchemaError = error instanceof Error ? error.message : String(error);
    } finally {
      if (stillOwned()) this.graphqlSchemaLoading = false;
    }
    return true;
  },

  async fetchGraphQLSchema(this: GraphQLHost) {
    if (this.requestType !== 'graphql' || this.graphqlSchemaLoading) return;
    if (!this.url.trim()) {
      this.graphqlSchemaStatus = '';
      this.graphqlSchemaError = 'Invalid URL ""';
      return;
    }
    const ownerId = this.activeRequestId;
    const operationToken = ++this.graphqlSchemaOperationToken;
    const stillOwned = () => this.activeRequestId === ownerId && this.graphqlSchemaOperationToken === operationToken;
    const requestId = `graphql-schema-${this.activeRequestId || newRequestId()}-${Date.now()}`;
    const envValues = this.environmentValuesForRequest(this.snapshotActiveRequest());
    const secretValues = this.activeSecretEnvironmentValues();
    const secretKeys = this.activeSecretEnvironmentKeys();
    const snapshot = {
      ...this.snapshotActiveRequest(),
      requestType: 'graphql' as const,
      method: 'POST' as const,
      bodyType: 'graphql' as const,
      bodyContent: serializeGraphQLPayload({
        query: GRAPHQL_INTROSPECTION_QUERY,
        variables: DEFAULT_GRAPHQL_VARIABLES,
        operationName: 'IntrospectionQuery',
      }),
    };
    this.graphqlSchemaLoading = true;
    this.graphqlSchemaStatus = '';
    this.graphqlSchemaError = '';
    try {
      try { await this.syncBackendEnvironment(); } catch {}
      if (!stillOwned()) return;
      const resp = await sendHttpRequest({ ...this.savedRequestToRunnableHttpRequest(snapshot, envValues, secretValues, secretKeys, requestId, { deferTemplates: true }), wholeBody: true });
      if (!stillOwned()) return;
      if (resp.error && !(resp.statusCode >= 400)) {
        this.graphqlSchemaError = resp.error;
        return;
      }
      const problem = graphQLSchemaStatusError(resp) || graphQLSchemaValidationError(resp.body);
      if (problem) {
        const redirected = graphQLRedirectedAddress(resp.sentRequests);
        this.graphqlSchemaError = redirected
          ? `The server redirected the request to ${redirected}, where it arrived as GET without the query. Use the final address of the GraphQL API in the request URL.`
          : problem;
        return;
      }
      this.graphqlSchema = resp.body ? normalizeGraphQLSchemaText(prettyJson(resp.body)) : '';
      this.graphqlSchemaError = '';
      this.graphqlSchemaStatus = resp.statusCode ? `${resp.statusCode} ${resp.status.replace(String(resp.statusCode), '').trim()}`.trim() : 'Schema loaded';
      this.scheduleActiveRequestPersist();
    } catch (error) {
      if (stillOwned()) this.graphqlSchemaError = error instanceof Error ? error.message : String(error);
    } finally {
      if (stillOwned()) this.graphqlSchemaLoading = false;
    }
  },

  clearGraphQLSchema(this: GraphQLHost) {
    this.graphqlSchemaOperationToken++;
    this.graphqlSchemaLoading = false;
    this.graphqlSchema = '';
    this.graphqlSchemaStatus = '';
    this.graphqlSchemaError = '';
    this.scheduleActiveRequestPersist();
  },
};
