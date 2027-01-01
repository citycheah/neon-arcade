import { describe, expect, it } from 'vitest';
import {
  DIORAMA_ORBIT_LIMIT,
  computeAvatarFacingYaw,
  computeDioramaCameraRig,
  lerpAngleShortest,
  stepWalkToward,
} from '../arcade/diorama';
import { computeRoomLayout } from '../arcade/layout';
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

describe('2.5D Diorama Math', () => {
  it('elevates and positions the camera south-to-north and scales for larger rooms', () => {
    const layout5 = computeRoomLayout(REGISTERED_GAMES, MYSTERY_CABINETS);
    const layout12 = computeRoomLayout(makeGames(12), MYSTERY_CABINETS);

    const rig5 = computeDioramaCameraRig({ x: 0, z: 2.5 }, layout5, 0);
    expect(rig5.position.y).toBeGreaterThan(layout5.height);
    expect(rig5.position.z).toBeGreaterThan(rig5.target.z);

    const rig12 = computeDioramaCameraRig({ x: 0, z: 2.5 }, layout12, 0);
    expect(rig12.position.y).toBeGreaterThan(rig5.position.y);
    expect(rig12.position.z - rig12.target.z).toBeGreaterThan(rig5.position.z - rig5.target.z);

    const clampedPos = computeDioramaCameraRig({ x: 0, z: 0 }, layout5, 99);
    const atLimit = computeDioramaCameraRig({ x: 0, z: 0 }, layout5, DIORAMA_ORBIT_LIMIT);
    expect(clampedPos.position.x).toBeCloseTo(atLimit.position.x, 5);
    expect(clampedPos.position.z).toBeCloseTo(atLimit.position.z, 5);
  });

  it('computes avatar facing yaw for cardinal directions and zero-delta fallback', () => {
    expect(Math.abs(computeAvatarFacingYaw({ x: 0, z: 0 }, { x: 0, z: -1 }))).toBeCloseTo(Math.PI, 5);
    expect(computeAvatarFacingYaw({ x: 0, z: 0 }, { x: 0, z: 1 })).toBeCloseTo(0, 5);
    expect(computeAvatarFacingYaw({ x: 0, z: 0 }, { x: -1, z: 0 })).toBeCloseTo(-Math.PI / 2, 5);
    expect(computeAvatarFacingYaw({ x: 0, z: 0 }, { x: 1, z: 0 })).toBeCloseTo(Math.PI / 2, 5);
    expect(computeAvatarFacingYaw({ x: 2, z: 3 }, { x: 2, z: 3 }, 1.23)).toBe(1.23);
  });

  it('interpolates angles along the shortest arc across +/-PI', () => {
    const mid = lerpAngleShortest(Math.PI - 0.1, -Math.PI + 0.1, 0.5);
    expect(Math.abs(Math.abs(mid) - Math.PI)).toBeLessThan(0.01);

    const half = lerpAngleShortest(0, Math.PI / 2, 0.5);
    expect(half).toBeCloseTo(Math.PI / 4, 5);
  });

  it('steps smoothly toward open destinations and clamps against cabinets', () => {
    const layout = computeRoomLayout(REGISTERED_GAMES, MYSTERY_CABINETS);
    let pos = { x: 0, z: 2.5 };
    let arrived = false;
    for (let i = 0; i < 60; i++) {
      const res = stepWalkToward(pos, { x: 1.5, z: 0.5 }, 6.0, 1 / 30, layout);
      pos = res.position;
      if (res.arrived) {
        arrived = true;
        break;
      }
    }
    expect(arrived).toBe(true);
    expect(pos.x).toBeCloseTo(1.5, 1);
    expect(pos.z).toBeCloseTo(0.5, 1);

    const firstCab = layout.cabinets[0]!;
    const blocked = stepWalkToward(
      { x: firstCab.position.x, z: firstCab.position.z + 1.5 },
      { x: firstCab.position.x, z: firstCab.position.z },
      6.0,
      0.5,
      layout,
    );
    expect(blocked.position.z).toBeGreaterThanOrEqual(firstCab.boundingBox.maxZ + 0.44);
  });
});
