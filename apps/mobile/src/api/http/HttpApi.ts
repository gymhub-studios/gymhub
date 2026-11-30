import {
  ApiError,
  ApiErrorBody,
  operationNames,
  operations,
  pathParams,
  type GymHubApi,
  type OperationDef,
} from '@gymhub/contract';

// Phase 3: GymHubApi over HTTP, generated from the operation table (no per-endpoint code).
// Not used in phase 1; kept compiling so the contract stays HTTP-mappable.

export interface HttpApiOptions {
  baseUrl: string;
  getAccessToken: () => string | null;
  appVersion: string;
  language: () => string;
  fetchImpl?: typeof fetch;
}

export function createHttpApi(opts: HttpApiOptions): GymHubApi {
  const doFetch = opts.fetchImpl ?? fetch;
  const api: Record<string, (input?: unknown) => Promise<unknown>> = {};

  for (const name of operationNames) {
    const def = operations[name] as OperationDef;
    api[name] = async (input?: unknown) => {
      const values = (def.input ? def.input.parse(input ?? {}) : {}) as Record<string, unknown>;
      const params = pathParams(def.path);
      let path = def.path;
      for (const p of params) path = path.replace(`{${p}}`, encodeURIComponent(String(values[p])));
      const rest = Object.fromEntries(Object.entries(values).filter(([k]) => !params.includes(k)));
      const isQuery = def.method === 'GET' || def.method === 'DELETE';
      const qs = isQuery
        ? new URLSearchParams(
            Object.entries(rest).map(([k, v]) => [
              k,
              typeof v === 'string' ? v : JSON.stringify(v),
            ]),
          ).toString()
        : '';

      const headers: Record<string, string> = {
        Accept: 'application/json',
        'Accept-Language': opts.language(),
        'X-App-Version': opts.appVersion,
      };
      const token = opts.getAccessToken();
      if (token && def.auth !== 'none') headers.Authorization = `Bearer ${token}`;
      if (!isQuery) headers['Content-Type'] = 'application/json';

      let res: Response;
      try {
        res = await doFetch(`${opts.baseUrl}${path}${qs ? `?${qs}` : ''}`, {
          method: def.method,
          headers,
          ...(isQuery ? {} : { body: JSON.stringify(rest) }),
        });
      } catch (e) {
        throw new ApiError('network', e instanceof Error ? e.message : String(e));
      }
      const body = res.status === 204 ? undefined : await res.json().catch(() => undefined);
      if (!res.ok) {
        const parsed = ApiErrorBody.safeParse(body);
        throw parsed.success
          ? new ApiError(parsed.data.code, parsed.data.message, parsed.data.details)
          : new ApiError('server_error', `HTTP ${res.status}`);
      }
      return def.output.parse(body);
    };
  }
  return api as unknown as GymHubApi;
}
