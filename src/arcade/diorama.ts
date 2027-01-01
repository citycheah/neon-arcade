import { clampPlayerPosition } from './layout';
import type { RoomLayout, Vec2, Vec3 } from './layout';

export type ViewMode = 'DIORAMA' | 'FIRST_PERSON';

export const DIORAMA_FOV = 42;
export const FIRST_PERSON_FOV = 62;
export const DIORAMA_ORBIT_LIMIT = 0.52;

export interface DioramaCameraRig {
  target: Vec3;
  position: Vec3;
}

export interface WalkStepResult {
  position: Vec2;
  arrived: boolean;
  movedDistance: number;
  facingYaw: number | null;
}

/**
 * Wraps an angle in radians into [-PI, PI].
 */
export function normalizeAngle(angle: number): number {
  let a = angle % (Math.PI * 2);
  if (a > Math.PI) a -= Math.PI * 2;
  if (a < -Math.PI) a += Math.PI * 2;
  return a;
}

/**
 * Shortest-arc linear interpolation between two angles (radians).
 */
export function lerpAngleShortest(current: number, target: number, alpha: number): number {
  const delta = normalizeAngle(target - current);
  return current + delta * alpha;
}

/**
 * Computes the avatar Y-rotation facing from `from` toward `to`.
 * Matches a character mesh whose front faces local +Z: (sin(yaw), cos(yaw)).
 *   North (0, -1) -> PI (or -PI)
 *   South (0, +1) -> 0
 *   West  (-1, 0) -> -PI/2
 *   East  (+1, 0) -> +PI/2
 */
export function computeAvatarFacingYaw(
  from: Vec2,
  to: Vec2,
  fallbackYaw = Math.PI,
): number {
  const dx = to.x - from.x;
  const dz = to.z - from.z;
  if (Math.hypot(dx, dz) < 1e-4) {
    return fallbackYaw;
  }
  return Math.atan2(dx, dz);
}

/**
 * Computes the elevated 3rd-person 2.5D cutaway diorama camera rig.
 * Scales distance automatically as the room expands for more cabinets.
 */
export function computeDioramaCameraRig(
  playerPos: Vec2,
  layout: RoomLayout,
  orbitYaw = 0,
): DioramaCameraRig {
  const scale = Math.max(1, layout.width / 12.55, layout.depth / 9.25);
  const clampedOrbit = Math.max(-DIORAMA_ORBIT_LIMIT, Math.min(DIORAMA_ORBIT_LIMIT, orbitYaw));

  const targetX = playerPos.x * 0.36;
  const targetZ = Math.max(
    -layout.halfDepth + 2.0,
    Math.min(layout.halfDepth - 2.0, playerPos.z * 0.34 - 0.65),
  );
  const targetY = 1.42;

  const distY = 9.8 * scale;
  const distHoriz = 12.5 * scale;

  return {
    target: { x: targetX, y: targetY, z: targetZ },
    position: {
      x: targetX + Math.sin(clampedOrbit) * distHoriz,
      y: targetY + distY,
      z: targetZ + Math.cos(clampedOrbit) * distHoriz,
    },
  };
}

/**
 * Steps the player avatar smoothly toward a floor destination with room & cabinet collision clamping.
 */
export function stepWalkToward(
  current: Vec2,
  destination: Vec2,
  speed: number,
  dt: number,
  layout: RoomLayout,
  arriveThreshold = 0.06,
): WalkStepResult {
  const clampedDest = clampPlayerPosition(destination, layout);
  const dx = clampedDest.x - current.x;
  const dz = clampedDest.z - current.z;
  const dist = Math.hypot(dx, dz);

  if (dist <= arriveThreshold) {
    return {
      position: { x: current.x, z: current.z },
      arrived: true,
      movedDistance: 0,
      facingYaw: null,
    };
  }

  const step = Math.min(dist, Math.max(0, speed * dt));
  const rawNext: Vec2 = {
    x: current.x + (dx / dist) * step,
    z: current.z + (dz / dist) * step,
  };
  const next = clampPlayerPosition(rawNext, layout);
  const movedDistance = Math.hypot(next.x - current.x, next.z - current.z);
  const remaining = Math.hypot(clampedDest.x - next.x, clampedDest.z - next.z);

  return {
    position: next,
    arrived: remaining <= arriveThreshold,
    movedDistance,
    facingYaw: computeAvatarFacingYaw(current, next, computeAvatarFacingYaw(current, clampedDest)),
  };
}
