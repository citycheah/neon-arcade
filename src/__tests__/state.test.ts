import { describe, expect, it } from 'vitest';
import {
  ArcadeStateMachine,
  MUTE_STORAGE_KEY,
  PlayStatsStore,
  STATS_STORAGE_KEY,
  formatPlayDuration,
} from '../arcade/state';
import type { StorageLike } from '../arcade/state';

class MemoryStorage implements StorageLike {
  private readonly data = new Map<string, string>();
  getItem(key: string): string | null {
    return this.data.get(key) ?? null;
  }
  setItem(key: string, value: string): void {
    this.data.set(key, value);
  }
}

describe('PlayStatsStore', () => {
  it('persists play counts, elapsed time, and mute flag', () => {
    const storage = new MemoryStorage();
    const store = new PlayStatsStore(storage);

    expect(store.getStats('arena-game')).toEqual({
      timesPlayed: 0,
      totalPlayTimeMs: 0,
      lastPlayedAt: null,
    });

    store.recordPlayStart('arena-game', 1000);
    store.recordPlayDuration('arena-game', 45_000, 46_000);
    store.setMuted(true);

    // Reload from same backing storage to confirm persistence.
    const reloaded = new PlayStatsStore(storage);
    expect(reloaded.getStats('arena-game')).toEqual({
      timesPlayed: 1,
      totalPlayTimeMs: 45_000,
      lastPlayedAt: 46_000,
    });
    expect(reloaded.getMuted()).toBe(true);
    expect(storage.getItem(STATS_STORAGE_KEY)).toBeTruthy();
    expect(storage.getItem(MUTE_STORAGE_KEY)).toBe('true');
  });

  it('recovers cleanly from corrupt JSON in storage', () => {
    const storage = new MemoryStorage();
    storage.setItem(STATS_STORAGE_KEY, '{not-valid-json');
    const store = new PlayStatsStore(storage);
    expect(store.getAllStats()).toEqual({});
  });

  it('formats durations readably', () => {
    expect(formatPlayDuration(0)).toBe('0s');
    expect(formatPlayDuration(19_400)).toBe('19s');
    expect(formatPlayDuration(125_000)).toBe('2m 5s');
    expect(formatPlayDuration(3_720_000)).toBe('1h 2m');
  });
});

describe('ArcadeStateMachine', () => {
  it('runs the full cabinet lifecycle and tracks loop/audio/iframe invariants', () => {
    const storage = new MemoryStorage();
    const fsm = new ArcadeStateMachine(new PlayStatsStore(storage));

    expect(fsm.getMode()).toBe('EXPLORING');
    expect(fsm.isThreeLoopActive).toBe(true);
    expect(fsm.isAmbienceActive).toBe(true);
    expect(fsm.isIframeMounted).toBe(false);

    // Open directory, then launch -> directory auto-closes.
    expect(fsm.setDirectoryOpen(true)).toBe(true);
    expect(fsm.isDirectoryOpen()).toBe(true);

    expect(fsm.startZoomIn('arena-game')).toBe(true);
    expect(fsm.getMode()).toBe('ZOOMING_IN');
    expect(fsm.isDirectoryOpen()).toBe(false);
    expect(fsm.isThreeLoopActive).toBe(true);
    expect(fsm.isIframeMounted).toBe(false);

    // Cannot open directory while zooming or playing.
    expect(fsm.setDirectoryOpen(true)).toBe(false);
    // Cannot launch another game while zooming.
    expect(fsm.startZoomIn('tactical-game')).toBe(false);

    expect(fsm.completeZoomIn(10_000)).toBe(true);
    expect(fsm.getMode()).toBe('PLAYING');
    expect(fsm.isThreeLoopActive).toBe(false);
    expect(fsm.isAmbienceActive).toBe(false);
    expect(fsm.isIframeMounted).toBe(true);

    expect(fsm.startZoomOut(35_000)).toBe(true);
    expect(fsm.getMode()).toBe('ZOOMING_OUT');
    expect(fsm.isThreeLoopActive).toBe(true);
    expect(fsm.isAmbienceActive).toBe(true);
    expect(fsm.isIframeMounted).toBe(false);

    // Invalid early zoom-in rejected.
    expect(fsm.startZoomIn('arcade-game')).toBe(false);

    expect(fsm.completeZoomOut()).toBe(true);
    expect(fsm.getMode()).toBe('EXPLORING');
    expect(fsm.getActiveGameId()).toBeNull();

    const stats = fsm.getStatsStore().getStats('arena-game');
    expect(stats.timesPlayed).toBe(1);
    expect(stats.totalPlayTimeMs).toBe(25_000);
  });

  it('respects mute state for ambience getter', () => {
    const fsm = new ArcadeStateMachine(new PlayStatsStore(new MemoryStorage()));
    expect(fsm.isAmbienceActive).toBe(true);
    fsm.toggleMute();
    expect(fsm.isMuted()).toBe(true);
    expect(fsm.isAmbienceActive).toBe(false);
  });
});
