export type ArcadeMode = 'EXPLORING' | 'ZOOMING_IN' | 'PLAYING' | 'ZOOMING_OUT';

export interface GamePlayStats {
  timesPlayed: number;
  totalPlayTimeMs: number;
  lastPlayedAt: number | null;
}

export interface StorageLike {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
}

export const STATS_STORAGE_KEY = 'neon-arcade-hub:stats:v1';
export const MUTE_STORAGE_KEY = 'neon-arcade-hub:muted:v1';

const EMPTY_STATS: GamePlayStats = {
  timesPlayed: 0,
  totalPlayTimeMs: 0,
  lastPlayedAt: null,
};

function getDefaultStorage(): StorageLike | null {
  try {
    if (typeof window !== 'undefined' && window.localStorage) {
      return window.localStorage;
    }
  } catch {
    return null;
  }
  return null;
}

function sanitizeStatsEntry(value: unknown): GamePlayStats | null {
  if (!value || typeof value !== 'object') return null;
  const record = value as Record<string, unknown>;
  const timesPlayed =
    typeof record.timesPlayed === 'number' && Number.isFinite(record.timesPlayed) && record.timesPlayed >= 0
      ? Math.floor(record.timesPlayed)
      : 0;
  const totalPlayTimeMs =
    typeof record.totalPlayTimeMs === 'number' &&
    Number.isFinite(record.totalPlayTimeMs) &&
    record.totalPlayTimeMs >= 0
      ? Math.floor(record.totalPlayTimeMs)
      : 0;
  const lastPlayedAt =
    typeof record.lastPlayedAt === 'number' && Number.isFinite(record.lastPlayedAt)
      ? Math.floor(record.lastPlayedAt)
      : null;

  return { timesPlayed, totalPlayTimeMs, lastPlayedAt };
}

export class PlayStatsStore {
  private readonly storage: StorageLike | null;
  private statsMap: Record<string, GamePlayStats> = {};
  private muted = false;

  constructor(storage: StorageLike | null = getDefaultStorage()) {
    this.storage = storage;
    this.load();
  }

  private load(): void {
    if (!this.storage) return;
    try {
      const rawStats = this.storage.getItem(STATS_STORAGE_KEY);
      if (rawStats) {
        const parsed: unknown = JSON.parse(rawStats);
        if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
          const next: Record<string, GamePlayStats> = {};
          for (const [id, entry] of Object.entries(parsed as Record<string, unknown>)) {
            const clean = sanitizeStatsEntry(entry);
            if (clean) next[id] = clean;
          }
          this.statsMap = next;
        }
      }
    } catch {
      this.statsMap = {};
    }

    try {
      const rawMuted = this.storage.getItem(MUTE_STORAGE_KEY);
      if (rawMuted === 'true' || rawMuted === '1') {
        this.muted = true;
      } else if (rawMuted === 'false' || rawMuted === '0') {
        this.muted = false;
      }
    } catch {
      this.muted = false;
    }
  }

  private persistStats(): void {
    if (!this.storage) return;
    try {
      this.storage.setItem(STATS_STORAGE_KEY, JSON.stringify(this.statsMap));
    } catch {
      // Ignore storage quota or private-browsing failures.
    }
  }

  private persistMuted(): void {
    if (!this.storage) return;
    try {
      this.storage.setItem(MUTE_STORAGE_KEY, this.muted ? 'true' : 'false');
    } catch {
      // Ignore storage failures.
    }
  }

  getStats(gameId: string): GamePlayStats {
    const existing = this.statsMap[gameId];
    return existing ? { ...existing } : { ...EMPTY_STATS };
  }

  getAllStats(): Record<string, GamePlayStats> {
    const out: Record<string, GamePlayStats> = {};
    for (const [id, entry] of Object.entries(this.statsMap)) {
      out[id] = { ...entry };
    }
    return out;
  }

  recordPlayStart(gameId: string, nowMs = Date.now()): GamePlayStats {
    const current = this.statsMap[gameId] ?? { ...EMPTY_STATS };
    const updated: GamePlayStats = {
      timesPlayed: current.timesPlayed + 1,
      totalPlayTimeMs: current.totalPlayTimeMs,
      lastPlayedAt: nowMs,
    };
    this.statsMap[gameId] = updated;
    this.persistStats();
    return { ...updated };
  }

  recordPlayDuration(gameId: string, elapsedMs: number, nowMs = Date.now()): GamePlayStats {
    const safeDelta = Number.isFinite(elapsedMs) && elapsedMs > 0 ? Math.floor(elapsedMs) : 0;
    const current = this.statsMap[gameId] ?? { ...EMPTY_STATS };
    const updated: GamePlayStats = {
      timesPlayed: current.timesPlayed,
      totalPlayTimeMs: current.totalPlayTimeMs + safeDelta,
      lastPlayedAt: nowMs,
    };
    this.statsMap[gameId] = updated;
    this.persistStats();
    return { ...updated };
  }

  getMuted(): boolean {
    return this.muted;
  }

  setMuted(muted: boolean): void {
    this.muted = muted;
    this.persistMuted();
  }
}

export function formatPlayDuration(ms: number): string {
  const totalSeconds = Math.max(0, Math.floor(ms / 1000));
  if (totalSeconds < 60) {
    return `${totalSeconds}s`;
  }
  const hours = Math.floor(totalSeconds / 3600);
  const minutes = Math.floor((totalSeconds % 3600) / 60);
  const seconds = totalSeconds % 60;
  if (hours > 0) {
    return `${hours}h ${minutes}m`;
  }
  return `${minutes}m ${seconds}s`;
}

export interface ArcadeStateSnapshot {
  mode: ArcadeMode;
  activeGameId: string | null;
  directoryOpen: boolean;
  muted: boolean;
  isThreeLoopActive: boolean;
  isAmbienceActive: boolean;
  isIframeMounted: boolean;
}

type StateListener = (snapshot: ArcadeStateSnapshot) => void;

/**
 * Pure finite-state machine governing the cabinet cartridge lifecycle:
 *   EXPLORING -> ZOOMING_IN -> PLAYING -> ZOOMING_OUT -> EXPLORING
 */
export class ArcadeStateMachine {
  private mode: ArcadeMode = 'EXPLORING';
  private activeGameId: string | null = null;
  private directoryOpen = false;
  private sessionStartMs: number | null = null;
  private readonly statsStore: PlayStatsStore;
  private readonly listeners = new Set<StateListener>();

  constructor(statsStore: PlayStatsStore = new PlayStatsStore()) {
    this.statsStore = statsStore;
  }

  getStatsStore(): PlayStatsStore {
    return this.statsStore;
  }

  getMode(): ArcadeMode {
    return this.mode;
  }

  getActiveGameId(): string | null {
    return this.activeGameId;
  }

  isDirectoryOpen(): boolean {
    return this.directoryOpen;
  }

  isMuted(): boolean {
    return this.statsStore.getMuted();
  }

  get isThreeLoopActive(): boolean {
    return this.mode !== 'PLAYING';
  }

  get isAmbienceActive(): boolean {
    return this.mode !== 'PLAYING' && !this.statsStore.getMuted();
  }

  get isIframeMounted(): boolean {
    return this.mode === 'PLAYING' && this.activeGameId !== null;
  }

  getSnapshot(): ArcadeStateSnapshot {
    return {
      mode: this.mode,
      activeGameId: this.activeGameId,
      directoryOpen: this.directoryOpen,
      muted: this.statsStore.getMuted(),
      isThreeLoopActive: this.isThreeLoopActive,
      isAmbienceActive: this.isAmbienceActive,
      isIframeMounted: this.isIframeMounted,
    };
  }

  subscribe(listener: StateListener): () => void {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  }

  private emit(): void {
    const snap = this.getSnapshot();
    for (const listener of this.listeners) {
      listener(snap);
    }
  }

  setDirectoryOpen(open: boolean): boolean {
    if (open && this.mode !== 'EXPLORING') {
      return false;
    }
    if (this.directoryOpen === open) {
      return true;
    }
    this.directoryOpen = open;
    this.emit();
    return true;
  }

  toggleDirectory(): boolean {
    return this.setDirectoryOpen(!this.directoryOpen);
  }

  setMuted(muted: boolean): void {
    if (this.statsStore.getMuted() === muted) return;
    this.statsStore.setMuted(muted);
    this.emit();
  }

  toggleMute(): boolean {
    const next = !this.statsStore.getMuted();
    this.statsStore.setMuted(next);
    this.emit();
    return next;
  }

  startZoomIn(gameId: string): boolean {
    if (this.mode !== 'EXPLORING' || !gameId.trim()) {
      return false;
    }
    this.directoryOpen = false;
    this.activeGameId = gameId;
    this.mode = 'ZOOMING_IN';
    this.sessionStartMs = null;
    this.emit();
    return true;
  }

  completeZoomIn(nowMs = Date.now()): boolean {
    if (this.mode !== 'ZOOMING_IN' || !this.activeGameId) {
      return false;
    }
    this.mode = 'PLAYING';
    this.sessionStartMs = nowMs;
    this.statsStore.recordPlayStart(this.activeGameId, nowMs);
    this.emit();
    return true;
  }

  flushActiveSession(nowMs = Date.now()): number {
    if (this.mode !== 'PLAYING' || !this.activeGameId || this.sessionStartMs === null) {
      return 0;
    }
    const elapsed = Math.max(0, nowMs - this.sessionStartMs);
    this.statsStore.recordPlayDuration(this.activeGameId, elapsed, nowMs);
    this.sessionStartMs = nowMs;
    return elapsed;
  }

  startZoomOut(nowMs = Date.now()): boolean {
    if (this.mode !== 'PLAYING' || !this.activeGameId) {
      return false;
    }
    this.flushActiveSession(nowMs);
    this.sessionStartMs = null;
    this.mode = 'ZOOMING_OUT';
    this.emit();
    return true;
  }

  completeZoomOut(): boolean {
    if (this.mode !== 'ZOOMING_OUT') {
      return false;
    }
    this.mode = 'EXPLORING';
    this.activeGameId = null;
    this.sessionStartMs = null;
    this.emit();
    return true;
  }
}
