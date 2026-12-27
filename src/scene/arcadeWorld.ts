import * as THREE from 'three';
import {
  clampPlayerPosition,
  findNearestInteractableCabinet,
} from '../arcade/layout';
import type { CabinetPlacement, RoomLayout } from '../arcade/layout';
import type { GamePlayStats } from '../arcade/state';
import type { MysteryCabinetSpec, ResolvedArcadeGame } from '../registry/games';
import { buildArcadeHall } from './arcadeHall';
import type { BuiltArcadeHall } from './arcadeHall';
import { buildMysteryCabinet, buildPlayableCabinet } from './cabinet';
import type { BuiltCabinet } from './cabinet';
import { buildJukebox } from './jukebox';
import type { BuiltJukebox } from './jukebox';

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
  isMovementAllowed: () => boolean;
  isMuted: () => boolean;
}

interface ActiveTween {
  startPos: THREE.Vector3;
  endPos: THREE.Vector3;
  startQuat: THREE.Quaternion;
  endQuat: THREE.Quaternion;
  elapsed: number;
  durationSec: number;
  onComplete: () => void;
}

const WALK_SPEED = 4.6;
const TURN_SPEED = 1.95;
const PITCH_LIMIT = 0.52;
const MOUSE_LOOK_SENS = 0.0042;
const DRAG_THRESHOLD_PX = 6;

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
  private readonly camera: THREE.PerspectiveCamera;
  private readonly hall: BuiltArcadeHall;
  private readonly jukebox: BuiltJukebox;
  private readonly cabinets: BuiltCabinet[] = [];
  private readonly cabinetsById = new Map<string, BuiltCabinet>();
  private readonly interactiveMeshes: THREE.Object3D[] = [];
  private readonly accentLight: THREE.PointLight;

  private readonly raycaster = new THREE.Raycaster();
  private readonly pointerNdc = new THREE.Vector2();
  private readonly pressedKeys = new Set<string>();

  private playerYaw: number;
  private playerPitch = -0.04;
  private returnPose: CameraPose;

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
    this.renderer.toneMappingExposure = 1.08;
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;

    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color('#050811');
    this.scene.fog = new THREE.FogExp2('#060a14', 0.032);

    this.camera = new THREE.PerspectiveCamera(62, 16 / 9, 0.1, 60);
    this.camera.rotation.order = 'YXZ';
    this.playerYaw = this.layout.spawn.yaw;
    this.camera.position.set(
      this.layout.spawn.position.x,
      this.layout.spawn.position.y,
      this.layout.spawn.position.z,
    );
    this.camera.rotation.set(this.playerPitch, this.playerYaw, 0);

    this.returnPose = {
      position: this.camera.position.clone(),
      yaw: this.playerYaw,
      pitch: this.playerPitch,
    };

    // Build hall, jukebox, and cabinets
    this.hall = buildArcadeHall(this.layout);
    this.scene.add(this.hall.group);

    this.jukebox = buildJukebox(this.layout.jukebox);
    this.scene.add(this.jukebox.group);
    this.interactiveMeshes.push(this.jukebox.group);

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
    this.renderSingleFrame();
    this.startLoop();
  }

  private getDuration(ms: number): number {
    return (this.reducedMotionQuery.matches ? 120 : ms) / 1000;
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
      // Cancel active approach tween when player takes manual control.
      if (this.activeTween) {
        this.activeTween = null;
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
        this.playerYaw -= dx * MOUSE_LOOK_SENS;
        this.playerPitch = THREE.MathUtils.clamp(
          this.playerPitch - dy * MOUSE_LOOK_SENS,
          -PITCH_LIMIT,
          PITCH_LIMIT,
        );
        this.camera.rotation.set(this.playerPitch, this.playerYaw, 0);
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
        label: `${cab.game.title} — Click to Approach`,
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
    if (!hit) return;

    if (hit.userData.isJukebox) {
      this.callbacks.onJukeboxClicked();
      return;
    }

    const cabId = hit.userData.cabinetId as string | undefined;
    const cab = cabId ? this.cabinetsById.get(cabId) : undefined;
    if (cab) {
      this.callbacks.onCabinetClicked(cab.placement, cab.game ?? null);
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

    this.tweenEase = easeOutCubic;
    this.activeTween = {
      startPos: this.camera.position.clone(),
      endPos,
      startQuat: this.camera.quaternion.clone(),
      endQuat,
      elapsed: 0,
      durationSec: this.getDuration(520),
      onComplete: () => {
        const euler = new THREE.Euler().setFromQuaternion(endQuat, 'YXZ');
        this.playerYaw = euler.y;
        this.playerPitch = THREE.MathUtils.clamp(euler.x, -PITCH_LIMIT, PITCH_LIMIT);
        this.camera.position.copy(endPos);
        this.camera.rotation.set(this.playerPitch, this.playerYaw, 0);
        this.syncProximityPrompt(true);
        onComplete?.();
      },
    };
  }

  zoomIntoCabinet(gameId: string, onComplete: () => void): void {
    const cab = this.cabinets.find((c) => c.game?.id === gameId);
    if (!cab) {
      onComplete();
      return;
    }

    this.clearHeldKeys();
    this.setHoveredCabinet(null, null);

    // Record return pose directly in front of the selected cabinet.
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

    this.tweenEase = easeInOutCubic;
    this.activeTween = {
      startPos: this.camera.position.clone(),
      endPos,
      startQuat: this.camera.quaternion.clone(),
      endQuat,
      elapsed: 0,
      durationSec: this.getDuration(650),
      onComplete: () => {
        this.camera.position.copy(endPos);
        this.camera.quaternion.copy(endQuat);
        onComplete();
      },
    };
  }

  zoomOutFromCabinet(onComplete: () => void): void {
    this.clearHeldKeys();
    this.resumeLoop();

    const endPos = this.returnPose.position.clone();
    const endQuat = computeQuaternionFromYawPitch(this.returnPose.yaw, this.returnPose.pitch);

    this.tweenEase = easeOutCubic;
    this.activeTween = {
      startPos: this.camera.position.clone(),
      endPos,
      startQuat: this.camera.quaternion.clone(),
      endQuat,
      elapsed: 0,
      durationSec: this.getDuration(550),
      onComplete: () => {
        this.playerYaw = this.returnPose.yaw;
        this.playerPitch = this.returnPose.pitch;
        this.camera.position.copy(endPos);
        this.camera.rotation.set(this.playerPitch, this.playerYaw, 0);
        this.syncProximityPrompt(true);
        onComplete();
      },
    };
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
      if (t >= 1) {
        const done = this.activeTween.onComplete;
        this.activeTween = null;
        done();
      }
    } else if (this.callbacks.isMovementAllowed()) {
      this.updateFreeMovement(dt);
    }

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

  private updateFreeMovement(dt: number): void {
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

      const moveDist = WALK_SPEED * dt;
      const rawX = this.camera.position.x + (fx * nf + rx * ns) * moveDist;
      const rawZ = this.camera.position.z + (fz * nf + rz * ns) * moveDist;

      const clamped = clampPlayerPosition({ x: rawX, z: rawZ }, this.layout);
      this.camera.position.x = clamped.x;
      this.camera.position.z = clamped.z;
    }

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
    const nearest = findNearestInteractableCabinet(
      { x: this.camera.position.x, z: this.camera.position.z },
      this.layout,
    );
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
    for (const cab of this.cabinets) {
      cab.dispose();
    }
    this.renderer.dispose();
  }
}
