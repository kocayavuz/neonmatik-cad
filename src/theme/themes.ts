export type ThemeId =
  | 'violet-peach'
  | 'rose-quartz'
  | 'sage-mist'
  | 'ocean-fog'
  | 'clay-honey';

export type ThemeVars = {
  '--palette-purple': string;
  '--palette-mauve': string;
  '--palette-peach': string;
  '--palette-cream': string;
  '--bg': string;
  '--panel': string;
  '--surface': string;
  '--inset': string;
  '--inset-hover': string;
  '--line': string;
  '--line-soft': string;
  '--focus': string;
  '--text': string;
  '--muted': string;
  '--faint': string;
  '--accent': string;
  '--accent-ink': string;
  '--danger': string;
  '--danger-soft': string;
  '--ok': string;
  '--ok-soft': string;
  '--chrome-top': string;
  '--grid-major': string;
  '--grid-minor': string;
  '--grid-major-led': string;
  '--grid-minor-led': string;
};

export type ThemeDef = {
  id: ThemeId;
  /** Short EN label for the picker */
  en: string;
  /** Short TR label for the picker */
  tr: string;
  /** Four swatch colors shown in the menu */
  swatches: [string, string, string, string];
  vars: ThemeVars;
};

export const THEME_IDS: ThemeId[] = [
  'violet-peach',
  'rose-quartz',
  'sage-mist',
  'ocean-fog',
  'clay-honey',
];

export const DEFAULT_THEME: ThemeId = 'violet-peach';

export const THEMES: Record<ThemeId, ThemeDef> = {
  'violet-peach': {
    id: 'violet-peach',
    en: 'Violet peach',
    tr: 'Mor şeftali',
    swatches: ['#522e60', '#80436f', '#f1a77c', '#ffd38c'],
    vars: {
      '--palette-purple': '#522e60',
      '--palette-mauve': '#80436f',
      '--palette-peach': '#f1a77c',
      '--palette-cream': '#ffd38c',
      '--bg': '#2a1733',
      '--panel': '#3a2146',
      '--surface': '#522e60',
      '--inset': '#643869',
      '--inset-hover': '#80436f',
      '--line': '#80436f',
      '--line-soft': '#4a2a56',
      '--focus': '#ffd38c',
      '--text': '#ffd38c',
      '--muted': '#e8b89a',
      '--faint': '#c08a9a',
      '--accent': '#f1a77c',
      '--accent-ink': '#ffd38c',
      '--danger': '#f1a77c',
      '--danger-soft': '#4a2438',
      '--ok': '#ffd38c',
      '--ok-soft': '#3a2a28',
      '--chrome-top': '#1e1226',
      '--grid-major': '#9a5a82',
      '--grid-minor': '#4a2a56',
      '--grid-major-led': '#80436f',
      '--grid-minor-led': '#3a2146',
    },
  },
  'rose-quartz': {
    id: 'rose-quartz',
    en: 'Rose quartz',
    tr: 'Pembe kuvars',
    swatches: ['#5c2a3a', '#8f4a5c', '#e8a0b0', '#f5d0c8'],
    vars: {
      '--palette-purple': '#5c2a3a',
      '--palette-mauve': '#8f4a5c',
      '--palette-peach': '#e8a0b0',
      '--palette-cream': '#f5d0c8',
      '--bg': '#2a1520',
      '--panel': '#3d1f2c',
      '--surface': '#5c2a3a',
      '--inset': '#6e3848',
      '--inset-hover': '#8f4a5c',
      '--line': '#8f4a5c',
      '--line-soft': '#4a2432',
      '--focus': '#f5d0c8',
      '--text': '#f5d0c8',
      '--muted': '#e8b0b8',
      '--faint': '#c08090',
      '--accent': '#e8a0b0',
      '--accent-ink': '#f5d0c8',
      '--danger': '#e8909a',
      '--danger-soft': '#4a2030',
      '--ok': '#f5d0c8',
      '--ok-soft': '#3a2428',
      '--chrome-top': '#1c1016',
      '--grid-major': '#a86878',
      '--grid-minor': '#4a2432',
      '--grid-major-led': '#8f4a5c',
      '--grid-minor-led': '#3d1f2c',
    },
  },
  'sage-mist': {
    id: 'sage-mist',
    en: 'Sage mist',
    tr: 'Adaçayı sisi',
    swatches: ['#2a3d36', '#4a6b5e', '#a8c5b0', '#e4e8c8'],
    vars: {
      '--palette-purple': '#2a3d36',
      '--palette-mauve': '#4a6b5e',
      '--palette-peach': '#a8c5b0',
      '--palette-cream': '#e4e8c8',
      '--bg': '#15201c',
      '--panel': '#1e2e28',
      '--surface': '#2a3d36',
      '--inset': '#3a5248',
      '--inset-hover': '#4a6b5e',
      '--line': '#4a6b5e',
      '--line-soft': '#243830',
      '--focus': '#e4e8c8',
      '--text': '#e4e8c8',
      '--muted': '#b8c8b0',
      '--faint': '#7a9888',
      '--accent': '#a8c5b0',
      '--accent-ink': '#e4e8c8',
      '--danger': '#c8a090',
      '--danger-soft': '#3a2820',
      '--ok': '#a8c5b0',
      '--ok-soft': '#243830',
      '--chrome-top': '#101816',
      '--grid-major': '#6a8a78',
      '--grid-minor': '#243830',
      '--grid-major-led': '#4a6b5e',
      '--grid-minor-led': '#1e2e28',
    },
  },
  'ocean-fog': {
    id: 'ocean-fog',
    en: 'Ocean fog',
    tr: 'Okyanus sisi',
    swatches: ['#2a3548', '#4a5f78', '#9bb4c8', '#d4e0e8'],
    vars: {
      '--palette-purple': '#2a3548',
      '--palette-mauve': '#4a5f78',
      '--palette-peach': '#9bb4c8',
      '--palette-cream': '#d4e0e8',
      '--bg': '#141c28',
      '--panel': '#1e2838',
      '--surface': '#2a3548',
      '--inset': '#3a4a5e',
      '--inset-hover': '#4a5f78',
      '--line': '#4a5f78',
      '--line-soft': '#243040',
      '--focus': '#d4e0e8',
      '--text': '#d4e0e8',
      '--muted': '#a8b8c8',
      '--faint': '#708090',
      '--accent': '#9bb4c8',
      '--accent-ink': '#d4e0e8',
      '--danger': '#c8a0a0',
      '--danger-soft': '#3a2828',
      '--ok': '#9bb4c8',
      '--ok-soft': '#243040',
      '--chrome-top': '#0e141c',
      '--grid-major': '#6a8098',
      '--grid-minor': '#243040',
      '--grid-major-led': '#4a5f78',
      '--grid-minor-led': '#1e2838',
    },
  },
  'clay-honey': {
    id: 'clay-honey',
    en: 'Clay honey',
    tr: 'Kil bal',
    swatches: ['#4a2f28', '#7a5344', '#e0b078', '#f0d9a8'],
    vars: {
      '--palette-purple': '#4a2f28',
      '--palette-mauve': '#7a5344',
      '--palette-peach': '#e0b078',
      '--palette-cream': '#f0d9a8',
      '--bg': '#241814',
      '--panel': '#32221c',
      '--surface': '#4a2f28',
      '--inset': '#5e4034',
      '--inset-hover': '#7a5344',
      '--line': '#7a5344',
      '--line-soft': '#3a2820',
      '--focus': '#f0d9a8',
      '--text': '#f0d9a8',
      '--muted': '#d8b898',
      '--faint': '#a88868',
      '--accent': '#e0b078',
      '--accent-ink': '#f0d9a8',
      '--danger': '#e0a088',
      '--danger-soft': '#3a2420',
      '--ok': '#e0b078',
      '--ok-soft': '#3a2820',
      '--chrome-top': '#181210',
      '--grid-major': '#9a6a54',
      '--grid-minor': '#3a2820',
      '--grid-major-led': '#7a5344',
      '--grid-minor-led': '#32221c',
    },
  },
};

export function isThemeId(value: string | null | undefined): value is ThemeId {
  return !!value && (THEME_IDS as string[]).includes(value);
}

export function applyTheme(id: ThemeId) {
  if (typeof document === 'undefined') return;
  const theme = THEMES[id] ?? THEMES[DEFAULT_THEME];
  const root = document.documentElement;
  root.setAttribute('data-theme', theme.id);
  for (const [key, value] of Object.entries(theme.vars)) {
    root.style.setProperty(key, value);
  }
}

export function readStoredTheme(): ThemeId {
  if (typeof localStorage === 'undefined') return DEFAULT_THEME;
  const stored = localStorage.getItem('neonmatik-cad-theme');
  return isThemeId(stored) ? stored : DEFAULT_THEME;
}
