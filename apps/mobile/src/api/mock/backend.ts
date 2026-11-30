import {
  ApiError,
  partySize,
  RemoteConfig,
  resolveConfig,
  type Booking,
  type ConfigValues,
  type Hub,
  type HubDetail,
  type Invite,
  type OperationName,
  type Operations,
  type OpOutput,
  type Participant,
  type Session,
  type Slot,
  type Studio,
  type StudioSummary,
  type User,
} from '@gymhub/contract';
import type { z } from 'zod';
import {
  addDaysToDateString,
  HOUR,
  MINUTE,
  toZonedIso,
  zonedDateString,
  zonedInstant,
} from '@/lib/time';
import configJson from './seed/config.json';
import {
  accessWindow,
  bookingPolicy,
  doorCode,
  isPrebooked,
  priceBreakdown,
  refundTier,
  slotPrice,
  slotStartsForDate,
  withinOpeningHours,
} from './rules';
import {
  seedFaq,
  seedHubs,
  seedLegal,
  seedStudios,
  seedUsers,
  type MockBooking,
  type MockState,
  type MockUser,
  type SeedStudio,
} from './state';

// The mock backend: in-memory implementation of every section 11 operation, with the business
// rules a real backend would enforce. MockApi wraps it with latency, errors and validation.

export interface MockControls {
  idvOutcome: 'approve' | 'reject' | 'pending';
  paymentOutcome: 'succeed' | 'decline' | 'require_3ds';
  maintenance: boolean;
  forceUpdate: boolean;
}

export interface Ctx {
  userId: string | null;
  token: string | null;
}

type ParsedInput<K extends OperationName> = Operations[K]['input'] extends z.ZodObject
  ? z.output<Operations[K]['input']>
  : undefined;

export type Handlers = {
  [K in OperationName]: (input: ParsedInput<K>, ctx: Ctx) => OpOutput<K>;
};

/** Mock-only delays (spec: "the mock auto-approves after a delay"; phone verified after 5 s). */
export const MOCK_DELAYS = {
  idvReviewMs: 5_000,
  phoneAutoVerifyMs: 5_000,
  coachApprovalMs: 10_000,
};
export const MOCK_OTP_CODE = '000000';

const err = (code: ConstructorParameters<typeof ApiError>[0], message?: string) =>
  new ApiError(code, message);

export class MockBackend {
  state: MockState;
  readonly handlers: Handlers;

  constructor(
    private readonly now: () => Date,
    private readonly controls: () => MockControls,
    state?: MockState,
  ) {
    this.state = state ?? buildSeed(now());
    this.handlers = this.createHandlers();
  }

  reset() {
    this.state = buildSeed(this.now());
  }

  // ── helpers ──────────────────────────────────────────────────────────

  private id(prefix: string) {
    this.state.seq += 1;
    return `${prefix}-${this.state.seq}`;
  }

  remoteConfig(): RemoteConfig {
    const base = RemoteConfig.parse(configJson);
    const c = this.controls();
    if (c.maintenance) base.values.app.maintenance = { enabled: true };
    if (c.forceUpdate) base.values.app.min_supported_version = '999.0.0';
    return base;
  }

  cfgFor(userId: string | null, hubId?: string): ConfigValues {
    const u = userId ? this.state.users[userId] : undefined;
    return resolveConfig(this.remoteConfig(), { hubId, role: u?.role, level: u?.level });
  }

  private hub(hubId: string) {
    const h = seedHubs.find((x) => x.id === hubId);
    if (!h) throw err('not_found', `hub ${hubId}`);
    return h;
  }

  private studio(studioId: string): SeedStudio {
    const s = seedStudios.find((x) => x.id === studioId);
    if (!s) throw err('not_found', `studio ${studioId}`);
    return s;
  }

  private user(ctx: Ctx): MockUser {
    const u = ctx.userId ? this.state.users[ctx.userId] : undefined;
    if (!u) throw err('unauthorized');
    this.tick(u);
    return u;
  }

  userIdForToken(token: string | null): string | null {
    if (!token) return null;
    const s = this.state.sessions[token];
    if (!s || Date.parse(s.expiresAt) < this.now().getTime()) return null;
    return this.state.users[s.userId] ? s.userId : null;
  }

  /** Applies time-based transitions (ID review, phone auto-verify, coach approval). */
  private tick(u: MockUser) {
    const now = this.now().getTime();
    const cfg = this.cfgFor(u.id);
    if (u.idv.status === 'pending_review' && u.idv.decideAt && Date.parse(u.idv.decideAt) <= now) {
      const underage =
        u.dateOfBirth &&
        new Date(now).getFullYear() - new Date(u.dateOfBirth).getFullYear() < cfg.id.min_age_years;
      if (u.idv.pendingOutcome === 'approve' && !underage) {
        u.idv.status = 'approved';
        delete u.idv.rejectionReason;
      } else {
        u.idv.rejectionReason = underage ? 'underage' : 'blurry';
        u.idv.status =
          underage || u.idv.attemptsUsed >= cfg.id.max_attempts ? 'rejected' : 'retry_required';
      }
      u.idv.decidedAt = new Date(now).toISOString();
      delete u.idv.decideAt;
      delete u.idv.pendingOutcome;
    }
    if (u.phoneAutoVerifyAt && Date.parse(u.phoneAutoVerifyAt) <= now) {
      u.phoneVerified = true;
      delete u.phoneAutoVerifyAt;
    }
    if (
      u.coachApplication.status === 'pending' &&
      u.coachApplication.decideAt &&
      Date.parse(u.coachApplication.decideAt) <= now
    ) {
      u.coachApplication = { status: 'approved' };
      u.role = 'coach';
    }
  }

  private documentsToAccept(u: MockUser): string[] {
    return seedLegal
      .filter((d) => d.requiresAcceptance)
      .filter((d) => !u.acceptedDocuments.some((a) => a.docId === d.id && a.version === d.version))
      .map((d) => d.id);
  }

  toUser(u: MockUser): User {
    const cfg = this.cfgFor(u.id);
    const now = this.now().getTime();
    const windowStart = now - cfg.levels.window_days * 24 * HOUR;
    const hours =
      u.seedHours +
      Object.values(this.state.bookings)
        .filter(
          (b) =>
            b.ownerUserId === u.id &&
            b.status === 'confirmed' &&
            Date.parse(b.end) <= now &&
            Date.parse(b.start) >= windowStart,
        )
        .reduce((sum, b) => sum + b.slotCount, 0);
    const t = cfg.levels.thresholds_hours;
    const next = u.level === 'bronze' ? 'silver' : u.level === 'silver' ? 'gold' : undefined;
    const docs = this.documentsToAccept(u);
    const missing: User['readiness']['missing'] = [];
    if (!u.emailVerified) missing.push('email_verified');
    if (!u.phoneVerified) missing.push('phone_verified');
    if (!(u.firstName && u.lastName && u.dateOfBirth && u.address))
      missing.push('details_complete');
    if (docs.length) missing.push('documents_accepted');
    if (u.idv.status !== 'approved') missing.push('id_approved');
    // PAY-03: a saved card is required, even if the user usually pays with TWINT.
    if (!u.paymentMethods.some((m) => m.type === 'card')) missing.push('payment_method');

    return {
      id: u.id,
      role: u.role,
      coachApplication: u.coachApplication.status,
      level: u.level,
      levelProgress: {
        hoursInWindow: hours,
        windowDays: cfg.levels.window_days,
        ...(next ? { nextLevel: next, hoursToNext: Math.max(0, t[next] - hours) } : {}),
      },
      firstName: u.firstName,
      lastName: u.lastName,
      email: u.email,
      emailVerified: u.emailVerified,
      phone: u.phone,
      phoneVerified: u.phoneVerified,
      address: u.address,
      dateOfBirth: u.dateOfBirth,
      photoUrl: u.photoUrl,
      language: u.language,
      idVerification: {
        status: u.idv.status,
        attemptsUsed: u.idv.attemptsUsed,
        maxAttempts: cfg.id.max_attempts,
        rejectionReason: u.idv.rejectionReason,
        reviewEtaMin: cfg.id.review_eta_min,
        decidedAt: u.idv.decidedAt,
      },
      identityLocked: u.idv.status === 'approved',
      acceptedDocuments: u.acceptedDocuments,
      documentsToAccept: docs,
      consents: u.consents,
      notificationPrefs: u.notificationPrefs,
      billing: u.billing,
      readiness: { bookingReady: missing.length === 0, missing },
      hasCompletedBooking: Object.values(this.state.bookings).some(
        (b) => b.ownerUserId === u.id && b.status === 'confirmed',
      ),
      createdAt: u.createdAt,
    };
  }

  /** Is the studio slot starting at `start` taken by a booking, an active hold or another member? */
  private slotOccupant(
    studioId: string,
    start: Date,
    opts: { userId?: string | null; ignoreBookingId?: string } = {},
  ): 'mine' | 'taken' | 'free' {
    const s = start.getTime();
    const e = s + HOUR;
    const now = this.now().getTime();
    for (const b of Object.values(this.state.bookings)) {
      if (b.studioId !== studioId || b.status !== 'confirmed' || b.id === opts.ignoreBookingId)
        continue;
      if (Date.parse(b.start) < e && Date.parse(b.end) > s)
        return b.ownerUserId === opts.userId ? 'mine' : 'taken';
    }
    for (const h of Object.values(this.state.holds)) {
      if (h.studioId !== studioId || Date.parse(h.expiresAt) <= now) continue;
      if (h.userId === opts.userId) continue;
      if (Date.parse(h.start) < e && Date.parse(h.end) > s) return 'taken';
    }
    return isPrebooked(studioId, start) ? 'taken' : 'free';
  }

  private visibleTo(b: MockBooking, userId: string) {
    return (
      b.ownerUserId === userId ||
      b.participants.some((p) => p.userId === userId && p.inviteStatus === 'accepted')
    );
  }

  private derivedStatus(b: MockBooking): Booking['status'] {
    if (b.status !== 'confirmed') return b.status;
    const now = this.now().getTime();
    if (now < Date.parse(b.start)) return 'confirmed';
    if (now < Date.parse(b.end)) return 'in_progress';
    return 'completed';
  }

  private hubRef(hubId: string) {
    const h = this.hub(hubId);
    return { id: h.id, name: h.name, timezone: h.timezone, address: h.address };
  }

  private studioRef(studioId: string) {
    const s = this.studio(studioId);
    return { id: s.id, name: s.name, type: s.type };
  }

  toBooking(b: MockBooking, viewerId: string): Booking {
    const tz = this.hub(b.hubId).timezone;
    const cfg = this.cfgFor(b.ownerUserId, b.hubId);
    const start = new Date(b.start);
    const prevFree =
      this.slotOccupant(b.studioId, new Date(start.getTime() - HOUR), {
        ignoreBookingId: b.id,
      }) === 'free';
    const me = b.participants.find((p) => p.userId === viewerId);
    return {
      id: b.id,
      hub: this.hubRef(b.hubId),
      studio: this.studioRef(b.studioId),
      ownerUserId: b.ownerUserId,
      myRole: b.ownerUserId === viewerId ? 'owner' : (me?.role ?? 'guest'),
      start: b.start,
      end: b.end,
      slotCount: b.slotCount,
      party: b.party,
      participants: b.participants,
      status: this.derivedStatus(b),
      priceBreakdown: b.priceBreakdown,
      paymentId: b.paymentId,
      policy: bookingPolicy(start, tz, cfg),
      access: accessWindow(start, new Date(b.end), tz, cfg, prevFree),
      createdAt: b.createdAt,
      cancelledAt: b.cancelledAt,
      rated: b.ratedBy.includes(viewerId),
    };
  }

  private booking(bookingId: string, userId: string): MockBooking {
    const b = this.state.bookings[bookingId];
    if (!b || !this.visibleTo(b, userId)) throw err('not_found', `booking ${bookingId}`);
    return b;
  }

  private ownedBooking(bookingId: string, userId: string): MockBooking {
    const b = this.booking(bookingId, userId);
    if (b.ownerUserId !== userId) throw err('forbidden');
    return b;
  }

  private activeBookingsOf(userId: string) {
    const now = this.now().getTime();
    return Object.values(this.state.bookings).filter(
      (b) => b.status === 'confirmed' && Date.parse(b.end) > now && this.visibleTo(b, userId),
    );
  }

  private studioSummary(s: SeedStudio): StudioSummary {
    return {
      id: s.id,
      hubId: s.hubId,
      name: s.name,
      type: s.type,
      sizeM2: s.sizeM2,
      maxOccupancy: s.maxOccupancy,
      status: s.status,
      priceFrom: 2900,
      tags: s.tags,
    };
  }

  private createSession(userId: string, isNewUser: boolean): Session {
    const accessToken = `mock-at-${this.id('t')}-${Math.random().toString(36).slice(2, 10)}`;
    const refreshToken = `mock-rt-${this.id('t')}-${Math.random().toString(36).slice(2, 10)}`;
    const expiresAt = new Date(this.now().getTime() + 30 * 24 * HOUR).toISOString();
    this.state.sessions[accessToken] = { userId, refreshToken, expiresAt };
    return {
      accessToken,
      refreshToken,
      expiresAt: toZonedIso(new Date(expiresAt), 'UTC'),
      userId,
      isNewUser,
    };
  }

  private newUser(email: string): MockUser {
    const id = this.id('user');
    const u: MockUser = {
      id,
      role: 'individual',
      coachApplication: { status: 'none' },
      level: 'bronze',
      seedHours: 0,
      email,
      emailVerified: true,
      phoneVerified: false,
      language: 'de',
      idv: { status: 'not_started', attemptsUsed: 0 },
      acceptedDocuments: [],
      consents: { marketing: { granted: false }, analytics: { granted: false } },
      notificationPrefs: { reminders: true, extensionOffers: true, marketing: false },
      paymentMethods: [],
      notifyHubs: [],
      highRatings: 0,
      createdAt: toZonedIso(this.now(), 'Europe/Zurich'),
    };
    this.state.users[id] = u;
    return u;
  }

  private findUserByEmail(email: string) {
    return Object.values(this.state.users).find(
      (u) => u.email?.toLowerCase() === email.toLowerCase(),
    );
  }

  private toInvite(inviteId: string): Invite {
    const inv = this.state.invites[inviteId];
    if (!inv) throw err('not_found');
    const b = this.state.bookings[inv.bookingId];
    const p = b?.participants.find((x) => x.id === inv.participantId);
    if (!b || !p) throw err('not_found');
    const owner = this.state.users[b.ownerUserId];
    const expired = p.inviteStatus === 'invited' && this.now().getTime() >= Date.parse(b.start);
    return {
      id: inv.id,
      bookingId: b.id,
      hub: this.hubRef(b.hubId),
      studio: this.studioRef(b.studioId),
      start: b.start,
      end: b.end,
      inviterName: owner?.firstName ?? '',
      role: p.role,
      status: expired ? 'expired' : p.inviteStatus,
      expiresAt: inv.expiresAt,
    };
  }

  private paymentMethodLabel(u: MockUser, id?: string) {
    const m =
      u.paymentMethods.find((x) => x.id === id) ?? u.paymentMethods.find((x) => x.isDefault);
    if (!m) return '';
    return m.type === 'card'
      ? `${(m.brand ?? '').toUpperCase()} •••• ${m.last4}`
      : m.type.toUpperCase();
  }

  private charge(
    u: MockUser,
    amount: number,
    bookingId: string,
    description: { de: string; en: string },
    methodId?: string,
  ) {
    const id = this.id('pay');
    this.state.payments.push({
      id,
      userId: u.id,
      kind: 'payment',
      bookingId,
      amount,
      currency: 'CHF',
      methodLabel: this.paymentMethodLabel(u, methodId),
      status: 'succeeded',
      description,
      createdAt: toZonedIso(this.now(), 'Europe/Zurich'),
      receiptUrl: `https://gymhub.studio/receipts/${id}.pdf`,
    });
    return id;
  }

  private assertPaymentSucceeds() {
    if (this.controls().paymentOutcome === 'decline')
      throw err('payment_declined', 'card_declined');
  }

  private cancel(b: MockBooking, by: 'cancelled_by_user' | 'cancelled_by_gymhub') {
    const owner = this.state.users[b.ownerUserId]!;
    const cfg = this.cfgFor(owner.id, b.hubId);
    const { pct } =
      by === 'cancelled_by_gymhub' ? { pct: 100 } : refundTier(new Date(b.start), this.now(), cfg);
    const amount = Math.round((b.priceBreakdown.total * pct) / 100);
    b.status = by;
    b.cancelledAt = toZonedIso(this.now(), this.hub(b.hubId).timezone);
    let refund;
    if (amount > 0) {
      refund = {
        id: this.id('refund'),
        userId: owner.id,
        kind: 'refund' as const,
        bookingId: b.id,
        amount,
        currency: 'CHF' as const,
        methodLabel: this.paymentMethodLabel(owner),
        status: 'succeeded' as const,
        description: { de: `Rückerstattung ${pct}%`, en: `Refund ${pct}%` },
        createdAt: b.cancelledAt,
        receiptUrl: undefined,
      };
      this.state.payments.push(refund);
      const original = this.state.payments.find((p) => p.id === b.paymentId);
      if (original) original.status = pct === 100 ? 'refunded' : 'partially_refunded';
    }
    const { userId: _u, ...publicRefund } = refund ?? { userId: '' };
    return refund ? (publicRefund as Omit<typeof refund, 'userId'>) : undefined;
  }

  // ── Mock-only hooks (dev menu and mock vendor providers) ─────────────

  /** Dev menu: sign in as a seed user without OTP. */
  signInAs(userId: string): Session {
    if (!this.state.users[userId]) throw err('not_found');
    return this.createSession(userId, false);
  }

  /** Dev menu: override level / role. */
  setUserProfile(userId: string, patch: { level?: MockUser['level']; role?: MockUser['role'] }) {
    const u = this.state.users[userId];
    if (!u) throw err('not_found');
    Object.assign(u, patch);
  }

  /** Mock IdVerificationProvider: the vendor SDK finished (a webhook in real life). */
  completeIdv(sessionId: string) {
    const u = Object.values(this.state.users).find((x) => x.idv.sessionId === sessionId);
    if (!u) throw err('not_found');
    const outcome = this.controls().idvOutcome;
    u.idv.attemptsUsed += 1;
    u.idv.status = 'pending_review';
    delete u.idv.sessionId;
    if (outcome === 'pending') {
      delete u.idv.decideAt;
    } else {
      u.idv.pendingOutcome = outcome;
      u.idv.decideAt = new Date(this.now().getTime() + MOCK_DELAYS.idvReviewMs).toISOString();
    }
  }

  /** Mock PaymentProvider: a card was added through the fake payment sheet (Stripe webhook later). */
  attachCard(setupSecret: string) {
    const userId = this.state.setupIntents[setupSecret];
    const u = userId ? this.state.users[userId] : undefined;
    if (!u) throw err('not_found');
    delete this.state.setupIntents[setupSecret];
    const brands = [
      { brand: 'visa', last4: '4242' },
      { brand: 'mastercard', last4: '5454' },
      { brand: 'amex', last4: '0005' },
    ];
    const pick = brands[u.paymentMethods.length % brands.length]!;
    u.paymentMethods.push({
      id: this.id('pm'),
      type: 'card',
      ...pick,
      expMonth: 12,
      expYear: this.now().getFullYear() + 4,
      isDefault: u.paymentMethods.length === 0,
    });
  }

  /** Mock PaymentProvider: 3-D Secure challenge completed. */
  authenticatePayment(secret: string, success: boolean) {
    const h = Object.values(this.state.holds).find((x) => x.actionSecret === secret);
    if (h) h.authenticated = success;
  }

  /** Dev menu clock presets: the user's next upcoming booking. */
  nextBookingOf(userId: string): { start: Date; end: Date } | null {
    const now = this.now().getTime();
    const next = this.activeBookingsOf(userId)
      .filter((b) => Date.parse(b.end) > now)
      .sort((a, b) => Date.parse(a.start) - Date.parse(b.start))[0];
    return next ? { start: new Date(next.start), end: new Date(next.end) } : null;
  }

  // ── Operation handlers (section 11) ──────────────────────────────────

  private createHandlers(): Handlers {
    return {
      getConfig: () => this.remoteConfig(),

      startAuth: ({ method, identifier }) => {
        if (method === 'email') {
          const cfg = this.cfgFor(null);
          const id = this.id('otp');
          const existing = this.findUserByEmail(identifier);
          this.state.challenges[id] = {
            id,
            channel: 'email',
            email: identifier,
            userId: existing?.id,
            code: MOCK_OTP_CODE,
            expiresAt: new Date(this.now().getTime() + cfg.auth.otp_ttl_min * MINUTE).toISOString(),
            attempts: 0,
          };
          const [name, domain] = identifier.split('@');
          return {
            kind: 'otp_sent',
            challenge: {
              challengeId: id,
              channel: 'email',
              destination: `${name?.[0] ?? ''}•••@${domain ?? ''}`,
              codeLength: cfg.auth.otp_length,
              expiresAt: toZonedIso(
                new Date(this.state.challenges[id]!.expiresAt),
                'Europe/Zurich',
              ),
            },
          };
        }
        // Apple / Google: the mock treats "mock:<email>" tokens as that email.
        const email = identifier.startsWith('mock:')
          ? identifier.slice(5)
          : `${method}-user@example.com`;
        const existing = this.findUserByEmail(email);
        const u = existing ?? this.newUser(email);
        return { kind: 'session', session: this.createSession(u.id, !existing) };
      },

      startPhoneVerification: ({ phone }, ctx) => {
        const u = this.user(ctx);
        const cfg = this.cfgFor(u.id);
        const clash = Object.values(this.state.users).some(
          (x) => x.id !== u.id && x.phone === phone,
        );
        if (clash) throw err('phone_taken');
        u.phone = phone;
        u.phoneVerified = false;
        // Mock: SMS auto-retrieval: the number counts as verified after a few seconds.
        u.phoneAutoVerifyAt = new Date(
          this.now().getTime() + MOCK_DELAYS.phoneAutoVerifyMs,
        ).toISOString();
        const id = this.id('otp');
        const expiresAt = new Date(this.now().getTime() + cfg.auth.otp_ttl_min * MINUTE);
        this.state.challenges[id] = {
          id,
          channel: 'sms',
          userId: u.id,
          code: MOCK_OTP_CODE,
          expiresAt: expiresAt.toISOString(),
          attempts: 0,
        };
        return {
          challengeId: id,
          channel: 'sms',
          destination: `•••${phone.slice(-2)}`,
          codeLength: cfg.auth.otp_length,
          expiresAt: toZonedIso(expiresAt, 'Europe/Zurich'),
        };
      },

      verifyOtp: ({ channel, challengeId, code }, ctx) => {
        const ch = this.state.challenges[challengeId];
        if (!ch || ch.channel !== channel) throw err('otp_invalid');
        const cfg = this.cfgFor(null);
        if (Date.parse(ch.expiresAt) < this.now().getTime()) throw err('otp_expired');
        if (ch.attempts >= cfg.auth.otp_max_attempts) throw err('otp_attempts_exceeded');
        if (code !== ch.code) {
          ch.attempts += 1;
          throw err('otp_invalid');
        }
        delete this.state.challenges[challengeId];
        if (channel === 'sms') {
          const u = this.user(ctx);
          if (ch.userId !== u.id) throw err('otp_invalid');
          u.phoneVerified = true;
          delete u.phoneAutoVerifyAt;
          return { channel: 'sms', phoneVerified: true };
        }
        const existing = ch.userId ? this.state.users[ch.userId] : undefined;
        const u = existing ?? this.newUser(ch.email!);
        return { channel: 'email', session: this.createSession(u.id, !existing) };
      },

      refreshSession: ({ refreshToken }) => {
        const entry = Object.entries(this.state.sessions).find(
          ([, s]) => s.refreshToken === refreshToken,
        );
        if (!entry) throw err('unauthorized');
        delete this.state.sessions[entry[0]];
        return this.createSession(entry[1].userId, false);
      },

      logout: (_i, ctx) => {
        if (ctx.token) delete this.state.sessions[ctx.token];
        return { ok: true };
      },

      getMe: (_i, ctx) => this.toUser(this.user(ctx)),

      updateMe: (patch, ctx) => {
        const u = this.user(ctx);
        const locked = u.idv.status === 'approved';
        const identityChange =
          (patch.firstName !== undefined && patch.firstName !== u.firstName) ||
          (patch.lastName !== undefined && patch.lastName !== u.lastName) ||
          (patch.dateOfBirth !== undefined && patch.dateOfBirth !== u.dateOfBirth);
        if (locked && identityChange) throw err('identity_locked');
        if (patch.email && patch.email !== u.email) {
          if (this.findUserByEmail(patch.email)) throw err('email_taken');
          u.email = patch.email;
          u.emailVerified = false;
        }
        if (patch.phone && patch.phone !== u.phone) {
          if (Object.values(this.state.users).some((x) => x.phone === patch.phone))
            throw err('phone_taken');
          u.phone = patch.phone;
          u.phoneVerified = false;
        }
        if (patch.firstName !== undefined) u.firstName = patch.firstName;
        if (patch.lastName !== undefined) u.lastName = patch.lastName;
        if (patch.dateOfBirth !== undefined) u.dateOfBirth = patch.dateOfBirth;
        if (patch.address) u.address = patch.address;
        if (patch.language) u.language = patch.language;
        if (patch.billing) u.billing = patch.billing;
        if (patch.notificationPrefs) Object.assign(u.notificationPrefs, patch.notificationPrefs);
        const at = toZonedIso(this.now(), 'Europe/Zurich');
        if (patch.consents?.marketing !== undefined)
          u.consents.marketing = { granted: patch.consents.marketing, at };
        if (patch.consents?.analytics !== undefined)
          u.consents.analytics = { granted: patch.consents.analytics, at };
        return this.toUser(u);
      },

      uploadPhoto: ({ contentType, dataBase64 }, ctx) => {
        const u = this.user(ctx);
        u.photoUrl = `data:${contentType};base64,${dataBase64}`;
        return this.toUser(u);
      },

      deleteAccount: (_i, ctx) => {
        const u = this.user(ctx);
        for (const b of this.activeBookingsOf(u.id)) {
          if (b.ownerUserId === u.id && Date.parse(b.start) > this.now().getTime())
            this.cancel(b, 'cancelled_by_user');
        }
        delete this.state.users[u.id];
        for (const [token, s] of Object.entries(this.state.sessions))
          if (s.userId === u.id) delete this.state.sessions[token];
        return { ok: true };
      },

      getLegalDocs: () => seedLegal,

      acceptDocuments: ({ documents }, ctx) => {
        const u = this.user(ctx);
        const at = toZonedIso(this.now(), 'Europe/Zurich');
        for (const d of documents) {
          const current = seedLegal.find((x) => x.id === d.id);
          if (!current || current.version !== d.version)
            throw err('validation_failed', `stale ${d.id}`);
          u.acceptedDocuments = u.acceptedDocuments.filter((a) => a.docId !== d.id);
          u.acceptedDocuments.push({ docId: d.id, version: d.version, acceptedAt: at });
        }
        return this.toUser(u);
      },

      startIdVerification: (_i, ctx) => {
        const u = this.user(ctx);
        const cfg = this.cfgFor(u.id);
        if (u.idv.status === 'approved' || u.idv.status === 'pending_review')
          throw err('idv_not_allowed');
        if (u.idv.attemptsUsed >= cfg.id.max_attempts) throw err('idv_attempts_exceeded');
        const sessionId = this.id('idv');
        u.idv.status = 'in_progress';
        u.idv.sessionId = sessionId;
        return {
          sessionId,
          provider: 'mock',
          sdkToken: `mock-sdk-${sessionId}`,
          expiresAt: toZonedIso(new Date(this.now().getTime() + 30 * MINUTE), 'Europe/Zurich'),
        };
      },

      getIdVerificationStatus: (_i, ctx) => this.toUser(this.user(ctx)).idVerification,

      listHubs: (_i, ctx) => {
        const u = ctx.userId ? this.state.users[ctx.userId] : undefined;
        return seedHubs.map((h): Hub => ({
          ...h,
          ...(h.status === 'open' ? { priceFrom: 2900 } : {}),
          ...(u ? { notifyOnOpen: u.notifyHubs.includes(h.id) } : {}),
        }));
      },

      getHub: ({ hubId }, ctx) => {
        const u = ctx.userId ? this.state.users[ctx.userId] : undefined;
        const h = this.hub(hubId);
        const detail: HubDetail = {
          ...h,
          ...(h.status === 'open' ? { priceFrom: 2900 } : {}),
          ...(u ? { notifyOnOpen: u.notifyHubs.includes(h.id) } : {}),
          studios: seedStudios.filter((s) => s.hubId === hubId).map((s) => this.studioSummary(s)),
        };
        return detail;
      },

      getStudio: ({ studioId }) => {
        const s = this.studio(studioId);
        const studio: Studio = {
          ...this.studioSummary(s),
          photos: s.photos,
          description: s.description,
          equipment: s.equipment.map((e) => ({ ...e, studioId: s.id })),
          rules: s.rules,
          priceRange: { min: 2900, max: 4100 + 500 * (s.maxOccupancy - 1) },
        };
        return studio;
      },

      setHubOpeningNotification: ({ hubId, enabled }, ctx) => {
        const u = this.user(ctx);
        this.hub(hubId);
        u.notifyHubs = u.notifyHubs.filter((x) => x !== hubId);
        if (enabled) u.notifyHubs.push(hubId);
        return { ...this.hub(hubId), notifyOnOpen: enabled };
      },

      getAvailability: ({ hubId, date, partySize: size }, ctx) => {
        const hub = this.hub(hubId);
        if (hub.status !== 'open') throw err('outside_booking_window', 'hub not open');
        const tz = hub.timezone;
        const cfg = this.cfgFor(ctx.userId, hubId);
        const now = this.now();
        const today = zonedDateString(now, tz);
        const bookableUntil = addDaysToDateString(today, cfg.booking.max_advance_days, tz);
        if (date < today || date > bookableUntil) throw err('outside_booking_window');
        const starts = slotStartsForDate(
          date,
          tz,
          cfg.hub.opening_hours,
          cfg.booking.slot_duration_min,
        );
        const studios = seedStudios
          .filter((s) => s.hubId === hubId)
          .map((s) => ({
            studioId: s.id,
            slots: starts.map((start): Slot => {
              const end = new Date(start.getTime() + cfg.booking.slot_duration_min * MINUTE);
              const base = {
                studioId: s.id,
                start: toZonedIso(start, tz),
                end: toZonedIso(end, tz),
              };
              const occupant = this.slotOccupant(s.id, start, { userId: ctx.userId });
              // TBD-11: a started slot stays bookable until late_booking_cutoff_min past the hour.
              const cutoff = start.getTime() + cfg.booking.late_booking_cutoff_min * MINUTE;
              const lead = start.getTime() - cfg.booking.min_lead_time_min * MINUTE;
              if (occupant === 'mine') return { ...base, state: 'booked', mine: true };
              if (
                now.getTime() >= cutoff ||
                (now.getTime() > lead &&
                  now.getTime() < start.getTime() &&
                  cfg.booking.min_lead_time_min > 0)
              )
                return { ...base, state: 'past' };
              if (s.status === 'maintenance') return { ...base, state: 'blocked' };
              if (occupant === 'taken') return { ...base, state: 'booked' };
              const p = slotPrice(start, tz, size);
              return {
                ...base,
                state: 'free',
                price: p.amount,
                ...(p.badge ? { badge: p.badge } : {}),
              };
            }),
          }));
        return { hubId, date, timezone: tz, partySize: size, bookableUntil, studios };
      },

      holdBooking: ({ studioId, start: startIso, slotCount, party }, ctx) => {
        const u = this.user(ctx);
        const s = this.studio(studioId);
        const hub = this.hub(s.hubId);
        const tz = hub.timezone;
        const cfg = this.cfgFor(u.id, hub.id);
        const now = this.now();
        const start = new Date(startIso);
        const end = new Date(start.getTime() + slotCount * cfg.booking.slot_duration_min * MINUTE);
        const size = partySize(party);

        if (party.kind === 'coached' && u.role !== 'coach')
          throw err('invalid_party', 'coach role required');
        const maxPeople =
          party.kind === 'coached'
            ? cfg.session.max_people_with_coach
            : cfg.session.max_people_without_coach;
        if (size > maxPeople || size > s.maxOccupancy) throw err('invalid_party');
        if (slotCount > cfg.booking.max_consecutive_slots)
          throw err('validation_failed', 'too many slots');
        if (start.getUTCMinutes() !== 0 || start.getUTCSeconds() !== 0)
          throw err('validation_failed', 'not aligned');
        if (s.status === 'maintenance') throw err('slot_taken');
        if (!withinOpeningHours(start, end, tz, cfg.hub.opening_hours))
          throw err('outside_booking_window');
        const today = zonedDateString(now, tz);
        const lastDay = addDaysToDateString(today, cfg.booking.max_advance_days, tz);
        const date = zonedDateString(start, tz);
        if (date > lastDay) throw err('outside_booking_window');
        if (now.getTime() >= start.getTime() + cfg.booking.late_booking_cutoff_min * MINUTE)
          throw err('outside_booking_window');
        for (let i = 0; i < slotCount; i++) {
          const occ = this.slotOccupant(studioId, new Date(start.getTime() + i * HOUR), {
            userId: u.id,
          });
          if (occ !== 'free') throw err('slot_taken');
        }
        const mine = this.activeBookingsOf(u.id);
        if (
          mine.some(
            (b) => Date.parse(b.start) < end.getTime() && Date.parse(b.end) > start.getTime(),
          )
        )
          throw err('overlapping_booking');
        if (mine.filter((b) => b.ownerUserId === u.id).length >= cfg.booking.max_active_bookings)
          throw err('max_active_bookings');

        for (const [id, h] of Object.entries(this.state.holds))
          if (h.userId === u.id) delete this.state.holds[id];
        const id = this.id('hold');
        const priceBd = priceBreakdown(start, slotCount, party, tz, cfg);
        const expiresAt = new Date(now.getTime() + cfg.booking.payment_hold_min * MINUTE);
        this.state.holds[id] = {
          id,
          userId: u.id,
          studioId,
          start: toZonedIso(start, tz),
          end: toZonedIso(end, tz),
          slotCount,
          party,
          priceBreakdown: priceBd,
          expiresAt: expiresAt.toISOString(),
        };
        const prevFree = this.slotOccupant(studioId, new Date(start.getTime() - HOUR)) === 'free';
        return {
          id,
          hub: this.hubRef(hub.id),
          studio: this.studioRef(studioId),
          start: toZonedIso(start, tz),
          end: toZonedIso(end, tz),
          slotCount,
          party,
          priceBreakdown: priceBd,
          expiresAt: toZonedIso(expiresAt, tz),
          policy: bookingPolicy(start, tz, cfg),
          access: accessWindow(start, end, tz, cfg, prevFree),
        };
      },

      confirmBooking: ({ holdId, paymentMethodId }, ctx) => {
        const u = this.user(ctx);
        const h = this.state.holds[holdId];
        if (!h || h.userId !== u.id || Date.parse(h.expiresAt) <= this.now().getTime())
          throw err('hold_expired');
        if (!this.toUser(u).readiness.bookingReady) throw err('not_booking_ready');
        if (!u.paymentMethods.some((m) => m.id === paymentMethodId))
          throw err('validation_failed', 'unknown payment method');
        const outcome = this.controls().paymentOutcome;
        if (outcome === 'decline') throw err('payment_declined', 'card_declined');
        if (outcome === 'require_3ds' && !h.authenticated) {
          if (h.authenticated === false) {
            delete h.authenticated;
            throw err('payment_declined', 'authentication_failed');
          }
          h.actionSecret = `pi_mock_${h.id}_secret`;
          return { status: 'requires_action', paymentClientSecret: h.actionSecret };
        }
        const s = this.studio(h.studioId);
        const bookingId = this.id('booking');
        const paymentId = this.charge(
          u,
          h.priceBreakdown.total,
          bookingId,
          { de: `Buchung ${s.name}`, en: `Booking ${s.name}` },
          paymentMethodId,
        );
        const owner: Participant = {
          id: this.id('participant'),
          userId: u.id,
          displayName: u.firstName ?? '',
          role: h.party.kind === 'coached' ? 'coach' : 'owner',
          inviteStatus: 'accepted',
          hasOwnCredential: true,
        };
        const b: MockBooking = {
          id: bookingId,
          hubId: s.hubId,
          studioId: s.id,
          ownerUserId: u.id,
          start: h.start,
          end: h.end,
          slotCount: h.slotCount,
          party: h.party,
          participants: [owner],
          status: 'confirmed',
          priceBreakdown: h.priceBreakdown,
          paymentId,
          createdAt: toZonedIso(this.now(), this.hub(s.hubId).timezone),
          ratedBy: [],
        };
        this.state.bookings[bookingId] = b;
        delete this.state.holds[holdId];
        return { status: 'confirmed', booking: this.toBooking(b, u.id) };
      },

      getRefundQuote: ({ bookingId }, ctx) => {
        const u = this.user(ctx);
        const b = this.ownedBooking(bookingId, u.id);
        if (b.status !== 'confirmed' || Date.parse(b.start) <= this.now().getTime())
          throw err('cancellation_not_allowed');
        const cfg = this.cfgFor(u.id, b.hubId);
        const { tier, pct } = refundTier(new Date(b.start), this.now(), cfg);
        const tz = this.hub(b.hubId).timezone;
        const nextBoundary =
          tier === 'full'
            ? bookingPolicy(new Date(b.start), tz, cfg).fullRefundUntil
            : tier === 'partial'
              ? bookingPolicy(new Date(b.start), tz, cfg).partialRefundUntil
              : b.start;
        return {
          bookingId,
          tier,
          refundPct: pct,
          amount: Math.round((b.priceBreakdown.total * pct) / 100),
          destination: cfg.cancel.refund_as,
          destinationLabel: this.paymentMethodLabel(u),
          validUntil: nextBoundary,
        };
      },

      cancelBooking: ({ bookingId }, ctx) => {
        const u = this.user(ctx);
        const b = this.ownedBooking(bookingId, u.id);
        if (b.status !== 'confirmed' || Date.parse(b.start) <= this.now().getTime())
          throw err('cancellation_not_allowed');
        const refund = this.cancel(b, 'cancelled_by_user');
        return { booking: this.toBooking(b, u.id), ...(refund ? { refund } : {}) };
      },

      listBookings: ({ scope }, ctx) => {
        const u = this.user(ctx);
        const now = this.now().getTime();
        const all = Object.values(this.state.bookings).filter((b) => this.visibleTo(b, u.id));
        const upcoming = (b: MockBooking) => b.status === 'confirmed' && Date.parse(b.end) > now;
        return all
          .filter((b) => (scope === 'upcoming' ? upcoming(b) : !upcoming(b)))
          .sort(
            (a, b) => (scope === 'upcoming' ? 1 : -1) * (Date.parse(a.start) - Date.parse(b.start)),
          )
          .map((b) => this.toBooking(b, u.id));
      },

      getBooking: ({ bookingId }, ctx) => {
        const u = this.user(ctx);
        return this.toBooking(this.booking(bookingId, u.id), u.id);
      },

      inviteParticipant: ({ bookingId, contact }, ctx) => {
        const u = this.user(ctx);
        const b = this.ownedBooking(bookingId, u.id);
        if (b.status !== 'confirmed' || Date.parse(b.end) <= this.now().getTime())
          throw err('forbidden');
        const active = b.participants.filter(
          (p) => !['declined', 'left', 'expired'].includes(p.inviteStatus),
        );
        if (active.length >= partySize(b.party)) throw err('party_full');
        const role = b.party.kind === 'coached' ? 'client' : 'guest';
        const pid = this.id('participant');
        if (contact.kind === 'name_only') {
          if (b.party.kind !== 'coached')
            throw err('validation_failed', 'name-only is for coach clients');
          const p: Participant = {
            id: pid,
            displayName: contact.firstName,
            role: 'client',
            inviteStatus: 'accepted',
            hasOwnCredential: false,
          };
          b.participants.push(p);
          return { participant: p };
        }
        const invitee =
          contact.kind === 'email'
            ? this.findUserByEmail(contact.email)
            : contact.kind === 'phone'
              ? Object.values(this.state.users).find((x) => x.phone === contact.phone)
              : undefined;
        const p: Participant = {
          id: pid,
          displayName:
            invitee?.firstName ??
            (contact.kind === 'email'
              ? contact.email
              : contact.kind === 'phone'
                ? contact.phone
                : ''),
          ...(contact.kind === 'email' ? { invitedEmail: contact.email } : {}),
          ...(contact.kind === 'phone' ? { invitedPhone: contact.phone } : {}),
          role,
          inviteStatus: 'invited',
          hasOwnCredential: true,
        };
        b.participants.push(p);
        const inviteId = this.id('invite');
        this.state.invites[inviteId] = {
          id: inviteId,
          bookingId,
          participantId: pid,
          inviterUserId: u.id,
          expiresAt: b.start,
        };
        return { participant: p, shareUrl: `https://gymhub.studio/i/${inviteId}` };
      },

      removeParticipant: ({ bookingId, participantId }, ctx) => {
        const u = this.user(ctx);
        const b = this.ownedBooking(bookingId, u.id);
        const p = b.participants.find((x) => x.id === participantId);
        if (!p) throw err('not_found');
        if (p.userId === u.id) throw err('forbidden');
        b.participants = b.participants.filter((x) => x.id !== participantId);
        return this.toBooking(b, u.id);
      },

      leaveBooking: ({ bookingId }, ctx) => {
        const u = this.user(ctx);
        const b = this.booking(bookingId, u.id);
        if (b.ownerUserId === u.id) throw err('forbidden');
        const p = b.participants.find((x) => x.userId === u.id);
        if (p) p.inviteStatus = 'left';
        return { ok: true };
      },

      getInvite: ({ inviteId }) => {
        const inv = this.toInvite(inviteId);
        if (inv.status === 'expired') throw err('invite_expired');
        return inv;
      },

      respondToInvite: ({ inviteId, accept }, ctx) => {
        const u = this.user(ctx);
        const inv = this.state.invites[inviteId];
        const b = inv ? this.state.bookings[inv.bookingId] : undefined;
        const p = b?.participants.find((x) => x.id === inv?.participantId);
        if (!inv || !b || !p) throw err('not_found');
        if (this.now().getTime() >= Date.parse(b.start) || b.status !== 'confirmed')
          throw err('invite_expired');
        if (accept) {
          const cfg = this.cfgFor(b.ownerUserId, b.hubId);
          if (
            p.role === 'guest' &&
            cfg.session.partner_requires_verified_account &&
            u.idv.status !== 'approved'
          )
            throw err('partner_not_verified');
          const overlaps = this.activeBookingsOf(u.id).some(
            (x) =>
              x.id !== b.id &&
              Date.parse(x.start) < Date.parse(b.end) &&
              Date.parse(x.end) > Date.parse(b.start),
          );
          if (overlaps) throw err('overlapping_booking');
          p.userId = u.id;
          p.displayName = u.firstName ?? p.displayName;
          p.inviteStatus = 'accepted';
        } else {
          p.inviteStatus = 'declined';
        }
        return this.toInvite(inviteId);
      },

      getExtensionOffer: ({ bookingId }, ctx) => {
        const u = this.user(ctx);
        const b = this.booking(bookingId, u.id);
        return this.extensionOffer(b, u.id);
      },

      extendBooking: ({ bookingId, paymentMethodId }, ctx) => {
        const u = this.user(ctx);
        const b = this.ownedBooking(bookingId, u.id);
        const offer = this.extensionOffer(b, u.id);
        if (!offer.available) throw err('extension_unavailable', offer.reason);
        this.assertPaymentSucceeds();
        this.charge(
          u,
          offer.price.total,
          b.id,
          { de: 'Verlängerung', en: 'Extension' },
          paymentMethodId,
        );
        b.end = offer.newEnd;
        b.slotCount += offer.extraSlots;
        b.priceBreakdown = {
          ...b.priceBreakdown,
          lines: [...b.priceBreakdown.lines, ...offer.price.lines],
          total: b.priceBreakdown.total + offer.price.total,
          vatAmount: b.priceBreakdown.vatAmount + offer.price.vatAmount,
        };
        return this.toBooking(b, u.id);
      },

      getAccessCredential: ({ bookingId }, ctx) => {
        const u = this.user(ctx);
        const b = this.booking(bookingId, u.id);
        if (b.status !== 'confirmed') throw err('access_not_available');
        const p = b.participants.find((x) => x.userId === u.id);
        if (!p || !p.hasOwnCredential) throw err('access_not_available');
        const view = this.toBooking(b, u.id);
        return {
          bookingId,
          participantId: p.id,
          kind: 'code',
          code: doorCode(b.id, p.id),
          validFrom: view.access.hubFrom,
          validUntil: view.access.hubUntil,
          doors: [
            { door: 'hub', validFrom: view.access.hubFrom, validUntil: view.access.hubUntil },
            {
              door: 'studio',
              validFrom: view.access.studioFrom,
              validUntil: view.access.studioUntil,
            },
          ],
          instructions: this.hub(b.hubId).accessInstructions,
          supportsRemoteUnlock: true,
        };
      },

      remoteUnlock: ({ bookingId, door }, ctx) => {
        const u = this.user(ctx);
        const b = this.booking(bookingId, u.id);
        const a = this.toBooking(b, u.id).access;
        const [from, until] =
          door === 'hub' ? [a.hubFrom, a.hubUntil] : [a.studioFrom, a.studioUntil];
        const now = this.now();
        if (
          b.status !== 'confirmed' ||
          now.getTime() < Date.parse(from) ||
          now.getTime() > Date.parse(until)
        )
          throw err('access_not_available');
        return { opened: true, at: toZonedIso(now, this.hub(b.hubId).timezone) };
      },

      listPaymentMethods: (_i, ctx) => this.user(ctx).paymentMethods,

      createSetupIntent: (_i, ctx) => {
        const u = this.user(ctx);
        const secret = `seti_mock_${this.id('seti')}_secret`;
        this.state.setupIntents[secret] = u.id;
        return { clientSecret: secret };
      },

      removePaymentMethod: ({ paymentMethodId }, ctx) => {
        const u = this.user(ctx);
        const m = u.paymentMethods.find((x) => x.id === paymentMethodId);
        if (!m) throw err('not_found');
        const cards = u.paymentMethods.filter((x) => x.type === 'card');
        const hasUpcoming = this.activeBookingsOf(u.id).some((b) => b.ownerUserId === u.id);
        if (m.type === 'card' && cards.length === 1 && hasUpcoming)
          throw err('last_payment_method_required');
        u.paymentMethods = u.paymentMethods.filter((x) => x.id !== paymentMethodId);
        if (m.isDefault && u.paymentMethods[0]) u.paymentMethods[0].isDefault = true;
        return u.paymentMethods;
      },

      setDefaultPaymentMethod: ({ paymentMethodId }, ctx) => {
        const u = this.user(ctx);
        if (!u.paymentMethods.some((x) => x.id === paymentMethodId)) throw err('not_found');
        u.paymentMethods = u.paymentMethods.map((x) => ({
          ...x,
          isDefault: x.id === paymentMethodId,
        }));
        return u.paymentMethods;
      },

      listPayments: (_i, ctx) => {
        const u = this.user(ctx);
        return this.state.payments
          .filter((p) => p.userId === u.id)
          .sort((a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt))
          .map(({ userId: _u, ...p }) => p);
      },

      reportIssue: (input, ctx) => {
        const u = this.user(ctx);
        const id = this.id('issue');
        this.state.records.issues.push({
          id,
          userId: u.id,
          ...input,
          photos: input.photos?.length ?? 0,
        });
        return { id };
      },

      submitFeedback: (input, ctx) => {
        const u = this.user(ctx);
        const id = this.id('feedback');
        this.state.records.feedback.push({
          id,
          userId: u.id,
          ...input,
          screenshot: !!input.screenshot,
        });
        return { id };
      },

      rateSession: ({ bookingId, stars }, ctx) => {
        const u = this.user(ctx);
        const b = this.booking(bookingId, u.id);
        if (!b.ratedBy.includes(u.id)) b.ratedBy.push(u.id);
        if (stars >= 4) u.highRatings += 1;
        // HELP-06: ask for a store review after the 3rd session rated 4+.
        return { promptStoreReview: stars >= 4 && u.highRatings === 3 };
      },

      reportLostItem: (input, ctx) => {
        const u = this.user(ctx);
        const id = this.id('lost');
        this.state.records.lostItems.push({ id, userId: u.id, ...input });
        return { id };
      },

      logEmergency: (input, ctx) => {
        const id = this.id('emergency');
        this.state.records.emergencies.push({ id, userId: ctx.userId, ...input });
        return { id };
      },

      getFaq: ({ lang }) => ({
        language: lang,
        categories: seedFaq.map((c) => ({
          id: c.id,
          title: c.title[lang],
          items: c.items.map((i) => ({
            id: i.id,
            question: i.question[lang],
            answer: i.answer[lang],
          })),
        })),
      }),

      applyForCoach: (input, ctx) => {
        const u = this.user(ctx);
        u.coachApplication = {
          status: 'pending',
          decideAt: new Date(this.now().getTime() + MOCK_DELAYS.coachApprovalMs).toISOString(),
        };
        u.billing = {
          ...u.billing,
          companyName: input.businessName,
          ...(input.uid ? { uid: input.uid } : {}),
        };
        return this.toUser(u);
      },

      registerPushToken: ({ token, platform }, ctx) => {
        const u = this.user(ctx);
        this.state.records.pushTokens = this.state.records.pushTokens.filter(
          (t) => t.token !== token,
        );
        this.state.records.pushTokens.push({ userId: u.id, token, platform });
        return { ok: true };
      },
    };
  }

  /** EXT-01: next slot in the same studio free, inside opening hours and max duration. */
  private extensionOffer(b: MockBooking, userId: string): OpOutput<'getExtensionOffer'> {
    const cfg = this.cfgFor(b.ownerUserId, b.hubId);
    const tz = this.hub(b.hubId).timezone;
    const now = this.now().getTime();
    const end = Date.parse(b.end);
    const no = (
      reason: 'next_slot_taken' | 'closing_time' | 'max_duration' | 'too_early' | 'ended',
    ) => ({ available: false as const, bookingId: b.id, reason });
    if (b.status !== 'confirmed' || now >= end) return no('ended');
    if (now < end - cfg.extend.offer_before_end_min * MINUTE) return no('too_early');
    if (b.slotCount + 1 > cfg.booking.max_consecutive_slots) return no('max_duration');
    const nextEnd = new Date(end + HOUR);
    if (!withinOpeningHours(new Date(end), nextEnd, tz, cfg.hub.opening_hours))
      return no('closing_time');
    if (this.slotOccupant(b.studioId, new Date(end), { userId }) !== 'free')
      return no('next_slot_taken');
    return {
      available: true,
      bookingId: b.id,
      extraSlots: cfg.extend.max_extra_slots,
      newEnd: toZonedIso(nextEnd, tz),
      price: priceBreakdown(new Date(end), 1, b.party, tz, cfg),
    };
  }
}

// ── Seed ────────────────────────────────────────────────────────────────

export function buildSeed(now: Date): MockState {
  const state: MockState = {
    schema: 1,
    seededAt: now.toISOString(),
    seq: 100,
    users: {},
    bookings: {},
    holds: {},
    invites: {},
    challenges: {},
    sessions: {},
    payments: [],
    setupIntents: {},
    records: { issues: [], feedback: [], lostItems: [], emergencies: [], pushTokens: [] },
  };
  const createdAt = toZonedIso(new Date(now.getTime() - 60 * 24 * HOUR), 'Europe/Zurich');
  for (const s of seedUsers) {
    state.users[s.id] = {
      id: s.id,
      role: s.role,
      coachApplication: { status: s.role === 'coach' ? 'approved' : 'none' },
      level: s.level,
      seedHours: s.seedHours,
      firstName: s.firstName,
      lastName: s.lastName,
      email: s.email,
      emailVerified: s.emailVerified,
      phone: s.phone,
      phoneVerified: s.phoneVerified,
      address: s.address,
      dateOfBirth: s.dateOfBirth,
      language: s.language,
      idv: {
        status: s.idStatus,
        attemptsUsed: s.idAttemptsUsed,
        ...(s.idRejectionReason ? { rejectionReason: s.idRejectionReason } : {}),
      },
      acceptedDocuments: s.acceptAllDocuments
        ? seedLegal
            .filter((d) => d.requiresAcceptance)
            .map((d) => ({ docId: d.id, version: d.version, acceptedAt: createdAt }))
        : [],
      consents: { marketing: { granted: false }, analytics: { granted: false } },
      notificationPrefs: { reminders: true, extensionOffers: true, marketing: false },
      billing: s.billing,
      paymentMethods: s.cards.map((c, i) => ({
        id: `pm-${s.id}-${i}`,
        type: 'card' as const,
        ...c,
        isDefault: i === 0,
      })),
      notifyHubs: [],
      highRatings: 0,
      createdAt,
    };
  }

  // Seed bookings relative to "now" so the demo always has something upcoming.
  const backend = new MockBackend(
    () => now,
    () => ({
      idvOutcome: 'approve',
      paymentOutcome: 'succeed',
      maintenance: false,
      forceUpdate: false,
    }),
    state,
  );
  const tz = 'Europe/Zurich';
  const today = zonedDateString(now, tz);
  const add = (
    userId: string,
    studioId: string,
    dayOffset: number,
    hours: number[],
    party: MockBooking['party'],
    extra: Participant[] = [],
  ) => {
    const date = addDaysToDateString(today, dayOffset, tz);
    const hour = hours.find(
      (h) => !isPrebooked(studioId, zonedInstant(date, `${String(h).padStart(2, '0')}:00`, tz)),
    );
    if (hour === undefined) return;
    const start = zonedInstant(date, `${String(hour).padStart(2, '0')}:00`, tz);
    const end = new Date(start.getTime() + HOUR);
    const u = state.users[userId]!;
    const cfg = backend.cfgFor(userId, 'hub-zurich');
    const id = `booking-seed-${Object.keys(state.bookings).length + 1}`;
    const pb = priceBreakdown(start, 1, party, tz, cfg);
    const payId = `pay-seed-${id}`;
    state.payments.push({
      id: payId,
      userId,
      kind: 'payment',
      bookingId: id,
      amount: pb.total,
      currency: 'CHF',
      methodLabel: `${(u.paymentMethods[0]?.brand ?? '').toUpperCase()} •••• ${u.paymentMethods[0]?.last4 ?? ''}`,
      status: 'succeeded',
      description: { de: 'Buchung', en: 'Booking' },
      createdAt: toZonedIso(new Date(start.getTime() - 3 * 24 * HOUR), tz),
      receiptUrl: `https://gymhub.studio/receipts/${payId}.pdf`,
    });
    state.bookings[id] = {
      id,
      hubId: 'hub-zurich',
      studioId,
      ownerUserId: userId,
      start: toZonedIso(start, tz),
      end: toZonedIso(end, tz),
      slotCount: 1,
      party,
      participants: [
        {
          id: `participant-${id}-owner`,
          userId,
          displayName: u.firstName ?? '',
          role: party.kind === 'coached' ? 'coach' : 'owner',
          inviteStatus: 'accepted',
          hasOwnCredential: true,
        },
        ...extra,
      ],
      status: 'confirmed',
      priceBreakdown: pb,
      paymentId: payId,
      createdAt: toZonedIso(new Date(start.getTime() - 3 * 24 * HOUR), tz),
      ratedBy: [],
    };
  };

  add('user-anna', 'studio-dark-1', 1, [18, 19, 17, 20], { kind: 'solo' });
  add('user-anna', 'studio-light-2', 5, [7, 8, 9], { kind: 'solo' });
  add('user-anna', 'studio-light-2', -3, [7, 8, 9], { kind: 'solo' });
  add('user-marco', 'studio-light-1', 2, [7, 8, 6], { kind: 'coached', clients: 1 }, [
    {
      id: 'participant-seed-sara',
      displayName: 'Sara',
      role: 'client',
      inviteStatus: 'accepted',
      hasOwnCredential: false,
    },
  ]);
  add('user-marco', 'studio-dark-2', 4, [12, 13, 11], { kind: 'solo' });
  add('user-review', 'studio-dark-2', 1, [10, 11, 9], { kind: 'solo' });
  return state;
}
