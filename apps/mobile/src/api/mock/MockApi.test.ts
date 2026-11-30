import { ApiError } from '@gymhub/contract';
import type { ErrorInjection } from '@/dev/devSettings';
import { MockBackend } from './backend';
import { createMockApi } from './MockApi';

function setup(
  partial: {
    offline?: boolean;
    maintenance?: boolean;
    errorInjection?: Partial<ErrorInjection>;
  } = {},
) {
  const backend = new MockBackend(
    () => new Date('2027-07-05T08:00:00+02:00'),
    () => ({
      idvOutcome: 'approve',
      paymentOutcome: 'succeed',
      maintenance: !!partial.maintenance,
      forceUpdate: false,
    }),
  );
  let token: string | null = null;
  const settings = {
    simulateLatency: false,
    validateResponses: true,
    offline: !!partial.offline,
    maintenance: !!partial.maintenance,
    errorInjection: {
      mode: 'off',
      code: 'server_error',
      operation: 'any',
      rate: 0.2,
      ...partial.errorInjection,
    } as ErrorInjection,
  };
  const consumed = jest.fn();
  const mutated = jest.fn();
  const api = createMockApi({
    backend,
    getAccessToken: () => token,
    settings: () => settings,
    onInjectedErrorConsumed: consumed,
    onMutation: mutated,
    random: () => 0.1,
  });
  return {
    api,
    backend,
    settings,
    consumed,
    mutated,
    signIn: (id: string) => (token = backend.signInAs(id).accessToken),
  };
}

const code = async (p: Promise<unknown>) => {
  try {
    await p;
    return 'ok';
  } catch (e) {
    return e instanceof ApiError ? e.code : `unexpected: ${String(e)}`;
  }
};

describe('MockApi', () => {
  it('requires a session for authenticated operations', async () => {
    const { api, signIn } = setup();
    expect(await code(api.getMe())).toBe('unauthorized');
    signIn('user-anna');
    expect((await api.getMe()).firstName).toBe('Anna');
  });

  it('public operations work logged out', async () => {
    const { api } = setup();
    expect((await api.listHubs()).length).toBe(2);
  });

  it('validates inputs against the contract', async () => {
    const { api } = setup();
    expect(
      await code(api.getAvailability({ hubId: 'hub-zurich', date: 'tomorrow', partySize: 1 })),
    ).toBe('validation_failed');
  });

  it('offline mode fails every call with "network"', async () => {
    const { api } = setup({ offline: true });
    expect(await code(api.listHubs())).toBe('network');
  });

  it('maintenance mode blocks everything but config, legal, FAQ and emergency', async () => {
    const { api } = setup({ maintenance: true });
    expect(await code(api.listHubs())).toBe('maintenance');
    expect((await api.getConfig()).values.app.maintenance.enabled).toBe(true);
  });

  it('"next call" error injection fires once and reports it', async () => {
    const { api, consumed } = setup({ errorInjection: { mode: 'next', code: 'slot_taken' } });
    expect(await code(api.listHubs())).toBe('slot_taken');
    expect(consumed).toHaveBeenCalledTimes(1);
  });

  it('random error injection respects the rate', async () => {
    const { api } = setup({ errorInjection: { mode: 'random', code: 'server_error', rate: 0.2 } });
    expect(await code(api.listHubs())).toBe('server_error'); // random() = 0.1 < 0.2
  });

  it('persists after mutations only', async () => {
    const { api, mutated, signIn } = setup();
    signIn('user-anna');
    await api.getMe();
    expect(mutated).not.toHaveBeenCalled();
    await api.updateMe({ language: 'en' });
    expect(mutated).toHaveBeenCalledTimes(1);
  });

  it('returns copies, never live mock state', async () => {
    const { api, backend, signIn } = setup();
    signIn('user-anna');
    const methods = await api.listPaymentMethods();
    methods[0]!.last4 = '0000';
    expect(backend.state.users['user-anna']!.paymentMethods[0]!.last4).toBe('4242');
  });
});
