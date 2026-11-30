import type {
  AcceptedDocument,
  Address,
  BillingDetails,
  Booking,
  Hub,
  IdVerificationStatus,
  LegalDoc,
  Level,
  Participant,
  Party,
  Payment,
  PaymentMethod,
  PriceBreakdown,
  StudioType,
  UserRole,
} from '@gymhub/contract';
import faqJson from './seed/faq.json';
import hubsJson from './seed/hubs.json';
import legalJson from './seed/legal.json';
import studiosJson from './seed/studios.json';
import usersJson from './seed/users.json';

// In-memory state of the mock backend. Serialisable (persisted to AsyncStorage) so demo
// bookings survive an app restart. "Reset demo data" in the dev menu rebuilds it from seed.

export interface MockUser {
  id: string;
  role: UserRole;
  coachApplication: { status: 'none' | 'pending' | 'approved' | 'rejected'; decideAt?: string };
  level: Level;
  /** Hours booked before the seed date, for level progress. */
  seedHours: number;
  firstName?: string;
  lastName?: string;
  email?: string;
  emailVerified: boolean;
  phone?: string;
  phoneVerified: boolean;
  /** Mock: the phone is auto-verified at this time (simulates SMS auto-retrieval). */
  phoneAutoVerifyAt?: string;
  address?: Address;
  dateOfBirth?: string;
  photoUrl?: string;
  language: 'de' | 'en';
  idv: {
    status: IdVerificationStatus;
    attemptsUsed: number;
    rejectionReason?: 'blurry' | 'expired' | 'mismatch' | 'underage' | 'duplicate' | 'other';
    /** pending_review resolves at this time. */
    decideAt?: string;
    pendingOutcome?: 'approve' | 'reject';
    sessionId?: string;
    decidedAt?: string;
  };
  acceptedDocuments: AcceptedDocument[];
  consents: {
    marketing: { granted: boolean; at?: string };
    analytics: { granted: boolean; at?: string };
  };
  notificationPrefs: { reminders: boolean; extensionOffers: boolean; marketing: boolean };
  billing?: BillingDetails;
  paymentMethods: PaymentMethod[];
  notifyHubs: string[];
  highRatings: number;
  createdAt: string;
}

export interface MockBooking {
  id: string;
  hubId: string;
  studioId: string;
  ownerUserId: string;
  start: string;
  end: string;
  slotCount: number;
  party: Party;
  participants: Participant[];
  /** Stored status; time-based states (in_progress, completed) are derived from the clock. */
  status: Extract<Booking['status'], 'confirmed' | 'cancelled_by_user' | 'cancelled_by_gymhub'>;
  priceBreakdown: PriceBreakdown;
  paymentId?: string;
  createdAt: string;
  cancelledAt?: string;
  ratedBy: string[];
}

export interface MockHold {
  id: string;
  userId: string;
  studioId: string;
  start: string;
  end: string;
  slotCount: number;
  party: Party;
  priceBreakdown: PriceBreakdown;
  expiresAt: string;
  /** 3-D Secure simulation. */
  actionSecret?: string;
  authenticated?: boolean;
}

export interface MockInvite {
  id: string;
  bookingId: string;
  participantId: string;
  inviterUserId: string;
  expiresAt: string;
}

export interface MockChallenge {
  id: string;
  channel: 'email' | 'sms';
  email?: string;
  userId?: string;
  code: string;
  expiresAt: string;
  attempts: number;
}

export interface MockSession {
  userId: string;
  refreshToken: string;
  expiresAt: string;
}

export interface MockState {
  schema: 1;
  seededAt: string;
  seq: number;
  users: Record<string, MockUser>;
  bookings: Record<string, MockBooking>;
  holds: Record<string, MockHold>;
  invites: Record<string, MockInvite>;
  challenges: Record<string, MockChallenge>;
  sessions: Record<string, MockSession>;
  payments: (Payment & { userId: string })[];
  setupIntents: Record<string, string>;
  records: {
    issues: unknown[];
    feedback: unknown[];
    lostItems: unknown[];
    emergencies: unknown[];
    pushTokens: { userId: string; token: string; platform: string }[];
  };
}

// ── Static catalogue (read-only) ───────────────────────────────────────

export interface SeedStudio {
  id: string;
  hubId: string;
  name: string;
  type: StudioType;
  sizeM2: number;
  maxOccupancy: number;
  status: 'active' | 'maintenance';
  tags: string[];
  photos: [];
  description: { de: string; en: string };
  rules: { de: string; en: string }[];
  equipment: {
    id: string;
    category: 'racks_benches' | 'free_weights' | 'cardio' | 'pilates_yoga' | 'accessories';
    name: { de: string; en: string };
    quantity: number;
    spec?: { de: string; en: string };
  }[];
}

export const seedHubs = hubsJson as unknown as Omit<Hub, 'priceFrom' | 'notifyOnOpen'>[];
export const seedStudios = studiosJson as SeedStudio[];
export const seedLegal = legalJson as LegalDoc[];
export const seedFaq = faqJson as {
  id: string;
  title: { de: string; en: string };
  items: { id: string; question: { de: string; en: string }; answer: { de: string; en: string } }[];
}[];

export interface SeedUser {
  id: string;
  label: string;
  role: UserRole;
  level: Level;
  firstName?: string;
  lastName?: string;
  email: string;
  emailVerified: boolean;
  phone?: string;
  phoneVerified: boolean;
  address?: Address;
  dateOfBirth?: string;
  language: 'de' | 'en';
  idStatus: IdVerificationStatus;
  idRejectionReason?: 'blurry';
  idAttemptsUsed: number;
  acceptAllDocuments: boolean;
  cards: { brand: string; last4: string; expMonth: number; expYear: number }[];
  billing?: BillingDetails;
  seedHours: number;
}

export const seedUsers = usersJson as SeedUser[];
