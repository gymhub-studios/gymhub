import { ApiError, operationNames, operations, type OperationDef } from '@gymhub/contract';
import { toZonedIso, zonedInstant } from '@/lib/time';
import { MockBackend, type Ctx, type MockControls } from './backend';
import { basePrice, isPrebooked } from './rules';

const TZ = 'Europe/Zurich';
// Monday 5 July 2027, 08:00 in Zürich.
const T0 = new Date('2027-07-05T08:00:00+02:00').getTime();

function setup(overrides: Partial<MockControls> = {}) {
  let now = T0;
  const controls: MockControls = {
    idvOutcome: 'approve',
    paymentOutcome: 'succeed',
    maintenance: false,
    forceUpdate: false,
    ...overrides,
  };
  const backend = new MockBackend(
    () => new Date(now),
    () => controls,
  );
  const ctxFor = (userId: string): Ctx => {
    const s = backend.signInAs(userId);
    return { userId: s.userId, token: s.accessToken };
  };
  const h = backend.handlers;
  /** Calls a handler and validates its output against the contract, like MockApi does. */
  const call = <K extends keyof typeof h>(name: K, input: unknown, ctx: Ctx) => {
    const def = operations[name] as OperationDef;
    const parsed = def.input ? def.input.parse(input) : undefined;
    const out = (h[name] as (i: unknown, c: Ctx) => unknown)(parsed, ctx);
    return def.output.parse(out) as ReturnType<(typeof h)[K]>;
  };
  return {
    backend,
    controls,
    call,
    ctxFor,
    setNow: (ms: number) => (now = ms),
  };
}

/** First free hour (in the hub) for a studio on a date, scanning from `fromHour`. */
function freeStart(studioId: string, date: string, fromHour = 6) {
  for (let h = fromHour; h < 24; h++) {
    const start = zonedInstant(date, `${String(h).padStart(2, '0')}:00`, TZ);
    if (!isPrebooked(studioId, start)) return start;
  }
  throw new Error('no free hour');
}

const expectApiError = (fn: () => unknown, code: string) => {
  try {
    fn();
  } catch (e) {
    expect(e).toBeInstanceOf(ApiError);
    expect((e as ApiError).code).toBe(code);
    return;
  }
  throw new Error(`expected ApiError ${code}`);
};

describe('MockBackend (section 11)', () => {
  it('implements every contract operation', () => {
    const { backend } = setup();
    for (const name of operationNames) expect(typeof backend.handlers[name]).toBe('function');
  });

  it('seed data satisfies the contract for every seed user', () => {
    const { call, ctxFor } = setup();
    for (const id of ['user-anna', 'user-marco', 'user-lea', 'user-tom', 'user-review']) {
      const ctx = ctxFor(id);
      call('getMe', undefined, ctx);
      call('listBookings', { scope: 'upcoming' }, ctx);
      call('listBookings', { scope: 'past' }, ctx);
      call('listPaymentMethods', undefined, ctx);
      call('listPayments', undefined, ctx);
    }
    const anon: Ctx = { userId: null, token: null };
    call('getConfig', undefined, anon);
    call('listHubs', undefined, anon);
    call('getHub', { hubId: 'hub-zurich' }, anon);
    call('getStudio', { studioId: 'studio-dark-1' }, anon);
    call('getLegalDocs', undefined, anon);
    call('getFaq', { lang: 'de' }, anon);
  });

  it('booking-ready only for fully set-up users (section 6.2)', () => {
    const { call, ctxFor } = setup();
    expect(call('getMe', undefined, ctxFor('user-anna')).readiness).toEqual({
      bookingReady: true,
      missing: [],
    });
    expect(call('getMe', undefined, ctxFor('user-lea')).readiness.missing).toEqual([
      'phone_verified',
      'details_complete',
      'documents_accepted',
      'id_approved',
      'payment_method',
    ]);
    expect(call('getMe', undefined, ctxFor('user-tom')).readiness.missing).toEqual(['id_approved']);
  });

  it('placeholder prices: off-peak, peak, standard, weekend (TBD-51)', () => {
    const at = (iso: string) => basePrice(new Date(iso), TZ);
    expect(at('2027-07-05T10:00:00+02:00')).toEqual({ amount: 2900, badge: 'off_peak' });
    expect(at('2027-07-05T18:00:00+02:00')).toEqual({ amount: 4100, badge: 'peak' });
    expect(at('2027-07-05T07:00:00+02:00')).toEqual({ amount: 3600 });
    expect(at('2027-07-05T16:00:00+02:00')).toEqual({ amount: 3600 });
    expect(at('2027-07-10T18:00:00+02:00')).toEqual({ amount: 3600 });
  });

  it('AVL-01/02: availability grid with party-size prices and past slots', () => {
    const { call, ctxFor } = setup();
    const a = call(
      'getAvailability',
      { hubId: 'hub-zurich', date: '2027-07-05', partySize: 2 },
      ctxFor('user-anna'),
    );
    expect(a.studios).toHaveLength(4);
    const slots = a.studios[0]!.slots;
    expect(slots).toHaveLength(18);
    expect(slots[0]!.state).toBe('past'); // 06:00 at 08:00 is past the :30 cutoff (TBD-11)
    const free = slots.find((s) => s.state === 'free')!;
    expect(free.price).toBe(basePrice(new Date(free.start), TZ).amount + 500);
    expect(a.bookableUntil).toBe('2027-07-19');
  });

  it('AVL-01: level perks extend the booking window', () => {
    const { call, ctxFor } = setup();
    const marco = ctxFor('user-marco'); // Gold: 28 days
    expect(
      call('getAvailability', { hubId: 'hub-zurich', date: '2027-07-05', partySize: 1 }, marco)
        .bookableUntil,
    ).toBe('2027-08-02');
    expectApiError(
      () =>
        call(
          'getAvailability',
          { hubId: 'hub-zurich', date: '2027-07-25', partySize: 1 },
          ctxFor('user-anna'),
        ),
      'outside_booking_window',
    );
  });

  it('hold → confirm → booking, with policy and access window (BOOK, CANC-01, ACCESS-01)', () => {
    const { call, ctxFor } = setup();
    const ctx = ctxFor('user-anna');
    const start = freeStart('studio-light-1', '2027-07-07', 10);
    const hold = call(
      'holdBooking',
      {
        studioId: 'studio-light-1',
        start: toZonedIso(start, TZ),
        slotCount: 1,
        party: { kind: 'solo' },
      },
      ctx,
    );
    expect(hold.expiresAt).toBe('2027-07-05T08:10:00+02:00');
    expect(hold.policy.fullRefundUntil).toBe(toZonedIso(start.getTime() - 24 * 3600_000, TZ));
    expect(hold.access.hubFrom).toBe(toZonedIso(start.getTime() - 15 * 60_000, TZ));

    // The held slot is taken for others.
    expectApiError(
      () =>
        call(
          'holdBooking',
          {
            studioId: 'studio-light-1',
            start: toZonedIso(start, TZ),
            slotCount: 1,
            party: { kind: 'solo' },
          },
          ctxFor('user-review'),
        ),
      'slot_taken',
    );

    const res = call('confirmBooking', { holdId: hold.id, paymentMethodId: 'pm-user-anna-0' }, ctx);
    expect(res.status).toBe('confirmed');
    if (res.status !== 'confirmed') return;
    expect(res.booking.priceBreakdown.total).toBe(hold.priceBreakdown.total);
    const upcoming = call('listBookings', { scope: 'upcoming' }, ctx);
    expect(upcoming.map((b) => b.id)).toContain(res.booking.id);
  });

  it('BOOK-01: users who are not booking-ready can hold but not pay', () => {
    const { call, ctxFor } = setup();
    const ctx = ctxFor('user-tom');
    const start = freeStart('studio-dark-2', '2027-07-08', 10);
    const hold = call(
      'holdBooking',
      {
        studioId: 'studio-dark-2',
        start: toZonedIso(start, TZ),
        slotCount: 1,
        party: { kind: 'solo' },
      },
      ctx,
    );
    expectApiError(
      () => call('confirmBooking', { holdId: hold.id, paymentMethodId: 'pm-user-tom-0' }, ctx),
      'not_booking_ready',
    );
  });

  it('BOOK-02: no overlapping bookings for the same user', () => {
    const { call, ctxFor, backend } = setup();
    const ctx = ctxFor('user-anna');
    const next = backend.nextBookingOf('user-anna')!;
    const other = ['studio-light-1', 'studio-light-2', 'studio-dark-2'].find(
      (s) => !isPrebooked(s, next.start),
    );
    expectApiError(
      () =>
        call(
          'holdBooking',
          {
            studioId: other!,
            start: toZonedIso(next.start, TZ),
            slotCount: 1,
            party: { kind: 'solo' },
          },
          ctx,
        ),
      'overlapping_booking',
    );
  });

  it('coached party requires the coach role', () => {
    const { call, ctxFor } = setup();
    const start = freeStart('studio-light-2', '2027-07-09', 10);
    const input = {
      studioId: 'studio-light-2',
      start: toZonedIso(start, TZ),
      slotCount: 1,
      party: { kind: 'coached', clients: 2 },
    };
    expectApiError(() => call('holdBooking', input, ctxFor('user-anna')), 'invalid_party');
    expect(
      call('holdBooking', input, ctxFor('user-marco')).priceBreakdown.lines.some((l) =>
        l.label.en.includes('Level discount'),
      ),
    ).toBe(true);
  });

  it('PAY-01: 3-D Secure returns requires_action, then succeeds after authentication', () => {
    const { call, ctxFor, backend } = setup({ paymentOutcome: 'require_3ds' });
    const ctx = ctxFor('user-anna');
    const start = freeStart('studio-dark-2', '2027-07-09', 9);
    const hold = call(
      'holdBooking',
      {
        studioId: 'studio-dark-2',
        start: toZonedIso(start, TZ),
        slotCount: 1,
        party: { kind: 'solo' },
      },
      ctx,
    );
    const first = call(
      'confirmBooking',
      { holdId: hold.id, paymentMethodId: 'pm-user-anna-0' },
      ctx,
    );
    expect(first.status).toBe('requires_action');
    if (first.status !== 'requires_action') return;
    backend.authenticatePayment(first.paymentClientSecret, true);
    expect(
      call('confirmBooking', { holdId: hold.id, paymentMethodId: 'pm-user-anna-0' }, ctx).status,
    ).toBe('confirmed');
  });

  it('PAY-07: a declined payment keeps the hold', () => {
    const { call, ctxFor, controls } = setup({ paymentOutcome: 'decline' });
    const ctx = ctxFor('user-anna');
    const start = freeStart('studio-dark-2', '2027-07-10', 9);
    const hold = call(
      'holdBooking',
      {
        studioId: 'studio-dark-2',
        start: toZonedIso(start, TZ),
        slotCount: 1,
        party: { kind: 'solo' },
      },
      ctx,
    );
    expectApiError(
      () => call('confirmBooking', { holdId: hold.id, paymentMethodId: 'pm-user-anna-0' }, ctx),
      'payment_declined',
    );
    controls.paymentOutcome = 'succeed';
    expect(
      call('confirmBooking', { holdId: hold.id, paymentMethodId: 'pm-user-anna-0' }, ctx).status,
    ).toBe('confirmed');
  });

  it('AVL-05: holds expire after payment_hold_min', () => {
    const { call, ctxFor, setNow } = setup();
    const ctx = ctxFor('user-anna');
    const start = freeStart('studio-dark-1', '2027-07-11', 9);
    const hold = call(
      'holdBooking',
      {
        studioId: 'studio-dark-1',
        start: toZonedIso(start, TZ),
        slotCount: 1,
        party: { kind: 'solo' },
      },
      ctx,
    );
    setNow(T0 + 11 * 60_000);
    expectApiError(
      () => call('confirmBooking', { holdId: hold.id, paymentMethodId: 'pm-user-anna-0' }, ctx),
      'hold_expired',
    );
  });

  it('CANC-01: refund tiers 100% / 50% / 0%', () => {
    const { call, ctxFor, setNow, backend } = setup();
    const ctx = ctxFor('user-anna');
    const next = backend.nextBookingOf('user-anna')!;
    const id = call('listBookings', { scope: 'upcoming' }, ctx)[0]!.id;
    const quoteAt = (hoursBefore: number) => {
      setNow(next.start.getTime() - hoursBefore * 3600_000);
      return call('getRefundQuote', { bookingId: id }, ctx);
    };
    expect(quoteAt(30).tier).toBe('full');
    const partial = quoteAt(10);
    expect(partial.tier).toBe('partial');
    expect(partial.refundPct).toBe(50);
    expect(quoteAt(2)).toMatchObject({ tier: 'none', amount: 0 });
  });

  it('CANC-01: cancelling refunds and frees the slot', () => {
    const { call, ctxFor, setNow, backend } = setup();
    const ctx = ctxFor('user-anna');
    const next = backend.nextBookingOf('user-anna')!;
    setNow(next.start.getTime() - 48 * 3600_000);
    const b = call('listBookings', { scope: 'upcoming' }, ctx)[0]!;
    const res = call('cancelBooking', { bookingId: b.id }, ctx);
    expect(res.booking.status).toBe('cancelled_by_user');
    expect(res.refund?.amount).toBe(b.priceBreakdown.total);
    expect(call('listBookings', { scope: 'upcoming' }, ctx).map((x) => x.id)).not.toContain(b.id);
  });

  it('status is derived from the (simulated) clock: in_progress, then completed', () => {
    const { call, ctxFor, setNow, backend } = setup();
    const ctx = ctxFor('user-anna');
    const next = backend.nextBookingOf('user-anna')!;
    const id = call('listBookings', { scope: 'upcoming' }, ctx)[0]!.id;
    setNow(next.start.getTime() + 10 * 60_000);
    expect(call('getBooking', { bookingId: id }, ctx).status).toBe('in_progress');
    setNow(next.end.getTime() + 60_000);
    expect(call('getBooking', { bookingId: id }, ctx).status).toBe('completed');
  });

  it('EXT-01: extension offered only near the end and when the next slot is free', () => {
    const { call, ctxFor, setNow } = setup();
    const ctx = ctxFor('user-anna');
    // Find a 1-slot booking whose next slot is free, then book it.
    let start: Date | undefined;
    for (let h = 10; h < 22 && !start; h++) {
      const s = zonedInstant('2027-07-12', `${String(h).padStart(2, '0')}:00`, TZ);
      if (
        !isPrebooked('studio-light-1', s) &&
        !isPrebooked('studio-light-1', new Date(s.getTime() + 3600_000))
      )
        start = s;
    }
    if (!start) throw new Error('no two consecutive free hours');
    const hold = call(
      'holdBooking',
      {
        studioId: 'studio-light-1',
        start: toZonedIso(start, TZ),
        slotCount: 1,
        party: { kind: 'solo' },
      },
      ctx,
    );
    const r = call('confirmBooking', { holdId: hold.id, paymentMethodId: 'pm-user-anna-0' }, ctx);
    if (r.status !== 'confirmed') throw new Error('not confirmed');
    const end = Date.parse(r.booking.end);
    setNow(end - 30 * 60_000);
    expect(call('getExtensionOffer', { bookingId: r.booking.id }, ctx)).toMatchObject({
      available: false,
      reason: 'too_early',
    });
    setNow(end - 10 * 60_000);
    const offer = call('getExtensionOffer', { bookingId: r.booking.id }, ctx);
    expect(offer.available).toBe(true);
    const extended = call('extendBooking', { bookingId: r.booking.id }, ctx);
    expect(Date.parse(extended.end)).toBe(end + 3600_000);
    expect(extended.slotCount).toBe(2);
  });

  it('TURN-01: the studio opens early only when the previous slot is free', () => {
    const { call, ctxFor } = setup();
    const ctx = ctxFor('user-anna');
    const date = '2027-07-13';
    let prevTaken: Date | undefined;
    let prevFree: Date | undefined;
    for (let h = 7; h < 23 && (!prevTaken || !prevFree); h++) {
      const s = zonedInstant(date, `${String(h).padStart(2, '0')}:00`, TZ);
      if (isPrebooked('studio-dark-2', s)) continue;
      const prev = isPrebooked('studio-dark-2', new Date(s.getTime() - 3600_000));
      if (prev && !prevTaken) prevTaken = s;
      if (!prev && !prevFree) prevFree = s;
    }
    const hold = (s: Date) =>
      call(
        'holdBooking',
        {
          studioId: 'studio-dark-2',
          start: toZonedIso(s, TZ),
          slotCount: 1,
          party: { kind: 'solo' },
        },
        ctx,
      );
    const early = hold(prevFree!);
    expect(early.access.studioEarlyEntry).toBe(true);
    expect(early.access.studioFrom).toBe(toZonedIso(prevFree!.getTime() - 15 * 60_000, TZ));
    const onTime = hold(prevTaken!);
    expect(onTime.access.studioEarlyEntry).toBe(false);
    expect(onTime.access.studioFrom).toBe(toZonedIso(prevTaken!, TZ));
  });

  it('IDV: mock vendor result becomes a decision after the review delay', () => {
    const { call, ctxFor, setNow, backend } = setup({ idvOutcome: 'approve' });
    const ctx = ctxFor('user-tom');
    const session = call('startIdVerification', undefined, ctx);
    backend.completeIdv(session.sessionId);
    expect(call('getIdVerificationStatus', undefined, ctx).status).toBe('pending_review');
    setNow(T0 + 6_000);
    expect(call('getIdVerificationStatus', undefined, ctx).status).toBe('approved');
    expect(call('getMe', undefined, ctx).readiness.bookingReady).toBe(true);
  });

  it('phone is auto-verified after a few seconds (mock SMS auto-retrieval)', () => {
    const { call, ctxFor, setNow } = setup();
    const ctx = ctxFor('user-lea');
    call('startPhoneVerification', { phone: '+41790000077' }, ctx);
    expect(call('getMe', undefined, ctx).phoneVerified).toBe(false);
    setNow(T0 + 5_000);
    expect(call('getMe', undefined, ctx).phoneVerified).toBe(true);
  });

  it('email OTP sign-up creates a new user', () => {
    const { call } = setup();
    const anon: Ctx = { userId: null, token: null };
    const r = call('startAuth', { method: 'email', identifier: 'new@example.com' }, anon);
    if (r.kind !== 'otp_sent') throw new Error();
    expectApiError(
      () =>
        call(
          'verifyOtp',
          { channel: 'email', challengeId: r.challenge.challengeId, code: '111111' },
          anon,
        ),
      'otp_invalid',
    );
    const v = call(
      'verifyOtp',
      { channel: 'email', challengeId: r.challenge.challengeId, code: '000000' },
      anon,
    );
    expect(v.channel === 'email' && v.session.isNewUser).toBe(true);
  });

  it('PAY-04: cannot remove the last card while bookings are upcoming', () => {
    const { call, ctxFor } = setup();
    expectApiError(
      () => call('removePaymentMethod', { paymentMethodId: 'pm-user-anna-0' }, ctxFor('user-anna')),
      'last_payment_method_required',
    );
  });

  it('maintenance and forced update flow through config', () => {
    const { call, controls } = setup();
    controls.maintenance = true;
    controls.forceUpdate = true;
    const cfg = call('getConfig', undefined, { userId: null, token: null });
    expect(cfg.values.app.maintenance.enabled).toBe(true);
    expect(cfg.values.app.min_supported_version).toBe('999.0.0');
  });
});
