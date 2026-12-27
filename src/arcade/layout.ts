import type { ArcadeGameEntry, MysteryCabinetSpec } from '../registry/games';
import { MYSTERY_CABINETS } from '../registry/games';

export type WallSide = 'north' | 'west' | 'east';

export interface Vec2 {
  x: number;
  z: number;
}

export interface Vec3 {
  x: number;
  y: number;
  z: number;
}

export interface ObstacleAABB {
  id: string;
  minX: number;
  maxX: number;
  minZ: number;
  maxZ: number;
}

export interface CabinetPlacement {
  id: string;
  kind: 'playable' | 'mystery';
  gameIndex?: number;
  mysteryIndex?: number;
  wall: WallSide;
  position: Vec3;
  rotationY: number;
  forward: Vec2;
  approachPosition: Vec3;
  approachYaw: number;
  screenPosition: Vec3;
  zoomCameraPosition: Vec3;
  boundingBox: ObstacleAABB;
}

export interface JukeboxPlacement {
  id: string;
  position: Vec3;
  rotationY: number;
  boundingBox: ObstacleAABB;
}

export interface RoomLayout {
  width: number;
  depth: number;
  height: number;
  halfWidth: number;
  halfDepth: number;
  walkBounds: {
    minX: number;
    maxX: number;
    minZ: number;
    maxZ: number;
  };
  spawn: {
    position: Vec3;
    yaw: number;
  };
  cabinets: CabinetPlacement[];
  jukebox: JukeboxPlacement;
  obstacles: ObstacleAABB[];
}

export const CABINET_WIDTH = 1.45;
export const CABINET_DEPTH = 1.25;
export const CABINET_SPACING = 2.75;
export const WALL_CLEARANCE = 0.85;
export const ROOM_HEIGHT = 4.6;
export const PLAYER_EYE_HEIGHT = 1.6;
export const APPROACH_DISTANCE = 2.15;
export const SCREEN_FORWARD_OFFSET = 0.34;
export const SCREEN_HEIGHT = 1.48;
export const ZOOM_CAMERA_OFFSET = 0.54;
export const JUKEBOX_HALF_SIZE = 0.62;
export const JUKEBOX_CORNER_OFFSET = 1.15;
export const PLAYER_WALL_MARGIN = 0.65;
export const SPAWN_SOUTH_OFFSET = 1.6;

function round3(value: number): number {
  return Math.round(value * 1000) / 1000;
}

function makeCabinetBox(
  id: string,
  x: number,
  z: number,
  wall: WallSide,
): ObstacleAABB {
  const halfAlongWall = CABINET_WIDTH / 2;
  const halfDepth = CABINET_DEPTH / 2;
  if (wall === 'north') {
    return {
      id,
      minX: round3(x - halfAlongWall),
      maxX: round3(x + halfAlongWall),
      minZ: round3(z - halfDepth),
      maxZ: round3(z + halfDepth),
    };
  }
  return {
    id,
    minX: round3(x - halfDepth),
    maxX: round3(x + halfDepth),
    minZ: round3(z - halfAlongWall),
    maxZ: round3(z + halfAlongWall),
  };
}

function createCabinetPlacement(params: {
  id: string;
  kind: 'playable' | 'mystery';
  gameIndex?: number;
  mysteryIndex?: number;
  wall: WallSide;
  x: number;
  z: number;
}): CabinetPlacement {
  const { id, kind, gameIndex, mysteryIndex, wall, x, z } = params;

  // Cabinet local front faces +Z. Three.js PerspectiveCamera looks down local -Z.
  // Therefore, standing in front facing the cabinet means camera yaw === cabinet rotationY.
  let rotationY = 0;
  let forward: Vec2 = { x: 0, z: 1 };
  if (wall === 'west') {
    rotationY = Math.PI / 2;
    forward = { x: 1, z: 0 };
  } else if (wall === 'east') {
    rotationY = -Math.PI / 2;
    forward = { x: -1, z: 0 };
  }

  const position: Vec3 = { x: round3(x), y: 0, z: round3(z) };
  const approachPosition: Vec3 = {
    x: round3(x + forward.x * APPROACH_DISTANCE),
    y: PLAYER_EYE_HEIGHT,
    z: round3(z + forward.z * APPROACH_DISTANCE),
  };
  const screenPosition: Vec3 = {
    x: round3(x + forward.x * SCREEN_FORWARD_OFFSET),
    y: SCREEN_HEIGHT,
    z: round3(z + forward.z * SCREEN_FORWARD_OFFSET),
  };
  const zoomCameraPosition: Vec3 = {
    x: round3(screenPosition.x + forward.x * ZOOM_CAMERA_OFFSET),
    y: SCREEN_HEIGHT,
    z: round3(screenPosition.z + forward.z * ZOOM_CAMERA_OFFSET),
  };

  return {
    id,
    kind,
    gameIndex,
    mysteryIndex,
    wall,
    position,
    rotationY,
    forward,
    approachPosition,
    approachYaw: rotationY,
    screenPosition,
    zoomCameraPosition,
    boundingBox: makeCabinetBox(id, position.x, position.z, wall),
  };
}

interface PendingSlot {
  id: string;
  kind: 'playable' | 'mystery';
  gameIndex?: number;
  mysteryIndex?: number;
}

/**
 * Pure auto-scaling U-shaped room layout generator.
 * Guarantees non-overlapping cabinet and jukebox footprints, valid approach positions,
 * and generous center aisle width as the game library grows from 0 to 20+ titles.
 */
export function computeRoomLayout(
  games: readonly ArcadeGameEntry[],
  mysterySpecs: readonly MysteryCabinetSpec[] = MYSTERY_CABINETS,
): RoomLayout {
  const northCount =
    games.length === 0 ? 0 : Math.min(games.length, games.length <= 9 ? 3 : 4);

  const northSlots: PendingSlot[] = [];
  const sideQueue: PendingSlot[] = [];

  for (let i = 0; i < games.length; i++) {
    const game = games[i];
    if (!game) continue;
    const slot: PendingSlot = {
      id: game.id,
      kind: 'playable',
      gameIndex: i,
    };
    if (i < northCount) {
      northSlots.push(slot);
    } else {
      sideQueue.push(slot);
    }
  }

  for (let m = 0; m < mysterySpecs.length; m++) {
    const spec = mysterySpecs[m];
    if (!spec) continue;
    sideQueue.push({
      id: spec.id,
      kind: 'mystery',
      mysteryIndex: m,
    });
  }

  const westSlots: PendingSlot[] = [];
  const eastSlots: PendingSlot[] = [];
  sideQueue.forEach((slot, index) => {
    if (index % 2 === 0) {
      westSlots.push(slot);
    } else {
      eastSlots.push(slot);
    }
  });

  const maxSideCount = Math.max(westSlots.length, eastSlots.length);

  // Corner buffer keeps North hero wall, side walls, and NW jukebox clearly separated.
  const sideCornerMarginNorth = 2.65; // leaves clean alcove for jukebox & corner turning
  const sideCornerMarginSouth = 2.4; // generous foyer & spawn zone behind side cabinets
  const minWidthForNorth =
    northCount > 0 ? (northCount - 1) * CABINET_SPACING + CABINET_WIDTH + 5.6 : 10.5;
  const minWidth = 10.8;
  const width = round3(Math.max(minWidth, minWidthForNorth));
  const halfWidth = round3(width / 2);

  const minDepthForSides =
    maxSideCount > 0
      ? sideCornerMarginNorth +
        sideCornerMarginSouth +
        (maxSideCount - 1) * CABINET_SPACING +
        CABINET_WIDTH
      : 8.8;
  const minDepth = 9.0;
  const depth = round3(Math.max(minDepth, minDepthForSides));
  const halfDepth = round3(depth / 2);

  const cabinets: CabinetPlacement[] = [];

  // Place North hero wall cabinets centered symmetrically.
  const northZ = round3(-halfDepth + WALL_CLEARANCE);
  const northStartX = -((northSlots.length - 1) * CABINET_SPACING) / 2;
  northSlots.forEach((slot, idx) => {
    const x = northStartX + idx * CABINET_SPACING;
    cabinets.push(
      createCabinetPlacement({
        ...slot,
        wall: 'north',
        x,
        z: northZ,
      }),
    );
  });

  // Compute balanced starting Z along West/East walls.
  const sideSpan = maxSideCount > 1 ? (maxSideCount - 1) * CABINET_SPACING : 0;
  const availableCenterMinZ = -halfDepth + sideCornerMarginNorth + CABINET_WIDTH / 2;
  const availableCenterMaxZ = halfDepth - sideCornerMarginSouth - CABINET_WIDTH / 2;
  const sideZoneCenterZ = (availableCenterMinZ + availableCenterMaxZ) / 2;
  const firstSideZ = round3(sideZoneCenterZ - sideSpan / 2);

  const westX = round3(-halfWidth + WALL_CLEARANCE);
  westSlots.forEach((slot, idx) => {
    const z = firstSideZ + idx * CABINET_SPACING;
    cabinets.push(
      createCabinetPlacement({
        ...slot,
        wall: 'west',
        x: westX,
        z,
      }),
    );
  });

  const eastX = round3(halfWidth - WALL_CLEARANCE);
  eastSlots.forEach((slot, idx) => {
    const z = firstSideZ + idx * CABINET_SPACING;
    cabinets.push(
      createCabinetPlacement({
        ...slot,
        wall: 'east',
        x: eastX,
        z,
      }),
    );
  });

  // Corner Jukebox in the North-West alcove.
  const jukeboxX = round3(-halfWidth + JUKEBOX_CORNER_OFFSET);
  const jukeboxZ = round3(-halfDepth + JUKEBOX_CORNER_OFFSET);
  const jukebox: JukeboxPlacement = {
    id: 'jukebox-nw',
    position: { x: jukeboxX, y: 0, z: jukeboxZ },
    rotationY: Math.PI * 0.25,
    boundingBox: {
      id: 'jukebox-nw',
      minX: round3(jukeboxX - JUKEBOX_HALF_SIZE),
      maxX: round3(jukeboxX + JUKEBOX_HALF_SIZE),
      minZ: round3(jukeboxZ - JUKEBOX_HALF_SIZE),
      maxZ: round3(jukeboxZ + JUKEBOX_HALF_SIZE),
    },
  };

  const obstacles: ObstacleAABB[] = [
    ...cabinets.map((cab) => cab.boundingBox),
    jukebox.boundingBox,
  ];

  const walkBounds = {
    minX: round3(-halfWidth + PLAYER_WALL_MARGIN),
    maxX: round3(halfWidth - PLAYER_WALL_MARGIN),
    minZ: round3(-halfDepth + PLAYER_WALL_MARGIN),
    maxZ: round3(halfDepth - PLAYER_WALL_MARGIN),
  };

  const spawnZ = round3(Math.min(walkBounds.maxZ, halfDepth - SPAWN_SOUTH_OFFSET));

  return {
    width,
    depth,
    height: ROOM_HEIGHT,
    halfWidth,
    halfDepth,
    walkBounds,
    spawn: {
      position: { x: 0, y: PLAYER_EYE_HEIGHT, z: spawnZ },
      yaw: 0,
    },
    cabinets,
    jukebox,
    obstacles,
  };
}

export function aabbOverlaps(a: ObstacleAABB, b: ObstacleAABB, padding = 0): boolean {
  return (
    a.minX - padding < b.maxX &&
    a.maxX + padding > b.minX &&
    a.minZ - padding < b.maxZ &&
    a.maxZ + padding > b.minZ
  );
}

/**
 * Resolves circle-vs-AABB collisions against cabinets & jukebox, then clamps to room walls.
 */
export function clampPlayerPosition(
  pos: Vec2,
  layout: RoomLayout,
  playerRadius = 0.45,
): Vec2 {
  let x = pos.x;
  let z = pos.z;

  // Two passes stabilize corner collisions between adjacent walls and cabinets.
  for (let pass = 0; pass < 2; pass++) {
    for (const obs of layout.obstacles) {
      const minX = obs.minX - playerRadius;
      const maxX = obs.maxX + playerRadius;
      const minZ = obs.minZ - playerRadius;
      const maxZ = obs.maxZ + playerRadius;

      if (x > minX && x < maxX && z > minZ && z < maxZ) {
        const pushLeft = x - minX;
        const pushRight = maxX - x;
        const pushUp = z - minZ;
        const pushDown = maxZ - z;
        const minPush = Math.min(pushLeft, pushRight, pushUp, pushDown);

        if (minPush === pushLeft) x = minX;
        else if (minPush === pushRight) x = maxX;
        else if (minPush === pushUp) z = minZ;
        else z = maxZ;
      }
    }

    if (x < layout.walkBounds.minX) x = layout.walkBounds.minX;
    if (x > layout.walkBounds.maxX) x = layout.walkBounds.maxX;
    if (z < layout.walkBounds.minZ) z = layout.walkBounds.minZ;
    if (z > layout.walkBounds.maxZ) z = layout.walkBounds.maxZ;
  }

  return { x, z };
}

/**
 * Returns the nearest playable cabinet within `maxDistance` of the player's position.
 * Mystery cabinets are intentionally ignored.
 */
export function findNearestInteractableCabinet(
  pos: Vec2,
  layout: RoomLayout,
  maxDistance = 2.65,
): CabinetPlacement | null {
  let nearest: CabinetPlacement | null = null;
  let bestDistSq = maxDistance * maxDistance;

  for (const cab of layout.cabinets) {
    if (cab.kind !== 'playable') continue;
    const targetX = cab.position.x + cab.forward.x * 0.6;
    const targetZ = cab.position.z + cab.forward.z * 0.6;
    const dx = pos.x - targetX;
    const dz = pos.z - targetZ;
    const distSq = dx * dx + dz * dz;
    if (distSq <= bestDistSq) {
      bestDistSq = distSq;
      nearest = cab;
    }
  }

  return nearest;
}
