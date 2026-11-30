import { z } from 'zod';
import { Address, Geo, Id, LocalizedText, Photo, Rappen, WeeklyHours } from '../common';

// Section 3: Hub, Studio, EquipmentItem. Section 7.2 / 7.3.

export const HubStatus = z.enum(['open', 'coming_soon', 'closed']);

export const Amenity = z.enum([
  'shower',
  'toilet',
  'waiting_room',
  'lockers', // TBD-22
  'towels', // TBD-22
  'water',
  'lounge', // TBD-22
]);

export const StudioType = z.enum(['light', 'dark']);
export type StudioType = z.infer<typeof StudioType>;

export const StudioStatus = z.enum(['active', 'maintenance']);

export const EquipmentCategory = z.enum([
  'racks_benches',
  'free_weights',
  'cardio',
  'pilates_yoga',
  'accessories',
]);

export const EquipmentItem = z.object({
  id: Id,
  studioId: Id,
  category: EquipmentCategory,
  name: LocalizedText,
  brand: z.string().optional(),
  quantity: z.int().positive(),
  /** e.g. "5–40 kg, pairs, 2.5 kg steps" (STU-02). */
  spec: LocalizedText.optional(),
  photo: Photo.optional(),
});
export type EquipmentItem = z.infer<typeof EquipmentItem>;

/** Price range shown as "from CHF X/h" (HUB-03, STU-01). Display only; never computed by the app. */
export const PriceRange = z.object({ min: Rappen, max: Rappen });

/** Studio card as listed on a hub page (HUB-03). */
export const StudioSummary = z.object({
  id: Id,
  hubId: Id,
  name: z.string(),
  type: StudioType,
  sizeM2: z.number().positive(),
  maxOccupancy: z.int().positive(),
  photo: Photo.optional(),
  status: StudioStatus,
  priceFrom: Rappen,
  /** Equipment tags for filtering (STU-03), e.g. "reformer", "rack". */
  tags: z.array(z.string()),
});
export type StudioSummary = z.infer<typeof StudioSummary>;

export const Studio = StudioSummary.extend({
  photos: z.array(Photo),
  description: LocalizedText,
  equipment: z.array(EquipmentItem),
  /** Studio-specific rules, e.g. "no dropping weights overhead" (STU-01). */
  rules: z.array(LocalizedText),
  priceRange: PriceRange,
  /** STU-04: shown when status = maintenance. */
  maintenanceNotice: LocalizedText.optional(),
});
export type Studio = z.infer<typeof Studio>;

export const Hub = z.object({
  id: Id,
  slug: z.string(),
  name: z.string(),
  address: Address,
  geo: Geo,
  /** IANA timezone; all hub times are shown in it (NFR-07). */
  timezone: z.string(),
  openingHours: WeeklyHours,
  photos: z.array(Photo),
  description: LocalizedText,
  sharedAmenities: z.array(Amenity),
  accessInstructions: LocalizedText,
  /** Public transport and parking notes (HUB-03). */
  transportNotes: LocalizedText.optional(),
  status: HubStatus,
  priceFrom: Rappen.optional(),
  /** HUB-02: the current user asked to be notified when a coming_soon hub opens. */
  notifyOnOpen: z.boolean().optional(),
});
export type Hub = z.infer<typeof Hub>;

export const HubDetail = Hub.extend({
  studios: z.array(StudioSummary),
});
export type HubDetail = z.infer<typeof HubDetail>;

/** Lightweight references embedded in bookings to avoid extra round-trips. */
export const HubRef = z.object({
  id: Id,
  name: z.string(),
  timezone: z.string(),
  address: Address,
});
export const StudioRef = z.object({ id: Id, name: z.string(), type: StudioType });
