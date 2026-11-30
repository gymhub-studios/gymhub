import {
  ApiError,
  operationNames,
  operations,
  type GymHubApi,
  type OperationDef,
  type OperationName,
} from '@gymhub/contract';
import type { ErrorInjection } from '@/dev/devSettings';
import type { MockBackend } from './backend';

// GymHubApi implementation backed by MockBackend. Adds what a network would: latency (200–800 ms),
// offline mode, error injection, and contract validation of every request and response.

export interface MockApiOptions {
  backend: MockBackend;
  getAccessToken: () => string | null;
  settings: () => {
    simulateLatency: boolean;
    validateResponses: boolean;
    offline: boolean;
    maintenance: boolean;
    errorInjection: ErrorInjection;
  };
  /** Called after each successful mutating call (persist mock state). */
  onMutation?: () => void;
  /** Called when "next" error injection fires, so the dev menu can switch it off. */
  onInjectedErrorConsumed?: () => void;
  random?: () => number;
}

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

/** Operations that keep working in maintenance mode. */
const MAINTENANCE_ALLOWED: OperationName[] = [
  'getConfig',
  'logEmergency',
  'getLegalDocs',
  'getFaq',
];

export function createMockApi(opts: MockApiOptions): GymHubApi {
  const random = opts.random ?? Math.random;
  const api: Record<string, (input?: unknown) => Promise<unknown>> = {};

  for (const name of operationNames) {
    const def = operations[name] as OperationDef;
    api[name] = async (input?: unknown) => {
      const s = opts.settings();
      if (s.simulateLatency) await sleep(200 + random() * 600);
      if (s.offline) throw new ApiError('network', 'offline (dev menu)');
      if (s.maintenance && !MAINTENANCE_ALLOWED.includes(name)) throw new ApiError('maintenance');

      const inj = s.errorInjection;
      if (inj.mode !== 'off' && (inj.operation === 'any' || inj.operation === name)) {
        if (inj.mode === 'next') {
          opts.onInjectedErrorConsumed?.();
          throw new ApiError(inj.code, `injected (${name})`);
        }
        if (inj.mode === 'random' && random() < inj.rate)
          throw new ApiError(inj.code, `injected (${name})`);
      }

      let parsed: unknown = undefined;
      if (def.input) {
        const result = def.input.safeParse(input ?? {});
        if (!result.success) {
          throw new ApiError('validation_failed', `${name}: ${result.error.message}`);
        }
        parsed = result.data;
      }

      const token = opts.getAccessToken();
      const userId = opts.backend.userIdForToken(token);
      if (def.auth === 'required' && !userId) throw new ApiError('unauthorized');

      const handler = opts.backend.handlers[name] as (i: unknown, ctx: unknown) => unknown;
      const output = handler(parsed, { userId, token });

      if (s.validateResponses) {
        const check = def.output.safeParse(output);
        if (!check.success) {
          // A contract violation in the mock is a bug: fail loudly in dev.
          throw new ApiError(
            'server_error',
            `MockApi ${name} response violates the contract: ${check.error.message}`,
          );
        }
      }
      if (def.method !== 'GET') opts.onMutation?.();
      // Return a copy so callers can never mutate mock state.
      return output === undefined ? output : JSON.parse(JSON.stringify(output));
    };
  }
  return api as unknown as GymHubApi;
}
