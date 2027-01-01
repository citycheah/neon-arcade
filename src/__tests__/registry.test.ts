import { describe, expect, it } from 'vitest';
import {
  DEFAULT_CABINET_BODY,
  MYSTERY_CABINETS,
  REGISTERED_GAMES,
  resolveGameEntry,
  resolveGames,
} from '../registry/games';

describe('Game Registry', () => {
  it('seeds the 5 live GitHub Pages games with unique IDs and valid URLs/hex colors', () => {
    expect(REGISTERED_GAMES).toHaveLength(5);
    const ids = new Set(REGISTERED_GAMES.map((g) => g.id));
    expect(ids.size).toBe(5);

    expect(REGISTERED_GAMES.map((g) => g.id)).toEqual([
      'arena-game',
      'tactical-game',
      'arcade-game',
      'tower-defense-game',
      'drift-game',
    ]);

    const hexPattern = /^#[0-9a-fA-F]{6}$/;
    for (const game of resolveGames(REGISTERED_GAMES)) {
      expect(game.url.startsWith('https://citycheah.github.io/')).toBe(true);
      expect(game.url.endsWith('/')).toBe(true);
      expect(game.title.length).toBeGreaterThan(0);
      expect(game.theme.primary).toMatch(hexPattern);
      expect(game.theme.secondary).toMatch(hexPattern);
      expect(game.theme.cabinetBody).toMatch(hexPattern);
      expect(game.controls.length).toBeGreaterThan(0);
    }
  });

  it('includes 2 decorative mystery cabinets', () => {
    expect(MYSTERY_CABINETS).toHaveLength(2);
    expect(new Set(MYSTERY_CABINETS.map((m) => m.id)).size).toBe(2);
  });

  it('normalizes a minimal 4-field game entry cleanly with defaults', () => {
    const resolved = resolveGameEntry({
      id: 'new-drop',
      title: 'Hyper Drift',
      url: 'https://example.com/hyper-drift/',
      theme: { primary: '#38bdf8', secondary: '#fb7185' },
    });

    expect(resolved.theme.cabinetBody).toBe(DEFAULT_CABINET_BODY);
    expect(resolved.marqueeLabel).toBe('HYPER DRIFT');
    expect(resolved.attractPattern).toBe('synth');
    expect(resolved.genre).toBe('Indie Arcade');
    expect(resolved.subtitle.length).toBeGreaterThan(0);
    expect(resolved.controls.length).toBeGreaterThan(0);
  });
});
