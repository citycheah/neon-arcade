import { describe, expect, it } from 'vitest';
import {
  aabbOverlaps,
  clampPlayerPosition,
  computeRoomLayout,
  findNearestInteractableCabinet,
} from '../arcade/layout';
import type { ArcadeGameEntry } from '../registry/games';
import { MYSTERY_CABINETS, REGISTERED_GAMES } from '../registry/games';

function makeGames(count: number): ArcadeGameEntry[] {
  return Array.from({ length: count }, (_, idx) => ({
    id: `game-${idx + 1}`,
    title: `Game ${idx + 1}`,
    url: `https://example.com/game-${idx + 1}/`,
    theme: { primary: '#00f0ff', secondary: '#ff2a85' },
  }));
}

function assertLayoutInvariants(games: readonly ArcadeGameEntry[]) {
  const layout = computeRoomLayout(games, MYSTERY_CABINETS);

  expect(layout.cabinets).toHaveLength(games.length + MYSTERY_CABINETS.length);
  expect(layout.obstacles).toHaveLength(layout.cabinets.length + 1);

  // Zero AABB overlap across all cabinets and the corner jukebox.
  for (let i = 0; i < layout.obstacles.length; i++) {
    for (let j = i + 1; j < layout.obstacles.length; j++) {
      const a = layout.obstacles[i]!;
      const b = layout.obstacles[j]!;
      expect(aabbOverlaps(a, b, 0.05), `Overlap between ${a.id} and ${b.id}`).toBe(false);
    }
  }

  // Spawn must be inside walk bounds and outside all obstacles.
  expect(layout.spawn.position.x).toBeGreaterThanOrEqual(layout.walkBounds.minX);
  expect(layout.spawn.position.x).toBeLessThanOrEqual(layout.walkBounds.maxX);
  expect(layout.spawn.position.z).toBeGreaterThanOrEqual(layout.walkBounds.minZ);
  expect(layout.spawn.position.z).toBeLessThanOrEqual(layout.walkBounds.maxZ);

  const spawnBox = {
    id: 'spawn',
    minX: layout.spawn.position.x - 0.4,
    maxX: layout.spawn.position.x + 0.4,
    minZ: layout.spawn.position.z - 0.4,
    maxZ: layout.spawn.position.z + 0.4,
  };
  for (const obs of layout.obstacles) {
    expect(aabbOverlaps(spawnBox, obs)).toBe(false);
  }

  // Verify approachPosition, zoomCameraPosition, and approachYaw alignment for every cabinet.
  for (const cab of layout.cabinets) {
    expect(cab.approachPosition.x).toBeGreaterThanOrEqual(layout.walkBounds.minX);
    expect(cab.approachPosition.x).toBeLessThanOrEqual(layout.walkBounds.maxX);
    expect(cab.approachPosition.z).toBeGreaterThanOrEqual(layout.walkBounds.minZ);
    expect(cab.approachPosition.z).toBeLessThanOrEqual(layout.walkBounds.maxZ);

    expect(cab.zoomCameraPosition.x).toBeGreaterThan(-layout.halfWidth);
    expect(cab.zoomCameraPosition.x).toBeLessThan(layout.halfWidth);
    expect(cab.zoomCameraPosition.z).toBeGreaterThan(-layout.halfDepth);
    expect(cab.zoomCameraPosition.z).toBeLessThan(layout.halfDepth);

    // Three.js camera look direction for yaw: (-sin(yaw), -cos(yaw)).
    const lookX = -Math.sin(cab.approachYaw);
    const lookZ = -Math.cos(cab.approachYaw);
    const toScreenX = cab.screenPosition.x - cab.approachPosition.x;
    const toScreenZ = cab.screenPosition.z - cab.approachPosition.z;
    const len = Math.hypot(toScreenX, toScreenZ);
    const dot = (lookX * toScreenX + lookZ * toScreenZ) / len;
    expect(dot, `Camera alignment for ${cab.id} on ${cab.wall} wall`).toBeGreaterThan(0.999);
  }

  return layout;
}

describe('Auto-Scaling Room Layout', () => {
  it('lays out the 5 seeded games plus 2 mystery cabinets without overlap', () => {
    const layout = assertLayoutInvariants(REGISTERED_GAMES);
    const northPlayable = layout.cabinets.filter((c) => c.wall === 'north' && c.kind === 'playable');
    const westPlayable = layout.cabinets.filter((c) => c.wall === 'west' && c.kind === 'playable');
    const westMystery = layout.cabinets.filter((c) => c.wall === 'west' && c.kind === 'mystery');
    const eastPlayable = layout.cabinets.filter((c) => c.wall === 'east' && c.kind === 'playable');
    const eastMystery = layout.cabinets.filter((c) => c.wall === 'east' && c.kind === 'mystery');
    expect(northPlayable).toHaveLength(3);
    expect(westPlayable).toHaveLength(1);
    expect(westMystery).toHaveLength(1);
    expect(eastPlayable).toHaveLength(1);
    expect(eastMystery).toHaveLength(1);
  });

  it('auto-scales cleanly for 6, 12, and 16 games without overlap', () => {
    const layout3 = assertLayoutInvariants(makeGames(3));
    const layout6 = assertLayoutInvariants(makeGames(6));
    const layout12 = assertLayoutInvariants(makeGames(12));
    const layout16 = assertLayoutInvariants(makeGames(16));

    expect(layout6.depth).toBeGreaterThanOrEqual(layout3.depth);
    expect(layout12.width).toBeGreaterThan(layout6.width);
    expect(layout12.depth).toBeGreaterThan(layout6.depth);
    expect(layout16.depth).toBeGreaterThan(layout12.depth);
  });

  it('handles 0 playable games gracefully', () => {
    const layout = assertLayoutInvariants([]);
    expect(layout.cabinets).toHaveLength(MYSTERY_CABINETS.length);
  });

  it('clamps player position inside walls and pushes out of cabinets & jukebox', () => {
    const layout = computeRoomLayout(REGISTERED_GAMES, MYSTERY_CABINETS);

    const outFar = clampPlayerPosition({ x: 999, z: -999 }, layout);
    expect(outFar.x).toBe(layout.walkBounds.maxX);
    expect(outFar.z).toBe(layout.walkBounds.minZ);

    const firstCab = layout.cabinets[0]!;
    const insideCab = clampPlayerPosition(
      { x: firstCab.position.x, z: firstCab.position.z },
      layout,
      0.45,
    );
    const obs = firstCab.boundingBox;
    const stillInside =
      insideCab.x > obs.minX - 0.44 &&
      insideCab.x < obs.maxX + 0.44 &&
      insideCab.z > obs.minZ - 0.44 &&
      insideCab.z < obs.maxZ + 0.44;
    expect(stillInside).toBe(false);
  });

  it('finds the nearest playable cabinet and ignores mystery cabinets', () => {
    const layout = computeRoomLayout(REGISTERED_GAMES, MYSTERY_CABINETS);
    const playable = layout.cabinets.find((c) => c.kind === 'playable')!;
    const mystery = layout.cabinets.find((c) => c.kind === 'mystery')!;

    expect(
      findNearestInteractableCabinet(
        { x: playable.approachPosition.x, z: playable.approachPosition.z },
        layout,
      )?.id,
    ).toBe(playable.id);

    expect(
      findNearestInteractableCabinet(
        { x: mystery.approachPosition.x, z: mystery.approachPosition.z },
        layout,
        1.8,
      ),
    ).toBeNull();

    expect(
      findNearestInteractableCabinet(
        { x: layout.spawn.position.x, z: layout.spawn.position.z },
        layout,
        2.0,
      ),
    ).toBeNull();
  });
});
