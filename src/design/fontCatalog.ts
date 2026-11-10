export type FontCategory =
  | 'script'
  | 'cursive'
  | 'sans'
  | 'geometric'
  | 'bold'
  | 'retro'
  | 'industrial'
  | 'minimal'
  | 'handwritten'
  | 'display'
  | 'monoline';

export interface FontEntry {
  id: string;
  name: string;
  category: FontCategory;
  /** jsDelivr Fontsource TTF (OFL / Apache / SIL). */
  url: string;
  license: 'OFL' | 'Apache-2.0' | 'built-in';
  note: string;
  neonSuitability: 'excellent' | 'good' | 'caution';
  monoline?: boolean;
}

/** Curated open-licensed fonts suited to physical NeonFlex lettering. */
export const FONT_CATALOG: FontEntry[] = [
  // Monoline / built-in stroke fonts (continuous NeonFlex paths)
  { id: 'mono-block', name: 'Neonmatik Block', category: 'monoline', url: '', license: 'built-in', note: 'Single-stroke block capitals for continuous tubes.', neonSuitability: 'excellent', monoline: true },
  { id: 'mono-rounded', name: 'Neonmatik Rounded', category: 'monoline', url: '', license: 'built-in', note: 'Softer single-stroke capitals.', neonSuitability: 'excellent', monoline: true },
  { id: 'mono-condensed', name: 'Neonmatik Condensed', category: 'monoline', url: '', license: 'built-in', note: 'Narrow single-stroke for longer words.', neonSuitability: 'excellent', monoline: true },

  // Elegant script
  { id: 'great-vibes', name: 'Great Vibes', category: 'script', url: 'https://cdn.jsdelivr.net/fontsource/fonts/great-vibes@5.2.5/latin-400-normal.ttf', license: 'OFL', note: 'Formal script; prefer outline mode or large letter height.', neonSuitability: 'good' },
  { id: 'dancing-script', name: 'Dancing Script', category: 'script', url: 'https://cdn.jsdelivr.net/fontsource/fonts/dancing-script@5.2.5/latin-400-normal.ttf', license: 'OFL', note: 'Connected script with readable neon curves.', neonSuitability: 'good' },
  { id: 'pacifico', name: 'Pacifico', category: 'script', url: 'https://cdn.jsdelivr.net/fontsource/fonts/pacifico@5.2.5/latin-400-normal.ttf', license: 'OFL', note: 'Brush script; watch tight joins.', neonSuitability: 'caution' },
  { id: 'allura', name: 'Allura', category: 'script', url: 'https://cdn.jsdelivr.net/fontsource/fonts/allura@5.2.5/latin-400-normal.ttf', license: 'OFL', note: 'Elegant formal script; keep height large for NeonFlex bends.', neonSuitability: 'caution' },

  // Connected cursive
  { id: 'caveat', name: 'Caveat', category: 'cursive', url: 'https://cdn.jsdelivr.net/fontsource/fonts/caveat@5.2.5/latin-400-normal.ttf', license: 'OFL', note: 'Casual connected handwriting.', neonSuitability: 'good' },
  { id: 'satisfy', name: 'Satisfy', category: 'cursive', url: 'https://cdn.jsdelivr.net/fontsource/fonts/satisfy@5.2.5/latin-400-normal.ttf', license: 'OFL', note: 'Loose cursive display.', neonSuitability: 'caution' },
  { id: 'kalam', name: 'Kalam', category: 'cursive', url: 'https://cdn.jsdelivr.net/fontsource/fonts/kalam@5.2.5/latin-400-normal.ttf', license: 'OFL', note: 'Soft connected hand; good starting cursive for large signs.', neonSuitability: 'good' },

  // Modern sans
  { id: 'inter', name: 'Inter', category: 'sans', url: 'https://cdn.jsdelivr.net/fontsource/fonts/inter@5.2.5/latin-400-normal.ttf', license: 'OFL', note: 'Clean sans for outline channels.', neonSuitability: 'good' },
  { id: 'dm-sans', name: 'DM Sans', category: 'sans', url: 'https://cdn.jsdelivr.net/fontsource/fonts/dm-sans@5.2.5/latin-400-normal.ttf', license: 'OFL', note: 'Geometric-leaning sans.', neonSuitability: 'good' },
  { id: 'manrope', name: 'Manrope', category: 'sans', url: 'https://cdn.jsdelivr.net/fontsource/fonts/manrope@5.2.5/latin-400-normal.ttf', license: 'OFL', note: 'Modern rounded sans.', neonSuitability: 'good' },

  // Geometric
  { id: 'space-grotesk', name: 'Space Grotesk', category: 'geometric', url: 'https://cdn.jsdelivr.net/fontsource/fonts/space-grotesk@5.2.5/latin-400-normal.ttf', license: 'OFL', note: 'Technical geometric sans.', neonSuitability: 'good' },
  { id: 'outfit', name: 'Outfit', category: 'geometric', url: 'https://cdn.jsdelivr.net/fontsource/fonts/outfit@5.2.5/latin-400-normal.ttf', license: 'OFL', note: 'Soft geometric display.', neonSuitability: 'good' },
  { id: 'syne', name: 'Syne', category: 'geometric', url: 'https://cdn.jsdelivr.net/fontsource/fonts/syne@5.2.5/latin-400-normal.ttf', license: 'OFL', note: 'Contemporary geometric display.', neonSuitability: 'good' },

  // Bold / heavy
  { id: 'anton', name: 'Anton', category: 'bold', url: 'https://cdn.jsdelivr.net/fontsource/fonts/anton@5.2.5/latin-400-normal.ttf', license: 'OFL', note: 'Heavy condensed; outline neon works well at large size.', neonSuitability: 'good' },
  { id: 'bebas-neue', name: 'Bebas Neue', category: 'bold', url: 'https://cdn.jsdelivr.net/fontsource/fonts/bebas-neue@5.2.5/latin-400-normal.ttf', license: 'OFL', note: 'Tall display sans for storefronts.', neonSuitability: 'good' },
  { id: 'oswald', name: 'Oswald', category: 'bold', url: 'https://cdn.jsdelivr.net/fontsource/fonts/oswald@5.2.5/latin-500-normal.ttf', license: 'OFL', note: 'Condensed industrial display.', neonSuitability: 'good' },

  // Retro / vintage
  { id: 'abril-fatface', name: 'Abril Fatface', category: 'retro', url: 'https://cdn.jsdelivr.net/fontsource/fonts/abril-fatface@5.2.5/latin-400-normal.ttf', license: 'OFL', note: 'Didone display; keep size large for thin serifs.', neonSuitability: 'caution' },
  { id: 'playfair', name: 'Playfair Display', category: 'retro', url: 'https://cdn.jsdelivr.net/fontsource/fonts/playfair-display@5.2.5/latin-400-normal.ttf', license: 'OFL', note: 'Elegant high-contrast serif.', neonSuitability: 'caution' },

  // Industrial
  { id: 'roboto-condensed', name: 'Roboto Condensed', category: 'industrial', url: 'https://cdn.jsdelivr.net/fontsource/fonts/roboto-condensed@5.2.5/latin-400-normal.ttf', license: 'Apache-2.0', note: 'Workshop-style condensed sans.', neonSuitability: 'excellent' },
  { id: 'teko', name: 'Teko', category: 'industrial', url: 'https://cdn.jsdelivr.net/fontsource/fonts/teko@5.2.5/latin-400-normal.ttf', license: 'OFL', note: 'Square industrial display.', neonSuitability: 'excellent' },

  // Minimal
  { id: 'jost', name: 'Jost', category: 'minimal', url: 'https://cdn.jsdelivr.net/fontsource/fonts/jost@5.2.5/latin-400-normal.ttf', license: 'OFL', note: 'Futura-like minimal geometric.', neonSuitability: 'excellent' },
  { id: 'work-sans', name: 'Work Sans', category: 'minimal', url: 'https://cdn.jsdelivr.net/fontsource/fonts/work-sans@5.2.5/latin-400-normal.ttf', license: 'OFL', note: 'Quiet sans for clean signs.', neonSuitability: 'excellent' },

  // Handwritten
  { id: 'indie-flower', name: 'Indie Flower', category: 'handwritten', url: 'https://cdn.jsdelivr.net/fontsource/fonts/indie-flower@5.2.5/latin-400-normal.ttf', license: 'OFL', note: 'Rounded handwritten; check small loops.', neonSuitability: 'good' },
  { id: 'shadows-into-light', name: 'Shadows Into Light', category: 'handwritten', url: 'https://cdn.jsdelivr.net/fontsource/fonts/shadows-into-light@5.2.5/latin-400-normal.ttf', license: 'OFL', note: 'Informal marker style.', neonSuitability: 'caution' },

  // Decorative display
  { id: 'righteous', name: 'Righteous', category: 'display', url: 'https://cdn.jsdelivr.net/fontsource/fonts/righteous@5.2.5/latin-400-normal.ttf', license: 'OFL', note: 'Retro display with neon-friendly strokes.', neonSuitability: 'excellent' },
  { id: 'lobster', name: 'Lobster', category: 'display', url: 'https://cdn.jsdelivr.net/fontsource/fonts/lobster@5.2.5/latin-400-normal.ttf', license: 'OFL', note: 'Bold script display; verify join clearances.', neonSuitability: 'good' },
  { id: 'permanent-marker', name: 'Permanent Marker', category: 'display', url: 'https://cdn.jsdelivr.net/fontsource/fonts/permanent-marker@5.2.5/latin-400-normal.ttf', license: 'Apache-2.0', note: 'Marker display; thick outlines print well.', neonSuitability: 'good' },
];

export const FONT_CATEGORY_ORDER: FontCategory[] = [
  'monoline',
  'script',
  'cursive',
  'sans',
  'geometric',
  'bold',
  'retro',
  'industrial',
  'minimal',
  'handwritten',
  'display',
];
