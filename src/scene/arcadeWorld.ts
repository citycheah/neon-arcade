import * as THREE from 'three';
import {
  DIORAMA_FOV,
  DIORAMA_ORBIT_LIMIT,
  FIRST_PERSON_FOV,
  computeAvatarFacingYaw,
  computeDioramaCameraRig,
  stepWalkToward,
} from '../arcade/diorama';
import type { ViewMode } from '../arcade/diorama';
import {
  PLAYER_EYE_HEIGHT,
  clampPlayerPosition,
  findNearestInteractableCabinet,
} from '../arcade/layout';
import type { CabinetPlacement, RoomLayout, Vec2 } from '../arcade/layout';
import type { GamePlayStats } from '../arcade/state';
import type { MysteryCabinetSpec, ResolvedArcadeGame } from '../registry/games';
import { buildArcadeHall } from './arcadeHall';
import type { BuiltArcadeHall } from './arcadeHall';
import { buildMysteryCabinet, buildPlayableCabinet } from './cabinet';
import type { BuiltCabinet } from './cabinet';
import { buildJukebox } from './jukebox';
import type { BuiltJukebox } from './jukebox';
import { buildPlayerAvatar } from './playerAvatar';
import type { BuiltPlayerAvatar } from './playerAvatar';

export interface CameraPose {
  position: THREE.Vector3;
  yaw: number;
  pitch: number;
}

export interface HoverTarget {
  kind: 'playable' | 'mystery' | 'jukebox';
  label: string;
  cabinetId?: string;
  gameId?: string;
}

export interface ArcadeWorldCallbacks {
  onNearestCabinetChange: (cabinet: CabinetPlacement | null, game: ResolvedArcadeGame | null) => void;
  onHoverChange: (target: HoverTarget | null) => void;
  onCabinetClicked: (cabinet: CabinetPlacement, game: ResolvedArcadeGame | null) => void;
  onJukeboxClicked: () => void;
  onLoopStateChange: (running: boolean) => void;
  onViewModeChange?: (mode: ViewMode) => void;
  isMovementAllowed: () => boolean;
  isMuted: () => boolean;
}

interface ActiveTween {
  startPos: THREE.Vector3;
  endPos: THREE.Vector3;
  startQuat: THREE.Quaternion;
  endQuat: THREE.Quaternion;
  startFov: number;
  endFov: number;
  elapsed: number;
  durationSec: number;
  onComplete: () => void;
}

interface WalkTarget {
  destination: Vec2;
  finalFacingYaw?: number;
  stuckTime: number;
  onArrive?: () => void;
}

const WALK_SPEED_DIORAMA = 5.0;
const AUTO_WALK_SPEED = 6.8;
const WALK_SPEED_FP = 4.6;
const TURN_SPEED = 1.95;
const ORBIT_SPEED = 1.35;
const PITCH_LIMIT = 0.52;
const MOUSE_LOOK_SENS = 0.0042;
const ORBIT_DRAG_SENS = 0.0052;
const DRAG_THRESHOLD_PX = 6;
const DIORAMA_FOG_DENSITY = 0.010;
const FP_FOG_DENSITY = 0.032;

function easeOutCubic(t: number): number {
  return 1 - Math.pow(1 - t, 3);
}

function easeInOutCubic(t: number): number {
  return t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;
}

function computeQuaternionFromYawPitch(yaw: number, pitch: number): THREE.Quaternion {
  const euler = new THREE.Euler(pitch, yaw, 0, 'YXZ');
  return new THREE.Quaternion().setFromEuler(euler);
}

function computeLookAtQuaternion(from: THREE.Vector3, target: THREE.Vector3): THREE.Quaternion {
  const m = new THREE.Matrix4().lookAt(from, target, new THREE.Vector3(0, 1, 0));
  return new THREE.Quaternion().setFromRotationMatrix(m);
}

export class ArcadeWorld {
  private readonly canvas: HTMLCanvasElement;
  private readonly layout: RoomLayout;
  private readonly gamesById = new Map<string, ResolvedArcadeGame>();
  private readonly callbacks: ArcadeWorldCallbacks;

  private readonly renderer: THREE.WebGLRenderer;
  private readonly scene: THREE.Scene;
  private readonly fog: THREE.FogExp2;
  private readonly camera: THREE.PerspectiveCamera;
  private readonly hall: BuiltArcadeHall;
  private readonly jukebox: BuiltJukebox;
  private readonly avatar: BuiltPlayerAvatar;
  private readonly cabinets: BuiltCabinet[] = [];
  private readonly cabinetsById = new Map<string, BuiltCabinet>();
  private readonly interactiveMeshes: THREE.Object3D[] = [];
  private readonly accentLight: THREE.PointLight;

  private readonly raycaster = new THREE.Raycaster();
  private readonly pointerNdc = new THREE.Vector2();
  private readonly pressedKeys = new Set<string>();

  // Decoupled avatar / player floor state (shared seamlessly across both POVs)
  private viewMode: ViewMode = 'DIORAMA';
  private playerPos: Vec2;
  private playerFacingYaw = Math.PI; // Facing North (-Z) on spawn
  private avatarMoveRatio = 0;

  // 1st-person look angles (cameraYaw === avatarFacingYaw + PI)
  private playerYaw: number;
  private playerPitch = -0.04;
  private returnPose: CameraPose;

  // 2.5D diorama camera orbit & auto-walk state
  private dioramaOrbitYaw = 0;
  private walkTarget: WalkTarget | null = null;
  private dioramaDesiredPos = new THREE.Vector3();
  private dioramaDesiredTarget = new THREE.Vector3();
  private headCheckPos = new THREE.Vector3();

  private activeTween: ActiveTween | null = null;
  private tweenEase: (t: number) => number = easeOutCubic;

  private hoveredCabinetId: string | null = null;
  private lastHoverKey: string | null = null;
  private lastNearestId: string | null = null;

  private isPointerDown = false;
  private isDragging = false;
  private pointerDownX = 0;
  private pointerDownY = 0;
  private lastPointerX = 0;
  private lastPointerY = 0;

  private rafId: number | null = null;
  private lastFrameTime = 0;
  private elapsedTime = 0;
  private disposed = false;

  private readonly reducedMotionQuery: MediaQueryList;

  constructor(params: {
    canvas: HTMLCanvasElement;
    layout: RoomLayout;
    games: readonly ResolvedArcadeGame[];
    mysteries: readonly MysteryCabinetSpec[];
    initialStats: Record<string, GamePlayStats>;
    callbacks: ArcadeWorldCallbacks;
  }) {
    this.canvas = params.canvas;
    this.layout = params.layout;
    this.callbacks = params.callbacks;
    this.reducedMotionQuery = window.matchMedia('(prefers-reduced-motion: reduce)');

    for (const g of params.games) {
      this.gamesById.set(g.id, g);
    }

    // Create WebGL renderer with antialias fallback for software WebGL stability.
    let renderer: THREE.WebGLRenderer;
    try {
      renderer = new THREE.WebGLRenderer({
        canvas: this.canvas,
        antialias: true,
        powerPreference: 'high-performance',
      });
    } catch {
      renderer = new THREE.WebGLRenderer({
        canvas: this.canvas,
        antialias: false,
      });
    }
    this.renderer = renderer;
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    this.renderer.shadowMap.enabled = false;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.12;
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;

    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color('#050811');
    this.fog = new THREE.FogExp2('#060a14', DIORAMA_FOG_DENSITY);
    this.scene.fog = this.fog;

    this.playerPos = { x: this.layout.spawn.position.x, z: this.layout.spawn.position.z };
    this.playerYaw = this.layout.spawn.yaw;
    this.playerFacingYaw = this.playerYaw + Math.PI;

    this.camera = new THREE.PerspectiveCamera(DIORAMA_FOV, 16 / 9, 0.1, 95);
    this.camera.rotation.order = 'YXZ';

    const initialRig = computeDioramaCameraRig(this.playerPos, this.layout, this.dioramaOrbitYaw);
    this.camera.position.set(initialRig.position.x, initialRig.position.y, initialRig.position.z);
    this.camera.lookAt(initialRig.target.x, initialRig.target.y, initialRig.target.z);

    this.returnPose = {
      position: new THREE.Vector3(this.playerPos.x, PLAYER_EYE_HEIGHT, this.playerPos.z),
      yaw: this.playerYaw,
      pitch: this.playerPitch,
    };

    // Build cutaway hall, jukebox, player avatar, and cabinets
    this.hall = buildArcadeHall(this.layout);
    this.hall.setCutawayMode(true);
    this.scene.add(this.hall.group);

    this.jukebox = buildJukebox(this.layout.jukebox);
    this.scene.add(this.jukebox.group);
    this.interactiveMeshes.push(this.jukebox.group);

    this.avatar = buildPlayerAvatar();
    this.avatar.update(0.016, 0, 0, this.playerFacingYaw, this.playerPos);
    this.scene.add(this.avatar.group);
    this.scene.add(this.avatar.markerGroup);

    for (const placement of this.layout.cabinets) {
      if (placement.kind === 'playable' && placement.gameIndex !== undefined) {
        const game = params.games[placement.gameIndex];
        if (!game) continue;
        const built = buildPlayableCabinet(
          placement,
          game,
          params.initialStats[game.id],
        );
        this.cabinets.push(built);
        this.cabinetsById.set(built.id, built);
        this.scene.add(built.group);
        this.interactiveMeshes.push(built.group);
      } else if (placement.kind === 'mystery' && placement.mysteryIndex !== undefined) {
        const spec = params.mysteries[placement.mysteryIndex];
        if (!spec) continue;
        const built = buildMysteryCabinet(placement, spec);
        this.cabinets.push(built);
        this.cabinetsById.set(built.id, built);
        this.scene.add(built.group);
        this.interactiveMeshes.push(built.group);
      }
    }

    // Dynamic accent light that tracks the hovered or nearest playable cabinet.
    this.accentLight = new THREE.PointLight('#00f0ff', 0, 6.5, 1.5);
    this.accentLight.position.set(0, 2.2, 0);
    this.scene.add(this.accentLight);

    this.bindEvents();
    this.resize();
    this.callbacks.onViewModeChange?.(this.viewMode);
    this.renderSingleFrame();
    this.startLoop();
  }

  getViewMode(): ViewMode {
    return this.viewMode;
  }

  toggleViewMode(): ViewMode {
    const next: ViewMode = this.viewMode === 'DIORAMA' ? 'FIRST_PERSON' : 'DIORAMA';
    this.setViewMode(next);
    return next;
  }

  setViewMode(mode: ViewMode): void {
    if (this.viewMode === mode) return;
    this.viewMode = mode;
    this.walkTarget = null;
    this.avatar.setWalkMarker(null);
    this.clearHeldKeys();

    const isDiorama = mode === 'DIORAMA';
    this.hall.setCutawayMode(isDiorama);
    this.fog.density = isDiorama ? DIORAMA_FOG_DENSITY : FP_FOG_DENSITY;

    if (isDiorama) {
      const rig = computeDioramaCameraRig(this.playerPos, this.layout, this.dioramaOrbitYaw);
      const endPos = new THREE.Vector3(rig.position.x, rig.position.y, rig.position.z);
      const target = new THREE.Vector3(rig.target.x, rig.target.y, rig.target.z);
      const endQuat = computeLookAtQuaternion(endPos, target);
      this.avatar.group.visible = true;
      this.startCameraTween(endPos, endQuat, DIORAMA_FOV, 450, easeOutCubic, () => {
        this.syncProximityPrompt(true);
      });
    } else {
      // Align 1st-person look direction with avatar facing (+Z avatar -> -Z camera)
      this.playerYaw = this.playerFacingYaw + Math.PI;
      this.playerPitch = -0.04;
      const endPos = new THREE.Vector3(this.playerPos.x, PLAYER_EYE_HEIGHT, this.playerPos.z);
      const endQuat = computeQuaternionFromYawPitch(this.playerYaw, this.playerPitch);
      this.startCameraTween(endPos, endQuat, FIRST_PERSON_FOV, 450, easeOutCubic, () => {
        this.camera.position.copy(endPos);
        this.camera.rotation.set(this.playerPitch, this.playerYaw, 0);
        this.avatar.group.visible = false;
        this.syncProximityPrompt(true);
      });
    }

    this.callbacks.onViewModeChange?.(mode);
  }

  private getDuration(ms: number): number {
    return (this.reducedMotionQuery.matches ? 120 : ms) / 1000;
  }

  private startCameraTween(
    endPos: THREE.Vector3,
    endQuat: THREE.Quaternion,
    endFov: number,
    durationMs: number,
    ease: (t: number) => number,
    onComplete: () => void,
  ): void {
    this.tweenEase = ease;
    this.activeTween = {
      startPos: this.camera.position.clone(),
      endPos,
      startQuat: this.camera.quaternion.clone(),
      endQuat,
      startFov: this.camera.fov,
      endFov,
      elapsed: 0,
      durationSec: this.getDuration(durationMs),
      onComplete,
    };
  }

  private bindEvents(): void {
    window.addEventListener('resize', this.handleResize);
    window.addEventListener('keydown', this.handleKeyDown);
    window.addEventListener('keyup', this.handleKeyUp);
    window.addEventListener('blur', this.handleBlur);
    this.canvas.addEventListener('pointerdown', this.handlePointerDown);
    window.addEventListener('pointermove', this.handlePointerMove);
    window.addEventListener('pointerup', this.handlePointerUp);
    this.canvas.addEventListener('pointerleave', this.handlePointerLeave);
  }

  private readonly handleResize = (): void => {
    this.resize();
  };

  resize(): void {
    const parent = this.canvas.parentElement;
    const width = Math.max(1, parent ? parent.clientWidth : window.innerWidth);
    const height = Math.max(1, parent ? parent.clientHeight : window.innerHeight);
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    this.renderer.setSize(width, height, false);
    this.camera.aspect = width / height;
    this.camera.updateProjectionMatrix();
    if (this.rafId === null) {
      this.renderSingleFrame();
    }
  }

  private readonly handleKeyDown = (event: KeyboardEvent): void => {
    if (!this.callbacks.isMovementAllowed()) return;
    const code = event.code;
    if (
      code === 'KeyW' ||
      code === 'KeyA' ||
      code === 'KeyS' ||
      code === 'KeyD' ||
      code === 'KeyQ' ||
      code === 'KeyE' ||
      code === 'ArrowUp' ||
      code === 'ArrowDown' ||
      code === 'ArrowLeft' ||
      code === 'ArrowRight'
    ) {
      if (code !== 'KeyQ' && code !== 'KeyE') {
        this.walkTarget = null;
        this.avatar.setWalkMarker(null);
      }
      if (this.activeTween) {
        this.activeTween = null;
        if (this.viewMode === 'FIRST_PERSON') {
          this.avatar.group.visible = false;
        }
      }
      this.pressedKeys.add(code);
      if (code.startsWith('Arrow')) {
        event.preventDefault();
      }
    }
  };

  private readonly handleKeyUp = (event: KeyboardEvent): void => {
    this.pressedKeys.delete(event.code);
  };

  private readonly handleBlur = (): void => {
    this.pressedKeys.clear();
    this.isPointerDown = false;
    this.isDragging = false;
  };

  clearHeldKeys(): void {
    this.pressedKeys.clear();
    this.isPointerDown = false;
    this.isDragging = false;
  }

  private updatePointerNdc(clientX: number, clientY: number): void {
    const rect = this.canvas.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return;
    this.pointerNdc.x = ((clientX - rect.left) / rect.width) * 2 - 1;
    this.pointerNdc.y = -((clientY - rect.top) / rect.height) * 2 + 1;
  }

  private raycastInteractive(clientX: number, clientY: number): THREE.Object3D | null {
    this.updatePointerNdc(clientX, clientY);
    this.raycaster.setFromCamera(this.pointerNdc, this.camera);
    const hits = this.raycaster.intersectObjects(this.interactiveMeshes, true);
    if (hits.length === 0) return null;
    const first = hits[0]?.object;
    if (!first) return null;
    if (first.userData.cabinetId || first.userData.isJukebox) {
      return first;
    }
    return null;
  }

  private raycastFloor(clientX: number, clientY: number): Vec2 | null {
    this.updatePointerNdc(clientX, clientY);
    this.raycaster.setFromCamera(this.pointerNdc, this.camera);
    const hits = this.raycaster.intersectObject(this.hall.floorMesh, false);
    const point = hits[0]?.point;
    if (!point) return null;
    return clampPlayerPosition({ x: point.x, z: point.z }, this.layout);
  }

  private readonly handlePointerDown = (event: PointerEvent): void => {
    if (!this.callbacks.isMovementAllowed() || event.button !== 0) return;
    this.isPointerDown = true;
    this.isDragging = false;
    this.pointerDownX = event.clientX;
    this.pointerDownY = event.clientY;
    this.lastPointerX = event.clientX;
    this.lastPointerY = event.clientY;
  };

  private readonly handlePointerMove = (event: PointerEvent): void => {
    if (!this.callbacks.isMovementAllowed()) {
      this.setHoveredCabinet(null, null);
      return;
    }

    if (this.isPointerDown) {
      const totalDist = Math.hypot(
        event.clientX - this.pointerDownX,
        event.clientY - this.pointerDownY,
      );
      if (totalDist >= DRAG_THRESHOLD_PX) {
        this.isDragging = true;
        this.activeTween = null;
      }
      if (this.isDragging) {
        const dx = event.clientX - this.lastPointerX;
        const dy = event.clientY - this.lastPointerY;
        if (this.viewMode === 'DIORAMA') {
          this.dioramaOrbitYaw = THREE.MathUtils.clamp(
            this.dioramaOrbitYaw - dx * ORBIT_DRAG_SENS,
            -DIORAMA_ORBIT_LIMIT,
            DIORAMA_ORBIT_LIMIT,
          );
        } else {
          this.playerYaw -= dx * MOUSE_LOOK_SENS;
          this.playerFacingYaw = this.playerYaw + Math.PI;
          this.playerPitch = THREE.MathUtils.clamp(
            this.playerPitch - dy * MOUSE_LOOK_SENS,
            -PITCH_LIMIT,
            PITCH_LIMIT,
          );
          this.camera.rotation.set(this.playerPitch, this.playerYaw, 0);
        }
      }
      this.lastPointerX = event.clientX;
      this.lastPointerY = event.clientY;
      return;
    }

    const hit = this.raycastInteractive(event.clientX, event.clientY);
    if (!hit) {
      this.setHoveredCabinet(null, null);
      return;
    }
    if (hit.userData.isJukebox) {
      this.setHoveredCabinet(null, {
        kind: 'jukebox',
        label: this.callbacks.isMuted() ? 'Jukebox — Click to Unmute [M]' : 'Jukebox — Click to Mute [M]',
      });
      return;
    }
    const cabId = hit.userData.cabinetId as string | undefined;
    const cab = cabId ? this.cabinetsById.get(cabId) : undefined;
    if (!cab) {
      this.setHoveredCabinet(null, null);
      return;
    }
    if (cab.game) {
      this.setHoveredCabinet(cab.id, {
        kind: 'playable',
        label: `${cab.game.title} — Click to Walk Over`,
        cabinetId: cab.id,
        gameId: cab.game.id,
      });
    } else if (cab.mystery) {
      this.setHoveredCabinet(cab.id, {
        kind: 'mystery',
        label: `${cab.mystery.label} — ${cab.mystery.sublabel}`,
        cabinetId: cab.id,
      });
    }
  };

  private readonly handlePointerUp = (event: PointerEvent): void => {
    const wasClick = this.isPointerDown && !this.isDragging;
    this.isPointerDown = false;
    this.isDragging = false;

    if (!wasClick || !this.callbacks.isMovementAllowed()) return;

    const hit = this.raycastInteractive(event.clientX, event.clientY);
    if (hit) {
      if (hit.userData.isJukebox) {
        this.callbacks.onJukeboxClicked();
        return;
      }
      const cabId = hit.userData.cabinetId as string | undefined;
      const cab = cabId ? this.cabinetsById.get(cabId) : undefined;
      if (cab) {
        this.callbacks.onCabinetClicked(cab.placement, cab.game ?? null);
        return;
      }
    }

    // In 2.5D diorama mode, clicking any open floor tile walks the avatar there.
    if (this.viewMode === 'DIORAMA') {
      const floorPoint = this.raycastFloor(event.clientX, event.clientY);
      if (floorPoint) {
        this.walkTarget = { destination: floorPoint, stuckTime: 0 };
        this.avatar.setWalkMarker(floorPoint);
      }
    }
  };

  private readonly handlePointerLeave = (): void => {
    if (!this.isPointerDown) {
      this.setHoveredCabinet(null, null);
    }
  };

  private setHoveredCabinet(cabinetId: string | null, hover: HoverTarget | null): void {
    if (this.hoveredCabinetId !== cabinetId) {
      if (this.hoveredCabinetId) {
        this.cabinetsById.get(this.hoveredCabinetId)?.setHighlighted(false);
      }
      this.hoveredCabinetId = cabinetId;
      if (cabinetId) {
        const cab = this.cabinetsById.get(cabinetId);
        cab?.setHighlighted(true);
      }
    }

    const key = hover ? `${hover.kind}:${hover.cabinetId ?? ''}:${hover.label}` : null;
    if (key !== this.lastHoverKey) {
      this.lastHoverKey = key;
      this.canvas.classList.toggle('is-hovering-interactive', hover !== null);
      this.callbacks.onHoverChange(hover);
    }
  }

  approachCabinet(cabinetId: string, onComplete?: () => void): void {
    const cab = this.cabinetsById.get(cabinetId);
    if (!cab) return;

    const dest: Vec2 = {
      x: cab.placement.approachPosition.x,
      z: cab.placement.approachPosition.z,
    };
    const facingTowardScreen = computeAvatarFacingYaw(
      dest,
      { x: cab.placement.screenPosition.x, z: cab.placement.screenPosition.z },
      cab.placement.approachYaw + Math.PI,
    );

    if (this.viewMode === 'DIORAMA') {
      this.activeTween = null;
      this.walkTarget = {
        destination: dest,
        finalFacingYaw: facingTowardScreen,
        stuckTime: 0,
        onArrive: () => {
          this.syncProximityPrompt(true);
          onComplete?.();
        },
      };
      this.avatar.setWalkMarker(dest);
      return;
    }

    const endPos = new THREE.Vector3(
      cab.placement.approachPosition.x,
      cab.placement.approachPosition.y,
      cab.placement.approachPosition.z,
    );
    const lookTarget = new THREE.Vector3(
      cab.placement.screenPosition.x,
      cab.placement.screenPosition.y - 0.04,
      cab.placement.screenPosition.z,
    );
    const endQuat = computeLookAtQuaternion(endPos, lookTarget);

    this.startCameraTween(endPos, endQuat, FIRST_PERSON_FOV, 520, easeOutCubic, () => {
      const euler = new THREE.Euler().setFromQuaternion(endQuat, 'YXZ');
      this.playerYaw = euler.y;
      this.playerPitch = THREE.MathUtils.clamp(euler.x, -PITCH_LIMIT, PITCH_LIMIT);
      this.playerPos = { x: endPos.x, z: endPos.z };
      this.playerFacingYaw = facingTowardScreen;
      this.camera.position.copy(endPos);
      this.camera.rotation.set(this.playerPitch, this.playerYaw, 0);
      this.avatar.group.visible = false;
      this.syncProximityPrompt(true);
      onComplete?.();
    });
  }

  zoomIntoCabinet(gameId: string, onComplete: () => void): void {
    const cab = this.cabinets.find((c) => c.game?.id === gameId);
    if (!cab) {
      onComplete();
      return;
    }

    this.clearHeldKeys();
    this.walkTarget = null;
    this.avatar.setWalkMarker(null);
    this.setHoveredCabinet(null, null);

    // Move avatar into standing position right in front of the chosen cabinet.
    this.playerPos = {
      x: cab.placement.approachPosition.x,
      z: cab.placement.approachPosition.z,
    };
    this.playerFacingYaw = computeAvatarFacingYaw(
      this.playerPos,
      { x: cab.placement.screenPosition.x, z: cab.placement.screenPosition.z },
      cab.placement.approachYaw + Math.PI,
    );
    this.playerYaw = cab.placement.approachYaw;
    this.playerPitch = -0.05;
    this.avatar.update(0.016, this.elapsedTime, 0, this.playerFacingYaw, this.playerPos);

    // Record 1st-person return pose directly in front of the selected cabinet.
    this.returnPose = {
      position: new THREE.Vector3(
        cab.placement.approachPosition.x,
        cab.placement.approachPosition.y,
        cab.placement.approachPosition.z,
      ),
      yaw: cab.placement.approachYaw,
      pitch: -0.05,
    };

    const endPos = new THREE.Vector3(
      cab.placement.zoomCameraPosition.x,
      cab.placement.zoomCameraPosition.y,
      cab.placement.zoomCameraPosition.z,
    );
    const screenTarget = new THREE.Vector3(
      cab.placement.screenPosition.x,
      cab.placement.screenPosition.y,
      cab.placement.screenPosition.z,
    );
    const endQuat = computeLookAtQuaternion(endPos, screenTarget);

    this.startCameraTween(endPos, endQuat, 54, 650, easeInOutCubic, () => {
      this.camera.position.copy(endPos);
      this.camera.quaternion.copy(endQuat);
      this.avatar.group.visible = false;
      onComplete();
    });
  }

  zoomOutFromCabinet(onComplete: () => void): void {
    this.clearHeldKeys();
    this.resumeLoop();

    if (this.viewMode === 'DIORAMA') {
      this.hall.setCutawayMode(true);
      this.fog.density = DIORAMA_FOG_DENSITY;
      this.avatar.group.visible = true;
      const rig = computeDioramaCameraRig(this.playerPos, this.layout, this.dioramaOrbitYaw);
      const endPos = new THREE.Vector3(rig.position.x, rig.position.y, rig.position.z);
      const target = new THREE.Vector3(rig.target.x, rig.target.y, rig.target.z);
      const endQuat = computeLookAtQuaternion(endPos, target);

      this.startCameraTween(endPos, endQuat, DIORAMA_FOV, 550, easeOutCubic, () => {
        this.camera.position.copy(endPos);
        this.camera.quaternion.copy(endQuat);
        this.syncProximityPrompt(true);
        onComplete();
      });
      return;
    }

    this.hall.setCutawayMode(false);
    this.fog.density = FP_FOG_DENSITY;
    const endPos = this.returnPose.position.clone();
    const endQuat = computeQuaternionFromYawPitch(this.returnPose.yaw, this.returnPose.pitch);

    this.startCameraTween(endPos, endQuat, FIRST_PERSON_FOV, 550, easeOutCubic, () => {
      this.playerYaw = this.returnPose.yaw;
      this.playerPitch = this.returnPose.pitch;
      this.playerPos = { x: endPos.x, z: endPos.z };
      this.playerFacingYaw = this.playerYaw + Math.PI;
      this.camera.position.copy(endPos);
      this.camera.rotation.set(this.playerPitch, this.playerYaw, 0);
      this.avatar.group.visible = false;
      this.syncProximityPrompt(true);
      onComplete();
    });
  }

  refreshCabinetStats(gameId: string, stats: GamePlayStats): void {
    const cab = this.cabinets.find((c) => c.game?.id === gameId);
    cab?.attractScreen?.refreshStats(stats);
  }

  pauseLoop(): void {
    if (this.rafId !== null) {
      window.cancelAnimationFrame(this.rafId);
      this.rafId = null;
      this.callbacks.onLoopStateChange(false);
    }
  }

  resumeLoop(): void {
    if (this.disposed) return;
    if (this.rafId !== null) return;
    // Reset frame clock to avoid delta-time jump after pausing during iframe gameplay.
    this.lastFrameTime = performance.now();
    this.resize();
    this.callbacks.onLoopStateChange(true);
    this.rafId = window.requestAnimationFrame(this.tick);
  }

  private startLoop(): void {
    this.lastFrameTime = performance.now();
    this.callbacks.onLoopStateChange(true);
    this.rafId = window.requestAnimationFrame(this.tick);
  }

  private readonly tick = (now: number): void => {
    if (this.disposed) return;
    const rawDt = (now - this.lastFrameTime) / 1000;
    this.lastFrameTime = now;
    const dt = Math.min(0.05, Math.max(0.001, rawDt));
    this.elapsedTime += dt;

    this.avatarMoveRatio = 0;

    if (this.activeTween) {
      this.activeTween.elapsed += dt;
      const t = Math.min(1, this.activeTween.elapsed / Math.max(0.001, this.activeTween.durationSec));
      const e = this.tweenEase(t);
      this.camera.position.lerpVectors(this.activeTween.startPos, this.activeTween.endPos, e);
      this.camera.quaternion.slerpQuaternions(
        this.activeTween.startQuat,
        this.activeTween.endQuat,
        e,
      );
      const nextFov = THREE.MathUtils.lerp(this.activeTween.startFov, this.activeTween.endFov, e);
      if (Math.abs(this.camera.fov - nextFov) > 0.01) {
        this.camera.fov = nextFov;
        this.camera.updateProjectionMatrix();
      }
      if (t >= 1) {
        const done = this.activeTween.onComplete;
        this.activeTween = null;
        done();
      }
    } else if (this.callbacks.isMovementAllowed()) {
      if (this.viewMode === 'DIORAMA') {
        this.updateDioramaMovement(dt);
      } else {
        this.updateFirstPersonMovement(dt);
      }
    }

    // Hide avatar whenever camera is inside its head/body sphere (1P or zoomed CRT)
    this.headCheckPos.set(this.playerPos.x, 1.25, this.playerPos.z);
    const camDistToHead = this.camera.position.distanceTo(this.headCheckPos);
    this.avatar.group.visible =
      this.viewMode === 'DIORAMA' && camDistToHead >= 0.9;
    this.avatar.update(
      dt,
      this.elapsedTime,
      this.avatarMoveRatio,
      this.playerFacingYaw,
      this.playerPos,
    );

    this.hall.update(dt, this.elapsedTime);
    this.jukebox.update(dt, this.elapsedTime, this.callbacks.isMuted());
    for (const cab of this.cabinets) {
      cab.update(dt, this.elapsedTime);
    }

    this.updateAccentLight();
    this.syncProximityPrompt(false);
    this.renderer.render(this.scene, this.camera);

    if (this.rafId !== null) {
      this.rafId = window.requestAnimationFrame(this.tick);
    }
  };

  private updateDioramaMovement(dt: number): void {
    if (this.pressedKeys.has('KeyQ')) {
      this.dioramaOrbitYaw = THREE.MathUtils.clamp(
        this.dioramaOrbitYaw + ORBIT_SPEED * dt,
        -DIORAMA_ORBIT_LIMIT,
        DIORAMA_ORBIT_LIMIT,
      );
    }
    if (this.pressedKeys.has('KeyE')) {
      this.dioramaOrbitYaw = THREE.MathUtils.clamp(
        this.dioramaOrbitYaw - ORBIT_SPEED * dt,
        -DIORAMA_ORBIT_LIMIT,
        DIORAMA_ORBIT_LIMIT,
      );
    }

    let screenRight = 0;
    let screenUp = 0;
    if (this.pressedKeys.has('KeyW') || this.pressedKeys.has('ArrowUp')) screenUp += 1;
    if (this.pressedKeys.has('KeyS') || this.pressedKeys.has('ArrowDown')) screenUp -= 1;
    if (this.pressedKeys.has('KeyD') || this.pressedKeys.has('ArrowRight')) screenRight += 1;
    if (this.pressedKeys.has('KeyA') || this.pressedKeys.has('ArrowLeft')) screenRight -= 1;

    if (screenRight !== 0 || screenUp !== 0) {
      this.walkTarget = null;
      this.avatar.setWalkMarker(null);
      const len = Math.hypot(screenRight, screenUp);
      const nr = screenRight / len;
      const nu = screenUp / len;

      // Screen-aligned basis rotated gently by diorama orbit angle
      const sinO = Math.sin(this.dioramaOrbitYaw);
      const cosO = Math.cos(this.dioramaOrbitYaw);
      const fx = -sinO;
      const fz = -cosO;
      const rx = cosO;
      const rz = -sinO;

      const worldDx = rx * nr + fx * nu;
      const worldDz = rz * nr + fz * nu;
      const rawX = this.playerPos.x + worldDx * WALK_SPEED_DIORAMA * dt;
      const rawZ = this.playerPos.z + worldDz * WALK_SPEED_DIORAMA * dt;
      const next = clampPlayerPosition({ x: rawX, z: rawZ }, this.layout);
      const moved = Math.hypot(next.x - this.playerPos.x, next.z - this.playerPos.z);

      this.playerPos = next;
      this.playerFacingYaw = computeAvatarFacingYaw(
        { x: 0, z: 0 },
        { x: worldDx, z: worldDz },
        this.playerFacingYaw,
      );
      this.avatarMoveRatio = Math.min(1, moved / Math.max(1e-4, WALK_SPEED_DIORAMA * dt));
    } else if (this.walkTarget) {
      const target = this.walkTarget;
      const step = stepWalkToward(
        this.playerPos,
        target.destination,
        AUTO_WALK_SPEED,
        dt,
        this.layout,
      );
      this.playerPos = step.position;
      if (step.facingYaw !== null) {
        this.playerFacingYaw = step.facingYaw;
      }
      this.avatarMoveRatio = step.movedDistance > 1e-4 ? 1 : 0;

      if (step.movedDistance < 0.002) {
        target.stuckTime += dt;
      } else {
        target.stuckTime = 0;
      }

      if (step.arrived || target.stuckTime > 0.18) {
        const done = target.onArrive;
        if (target.finalFacingYaw !== undefined) {
          this.playerFacingYaw = target.finalFacingYaw;
        }
        this.walkTarget = null;
        this.avatar.setWalkMarker(null);
        done?.();
      }
    }

    const rig = computeDioramaCameraRig(this.playerPos, this.layout, this.dioramaOrbitYaw);
    this.dioramaDesiredPos.set(rig.position.x, rig.position.y, rig.position.z);
    this.dioramaDesiredTarget.set(rig.target.x, rig.target.y, rig.target.z);

    const smooth = 1 - Math.exp(-8 * dt);
    this.camera.position.lerp(this.dioramaDesiredPos, smooth);
    if (Math.abs(this.camera.fov - DIORAMA_FOV) > 0.01) {
      this.camera.fov = THREE.MathUtils.lerp(this.camera.fov, DIORAMA_FOV, smooth);
      this.camera.updateProjectionMatrix();
    }
    this.camera.lookAt(this.dioramaDesiredTarget);
  }

  private updateFirstPersonMovement(dt: number): void {
    if (this.pressedKeys.has('KeyQ')) this.playerYaw += TURN_SPEED * dt;
    if (this.pressedKeys.has('KeyE')) this.playerYaw -= TURN_SPEED * dt;

    let forwardInput = 0;
    let strafeInput = 0;
    if (this.pressedKeys.has('KeyW') || this.pressedKeys.has('ArrowUp')) forwardInput += 1;
    if (this.pressedKeys.has('KeyS') || this.pressedKeys.has('ArrowDown')) forwardInput -= 1;
    if (this.pressedKeys.has('KeyD') || this.pressedKeys.has('ArrowRight')) strafeInput += 1;
    if (this.pressedKeys.has('KeyA') || this.pressedKeys.has('ArrowLeft')) strafeInput -= 1;

    if (forwardInput !== 0 || strafeInput !== 0) {
      const len = Math.hypot(forwardInput, strafeInput);
      const nf = forwardInput / len;
      const ns = strafeInput / len;

      const fx = -Math.sin(this.playerYaw);
      const fz = -Math.cos(this.playerYaw);
      const rx = Math.cos(this.playerYaw);
      const rz = -Math.sin(this.playerYaw);

      const moveDist = WALK_SPEED_FP * dt;
      const rawX = this.playerPos.x + (fx * nf + rx * ns) * moveDist;
      const rawZ = this.playerPos.z + (fz * nf + rz * ns) * moveDist;

      this.playerPos = clampPlayerPosition({ x: rawX, z: rawZ }, this.layout);
      this.camera.position.x = this.playerPos.x;
      this.camera.position.z = this.playerPos.z;
    }

    this.playerFacingYaw = this.playerYaw + Math.PI;
    this.camera.rotation.set(this.playerPitch, this.playerYaw, 0);
  }

  private updateAccentLight(): void {
    const targetId = this.hoveredCabinetId ?? this.lastNearestId;
    const cab = targetId ? this.cabinetsById.get(targetId) : undefined;
    if (!cab || !cab.game) {
      this.accentLight.intensity = 0;
      return;
    }
    this.accentLight.color.set(cab.game.theme.primary);
    this.accentLight.intensity = this.hoveredCabinetId === cab.id ? 14 : 9;
    this.accentLight.position.set(
      cab.placement.position.x + cab.placement.forward.x * 1.1,
      2.2,
      cab.placement.position.z + cab.placement.forward.z * 1.1,
    );
  }

  private syncProximityPrompt(force: boolean): void {
    const nearest = findNearestInteractableCabinet(this.playerPos, this.layout);
    const nextId = nearest?.id ?? null;
    if (!force && nextId === this.lastNearestId) return;
    this.lastNearestId = nextId;
    const game = nextId ? this.gamesById.get(nextId) ?? null : null;
    this.callbacks.onNearestCabinetChange(nearest, game);
  }

  private renderSingleFrame(): void {
    this.renderer.render(this.scene, this.camera);
  }

  getNearestCabinet(): CabinetPlacement | null {
    if (!this.lastNearestId) return null;
    return this.cabinetsById.get(this.lastNearestId)?.placement ?? null;
  }

  dispose(): void {
    this.disposed = true;
    this.pauseLoop();
    window.removeEventListener('resize', this.handleResize);
    window.removeEventListener('keydown', this.handleKeyDown);
    window.removeEventListener('keyup', this.handleKeyUp);
    window.removeEventListener('blur', this.handleBlur);
    this.canvas.removeEventListener('pointerdown', this.handlePointerDown);
    window.removeEventListener('pointermove', this.handlePointerMove);
    window.removeEventListener('pointerup', this.handlePointerUp);
    this.canvas.removeEventListener('pointerleave', this.handlePointerLeave);

    this.hall.dispose();
    this.jukebox.dispose();
    this.avatar.dispose();
    for (const cab of this.cabinets) {
      cab.dispose();
    }
    this.renderer.dispose();
  }
}
