// Placeholder design tokens until the brand assets arrive (TBD-92: brand decided; visual
// identity pending). Premium, calm, photo-led (section 10). Change values here, not in screens.

export const colors = {
  background: '#F7F6F3',
  surface: '#FFFFFF',
  text: '#17171A',
  textMuted: '#6B6B73',
  border: '#E4E2DD',
  primary: '#17171A',
  onPrimary: '#FFFFFF',
  accent: '#B8860B',
  danger: '#C62828',
  onDanger: '#FFFFFF',
  success: '#2E7D32',
  warningBg: '#FFF4E0',
  dev: '#6A1B9A',
  onDev: '#FFFFFF',
} as const;

export const spacing = { xs: 4, sm: 8, md: 16, lg: 24, xl: 32 } as const;

export const radius = { sm: 6, md: 12, lg: 20, pill: 999 } as const;

/** Font sizes scale with the OS text size (dynamic type, NFR-05); never set allowFontScaling=false. */
export const type = {
  title: { fontSize: 28, fontWeight: '700' as const },
  heading: { fontSize: 20, fontWeight: '600' as const },
  body: { fontSize: 16 },
  small: { fontSize: 13 },
} as const;

/** NFR-05: minimum 44 pt touch targets. */
export const minTouch = 44;
