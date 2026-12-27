export type AttractPattern = 'arena' | 'tactical' | 'orbital' | 'synth';

export interface CabinetTheme {
  primary: string;
  secondary: string;
  cabinetBody?: string;
}

/**
 * Minimal schema required to register a playable cabinet in Neon Arcade Hub.
 * Adding a new game only requires appending one object with `id`, `title`, `url`,
 * and `theme` to `REGISTERED_GAMES`.
 */
export interface ArcadeGameEntry {
  id: string;
  title: string;
  url: string;
  theme: CabinetTheme;
  subtitle?: string;
  marqueeLabel?: string;
  genre?: string;
  description?: string;
  controls?: readonly string[];
  attractPattern?: AttractPattern;
}

export interface ResolvedArcadeGame {
  id: string;
  title: string;
  url: string;
  theme: {
    primary: string;
    secondary: string;
    cabinetBody: string;
  };
  subtitle: string;
  marqueeLabel: string;
  genre: string;
  description: string;
  controls: readonly string[];
  attractPattern: AttractPattern;
}

export interface MysteryCabinetSpec {
  id: string;
  label: string;
  sublabel: string;
  accentColor: string;
  dimColor: string;
}

export const DEFAULT_CABINET_BODY = '#111622';
export const DEFAULT_CONTROLS: readonly string[] = [
  'WASD / Arrows: Move',
  'Space / Click: Action',
  'P / Esc: Pause',
];

/**
 * Single source of truth for playable arcade cabinets.
 * Titles and subtitles match the live GitHub Pages builds of each game.
 */
export const REGISTERED_GAMES: readonly ArcadeGameEntry[] = [
  {
    id: 'arena-game',
    title: 'Pulse Grid',
    subtitle: 'Neon Arena Survivors',
    marqueeLabel: 'PULSE GRID',
    genre: 'Neon Arena Roguelite',
    url: 'https://citycheah.github.io/arena-game/',
    description:
      'Auto-fire plasma bolts and stack chain lightning, orbiting glaives, cryo pulses, and ricochet lasers against a 3-minute multi-phase boss encounter.',
    theme: {
      primary: '#00f0ff',
      secondary: '#ff2a85',
      cabinetBody: '#0c1320',
    },
    controls: [
      'WASD / Arrows: Move',
      'Space: Phase Dash',
      'Hold LMB: Manual Aim',
      '1-3: Upgrade',
      'P / Esc: Pause',
    ],
    attractPattern: 'arena',
  },
  {
    id: 'tactical-game',
    title: 'GRIDLOCK',
    subtitle: 'Tactical Mech-Defense Micro-Roguelike',
    marqueeLabel: 'GRIDLOCK',
    genre: 'Tactical Grid Strategy',
    url: 'https://citycheah.github.io/tactical-game/',
    description:
      'Command two tactical mechs on an 8x8 battlefield. Push, pull, shield, and bombard telegraphed threats across 6 escalating sectors.',
    theme: {
      primary: '#10b981',
      secondary: '#f59e0b',
      cabinetBody: '#0d1715',
    },
    controls: [
      'WASD / Mouse: Cursor',
      'Space / Click: Act',
      '1-3: Mode',
      'Tab: Switch Mech',
      'E / Enter: End Turn',
      'P / Esc: Pause',
    ],
    attractPattern: 'tactical',
  },
  {
    id: 'arcade-game',
    title: 'Orbital Ricochet',
    subtitle: 'Gravity Slingshot Arcade',
    marqueeLabel: 'ORBITAL RICOCHET',
    genre: 'Arcade Physics Action',
    url: 'https://citycheah.github.io/arcade-game/',
    description:
      'Curve glowing energy orbs around swirling gravity wells, shatter shielded Bastions, deflect volleys with the Aegis carriage, and topple the Singularity Sovereign.',
    theme: {
      primary: '#22d3ee',
      secondary: '#fbbf24',
      cabinetBody: '#0c1424',
    },
    controls: [
      'Mouse: Aim',
      'Click / Space: Fire Orb',
      'A / D: Aegis Deflector',
      'E / RMB: Gravity Pulse',
      'P / Esc: Pause',
    ],
    attractPattern: 'orbital',
  },
];

/**
 * Decorative draped/dimmed mystery cabinets so the shop feels alive and growing.
 */
export const MYSTERY_CABINETS: readonly MysteryCabinetSpec[] = [
  {
    id: 'mystery-next-drop',
    label: 'NEXT DROP',
    sublabel: 'COMING SOON',
    accentColor: '#ff5577',
    dimColor: '#2a1620',
  },
  {
    id: 'mystery-calibrating',
    label: 'OUT OF ORDER',
    sublabel: 'CALIBRATING CRT',
    accentColor: '#f59e0b',
    dimColor: '#281f12',
  },
];

export function resolveGameEntry(entry: ArcadeGameEntry): ResolvedArcadeGame {
  return {
    id: entry.id,
    title: entry.title,
    url: entry.url,
    theme: {
      primary: entry.theme.primary,
      secondary: entry.theme.secondary,
      cabinetBody: entry.theme.cabinetBody ?? DEFAULT_CABINET_BODY,
    },
    subtitle: entry.subtitle ?? 'Browser Arcade Cartridge',
    marqueeLabel: (entry.marqueeLabel ?? entry.title).toUpperCase(),
    genre: entry.genre ?? 'Indie Arcade',
    description:
      entry.description ?? 'Drop a virtual coin and launch this cartridge straight inside the Neon Arcade CRT bay.',
    controls: entry.controls ?? DEFAULT_CONTROLS,
    attractPattern: entry.attractPattern ?? 'synth',
  };
}

export function resolveGames(entries: readonly ArcadeGameEntry[]): ResolvedArcadeGame[] {
  return entries.map(resolveGameEntry);
}
