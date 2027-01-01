import './style.css';

import { computeRoomLayout } from './arcade/layout';
import type { ViewMode } from './arcade/diorama';
import {
  ArcadeStateMachine,
  PlayStatsStore,
  formatPlayDuration,
} from './arcade/state';
import { SynthAudioEngine } from './audio/synthAudio';
import {
  MYSTERY_CABINETS,
  REGISTERED_GAMES,
  resolveGames,
} from './registry/games';
import type { ResolvedArcadeGame } from './registry/games';
import { ArcadeWorld } from './scene/arcadeWorld';

function getEl<T extends HTMLElement>(id: string): T {
  const el = document.getElementById(id);
  if (!el) throw new Error(`Missing required DOM element #${id}`);
  return el as T;
}

const games = resolveGames(REGISTERED_GAMES);
const gamesById = new Map<string, ResolvedArcadeGame>(games.map((g) => [g.id, g]));
const layout = computeRoomLayout(REGISTERED_GAMES, MYSTERY_CABINETS);
const statsStore = new PlayStatsStore();
const stateMachine = new ArcadeStateMachine(statsStore);
const audio = new SynthAudioEngine(stateMachine.isMuted());

// DOM references
const appRoot = getEl<HTMLDivElement>('app');
const canvas = getEl<HTMLCanvasElement>('arcade-canvas');
const cabinetCountEl = getEl<HTMLSpanElement>('cabinet-count');
const btnDirectory = getEl<HTMLButtonElement>('btn-directory');
const btnViewMode = getEl<HTMLButtonElement>('btn-view-mode');
const viewModeLabel = getEl<HTMLSpanElement>('view-mode-label');
const btnMute = getEl<HTMLButtonElement>('btn-mute');
const muteIcon = getEl<HTMLSpanElement>('mute-icon');
const muteLabel = getEl<HTMLSpanElement>('mute-label');
const hoverPill = getEl<HTMLDivElement>('hover-pill');
const toastBanner = getEl<HTMLDivElement>('toast-banner');
const controlsHint = getEl<HTMLElement>('controls-hint');

const proximityPrompt = getEl<HTMLElement>('proximity-prompt');
const promptGenre = getEl<HTMLParagraphElement>('prompt-genre');
const promptTitle = getEl<HTMLHeadingElement>('prompt-title');
const promptSubtitle = getEl<HTMLParagraphElement>('prompt-subtitle');
const promptPlays = getEl<HTMLSpanElement>('prompt-plays');
const promptTime = getEl<HTMLSpanElement>('prompt-time');
const promptControls = getEl<HTMLDivElement>('prompt-controls');
const btnInsertCoin = getEl<HTMLButtonElement>('btn-insert-coin');

const directoryDialog = getEl<HTMLDialogElement>('directory-dialog');
const btnCloseDirectory = getEl<HTMLButtonElement>('btn-close-directory');
const directoryGrid = getEl<HTMLDivElement>('directory-grid');

const crtOverlay = getEl<HTMLElement>('crt-overlay');
const crtAccentDot = getEl<HTMLSpanElement>('crt-accent-dot');
const crtGameTitle = getEl<HTMLSpanElement>('crt-game-title');
const crtGameSubtitle = getEl<HTMLSpanElement>('crt-game-subtitle');
const crtViewport = getEl<HTMLDivElement>('crt-screen-viewport');
const btnStepBack = getEl<HTMLButtonElement>('btn-step-back');
const btnToggleScanlines = getEl<HTMLButtonElement>('btn-toggle-scanlines');
const scanlinesLabel = getEl<HTMLSpanElement>('scanlines-label');
const linkOpenNewTab = getEl<HTMLAnchorElement>('link-open-new-tab');

const webglFallback = getEl<HTMLElement>('webgl-fallback');
const btnFallbackDirectory = getEl<HTMLButtonElement>('btn-fallback-directory');

cabinetCountEl.textContent = `${games.length} Cabinet${games.length === 1 ? '' : 's'} Online`;

let nearbyGame: ResolvedArcadeGame | null = null;
let scanlinesEnabled = true;
let toastTimer: number | null = null;
let world: ArcadeWorld | null = null;

function showToast(message: string, durationMs = 2400): void {
  toastBanner.textContent = message;
  toastBanner.hidden = false;
  if (toastTimer !== null) {
    window.clearTimeout(toastTimer);
  }
  toastTimer = window.setTimeout(() => {
    toastBanner.hidden = true;
    toastTimer = null;
  }, durationMs);
}

function syncMuteUi(): void {
  const muted = stateMachine.isMuted();
  audio.setMuted(muted);
  btnMute.setAttribute('aria-pressed', String(muted));
  muteIcon.textContent = muted ? '🔇' : '🔊';
  muteLabel.textContent = muted ? 'Audio: OFF' : 'Audio: ON';
}

function syncViewModeUi(mode: ViewMode): void {
  const isDiorama = mode === 'DIORAMA';
  appRoot.dataset.viewMode = mode;
  btnViewMode.setAttribute('aria-pressed', String(isDiorama));
  viewModeLabel.textContent = isDiorama ? 'View: 2.5D' : 'View: 1P';
  controlsHint.innerHTML = isDiorama
    ? `<span><kbd>WASD</kbd>/<kbd>Arrows</kbd> Walk</span>
       <span>Click Floor / Cabinet</span>
       <span><kbd>Q</kbd>/<kbd>E</kbd> Orbit</span>
       <span><kbd>V</kbd> 1st-Person</span>
       <span><kbd>Tab</kbd> Quick-Launch</span>`
    : `<span><kbd>WASD</kbd>/<kbd>Arrows</kbd> Walk</span>
       <span><kbd>Q</kbd>/<kbd>E</kbd> or Drag Look</span>
       <span>Click Cabinet Approach</span>
       <span><kbd>V</kbd> 2.5D View</span>
       <span><kbd>Tab</kbd> Quick-Launch</span>`;
}

function renderPrompt(game: ResolvedArcadeGame | null): void {
  nearbyGame = game;
  if (!game || stateMachine.getMode() !== 'EXPLORING' || stateMachine.isDirectoryOpen()) {
    proximityPrompt.hidden = true;
    return;
  }
  const stats = statsStore.getStats(game.id);
  promptGenre.textContent = game.genre;
  promptTitle.textContent = game.title;
  promptSubtitle.textContent = game.subtitle;
  promptPlays.textContent = `Plays: ${stats.timesPlayed}`;
  promptTime.textContent = `Time: ${formatPlayDuration(stats.totalPlayTimeMs)}`;
  proximityPrompt.style.borderColor = game.theme.primary;

  promptControls.innerHTML = '';
  for (const hint of game.controls.slice(0, 4)) {
    const chip = document.createElement('span');
    chip.className = 'control-chip';
    chip.textContent = hint;
    promptControls.appendChild(chip);
  }
  proximityPrompt.hidden = false;
}

function renderDirectoryCards(): void {
  directoryGrid.innerHTML = '';
  for (const game of games) {
    const stats = statsStore.getStats(game.id);
    const card = document.createElement('article');
    card.className = 'game-card';
    card.style.setProperty('--card-accent', game.theme.primary);

    const head = document.createElement('div');
    const genre = document.createElement('p');
    genre.className = 'card-genre';
    genre.textContent = game.genre;
    const title = document.createElement('h2');
    title.className = 'card-title';
    title.textContent = game.title;
    const subtitle = document.createElement('p');
    subtitle.className = 'card-subtitle';
    subtitle.textContent = game.subtitle;
    head.append(genre, title, subtitle);

    const desc = document.createElement('p');
    desc.className = 'card-desc';
    desc.textContent = game.description;

    const controls = document.createElement('div');
    controls.className = 'card-controls';
    for (const c of game.controls) {
      const chip = document.createElement('span');
      chip.className = 'control-chip';
      chip.textContent = c;
      controls.appendChild(chip);
    }

    const statsBox = document.createElement('div');
    statsBox.className = 'card-stats';
    statsBox.innerHTML = `
      <div class="stat-item">
        <span class="stat-label">Times Played</span>
        <span class="stat-value">${stats.timesPlayed}</span>
      </div>
      <div class="stat-item">
        <span class="stat-label">Time Played</span>
        <span class="stat-value">${formatPlayDuration(stats.totalPlayTimeMs)}</span>
      </div>
    `;

    const actions = document.createElement('div');
    actions.className = 'card-actions';

    const playBtn = document.createElement('button');
    playBtn.type = 'button';
    playBtn.className = 'hud-btn card-play-btn';
    playBtn.dataset.gameId = game.id;
    playBtn.innerHTML = '<span aria-hidden="true">▶</span><span>Play Now</span>';
    playBtn.addEventListener('click', () => {
      void launchCabinet(game.id);
    });

    actions.appendChild(playBtn);

    if (world) {
      const walkBtn = document.createElement('button');
      walkBtn.type = 'button';
      walkBtn.className = 'hud-btn card-walk-btn';
      walkBtn.textContent = 'Walk to Cabinet';
      walkBtn.addEventListener('click', () => {
        closeDirectory();
        world?.approachCabinet(game.id, () => audio.playApproachChime());
      });
      actions.appendChild(walkBtn);
    }

    card.append(head, desc, controls, statsBox, actions);
    directoryGrid.appendChild(card);
  }
}

// Top-layer dialog close helper following Modern Web Guidance.
let supportsDisplayTransition: boolean | undefined;
function canTransitionDisplay(): boolean {
  if (supportsDisplayTransition !== undefined) return supportsDisplayTransition;
  if (!window.CSS?.supports?.('transition-behavior', 'allow-discrete') || !document.body) {
    return false;
  }
  const probe = document.createElement('div');
  probe.style.cssText = 'transition: display 1s allow-discrete !important; display: block;';
  document.body.appendChild(probe);
  getComputedStyle(probe).display;
  probe.style.display = 'none';
  supportsDisplayTransition = getComputedStyle(probe).display === 'block';
  probe.remove();
  return supportsDisplayTransition;
}

function supportsTopLayerExit(): boolean {
  return window.CSS?.supports?.('overlay', 'auto') && canTransitionDisplay();
}

async function closeTopLayerDialog(dialog: HTMLDialogElement): Promise<void> {
  if (!dialog.open) return;
  if (!supportsTopLayerExit()) {
    dialog.setAttribute('data-closing', '');
    const animations = dialog.getAnimations({ subtree: true });
    if (animations.length > 0) {
      await Promise.race([
        Promise.allSettled(animations.map((a) => a.finished)),
        new Promise((r) => window.setTimeout(r, 400)),
      ]);
    }
    if (!dialog.hasAttribute('data-closing')) return;
    dialog.removeAttribute('data-closing');
  }
  dialog.close();
}

function openDirectory(): void {
  if (!stateMachine.setDirectoryOpen(true)) return;
  world?.clearHeldKeys();
  renderDirectoryCards();
  proximityPrompt.hidden = true;
  hoverPill.hidden = true;
  if (!directoryDialog.open) {
    directoryDialog.showModal();
  }
}

function closeDirectory(): void {
  if (directoryDialog.open) {
    void closeTopLayerDialog(directoryDialog);
  } else {
    stateMachine.setDirectoryOpen(false);
    renderPrompt(nearbyGame);
  }
}

// Mandatory fallback for browsers without native `closedby="any"` support.
if (!('closedBy' in HTMLDialogElement.prototype)) {
  let pressedOutside = false;
  const isOutside = (e: PointerEvent) => {
    const r = directoryDialog.getBoundingClientRect();
    return e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom;
  };
  directoryDialog.addEventListener('pointerdown', (e) => {
    pressedOutside = isOutside(e);
  });
  directoryDialog.addEventListener('pointerup', (e) => {
    if (pressedOutside && isOutside(e)) {
      closeDirectory();
    }
  });
}

directoryDialog.addEventListener('cancel', (event) => {
  event.preventDefault();
  closeDirectory();
});

directoryDialog.addEventListener('close', () => {
  directoryDialog.returnValue = '';
  stateMachine.setDirectoryOpen(false);
  renderPrompt(nearbyGame);
});

function mountGameIframe(game: ResolvedArcadeGame): void {
  crtAccentDot.style.background = game.theme.primary;
  crtAccentDot.style.boxShadow = `0 0 10px ${game.theme.primary}`;
  crtGameTitle.textContent = game.title;
  crtGameSubtitle.textContent = game.subtitle;
  linkOpenNewTab.href = game.url;

  crtViewport.innerHTML = '';
  const iframe = document.createElement('iframe');
  iframe.className = 'crt-iframe';
  iframe.src = game.url;
  iframe.allow = 'autoplay; fullscreen; gamepad';
  iframe.title = `${game.title} — ${game.subtitle}`;
  iframe.addEventListener('load', () => {
    try {
      iframe.focus();
    } catch {
      // ignore cross-origin focus quirk
    }
  });
  crtViewport.appendChild(iframe);
  crtOverlay.hidden = false;

  // Focus iframe immediately so keyboard controls go directly to the game.
  window.requestAnimationFrame(() => {
    try {
      iframe.focus();
    } catch {
      // ignore
    }
  });
}

function unmountGameIframe(): void {
  const existing = crtViewport.querySelector('iframe');
  if (existing) {
    // Navigating to about:blank terminates embedded timers/audio immediately.
    existing.src = 'about:blank';
    existing.remove();
  }
  crtViewport.innerHTML = '';
  crtOverlay.hidden = true;
}

function launchCabinet(gameId: string): void {
  const game = gamesById.get(gameId);
  if (!game) return;
  if (!stateMachine.startZoomIn(gameId)) return;

  if (directoryDialog.open) {
    directoryDialog.removeAttribute('data-closing');
    directoryDialog.close();
  }

  world?.clearHeldKeys();
  proximityPrompt.hidden = true;
  hoverPill.hidden = true;
  audio.playCoinInsert();

  const enterPlaying = () => {
    if (!stateMachine.completeZoomIn(Date.now())) return;
    // Pause Three.js loop & room ambience completely while playing the 2D cartridge.
    world?.pauseLoop();
    audio.setRoomAmbiencePaused(true);
    world?.refreshCabinetStats(game.id, statsStore.getStats(game.id));
    mountGameIframe(game);
  };

  if (world) {
    world.zoomIntoCabinet(game.id, enterPlaying);
  } else {
    enterPlaying();
  }
}

function exitCabinet(): void {
  const activeId = stateMachine.getActiveGameId();
  if (!stateMachine.startZoomOut(Date.now())) return;

  unmountGameIframe();
  audio.playZoomOut();
  audio.setRoomAmbiencePaused(false);

  if (activeId) {
    world?.refreshCabinetStats(activeId, statsStore.getStats(activeId));
  }

  const finishExit = () => {
    stateMachine.completeZoomOut();
    renderPrompt(nearbyGame);
    canvas.focus();
  };

  if (world) {
    world.zoomOutFromCabinet(finishExit);
  } else {
    finishExit();
  }
}

stateMachine.subscribe((snap) => {
  appRoot.dataset.arcadeMode = snap.mode;
  syncMuteUi();
  if (snap.mode !== 'EXPLORING') {
    proximityPrompt.hidden = true;
  }
});

// Initialize 3D world with graceful fallback if WebGL is unavailable.
try {
  world = new ArcadeWorld({
    canvas,
    layout,
    games,
    mysteries: MYSTERY_CABINETS,
    initialStats: statsStore.getAllStats(),
    callbacks: {
      onNearestCabinetChange: (_cabinet, game) => {
        renderPrompt(game);
      },
      onHoverChange: (target) => {
        if (!target || stateMachine.getMode() !== 'EXPLORING' || stateMachine.isDirectoryOpen()) {
          hoverPill.hidden = true;
          return;
        }
        hoverPill.textContent = target.label;
        hoverPill.hidden = false;
      },
      onCabinetClicked: (cabinet, game) => {
        audio.unlock();
        if (game) {
          audio.playApproachChime();
          world?.approachCabinet(cabinet.id);
        } else {
          const spec = MYSTERY_CABINETS[cabinet.mysteryIndex ?? 0];
          audio.playHoverTick();
          world?.approachCabinet(cabinet.id);
          showToast(
            spec ? `${spec.label}: ${spec.sublabel} — Check back soon!` : 'Cabinet coming soon!',
          );
        }
      },
      onJukeboxClicked: () => {
        audio.unlock();
        const muted = stateMachine.toggleMute();
        showToast(muted ? 'Jukebox muted [M]' : 'Synthwave FM playing [M]');
      },
      onLoopStateChange: (running) => {
        appRoot.dataset.loopPaused = String(!running);
      },
      onViewModeChange: (mode) => {
        syncViewModeUi(mode);
      },
      isMovementAllowed: () =>
        stateMachine.getMode() === 'EXPLORING' && !stateMachine.isDirectoryOpen(),
      isMuted: () => stateMachine.isMuted(),
    },
  });
} catch {
  webglFallback.hidden = false;
  btnViewMode.hidden = true;
}

// Button event bindings
btnDirectory.addEventListener('click', () => {
  audio.unlock();
  audio.playHoverTick();
  openDirectory();
});

btnViewMode.addEventListener('click', () => {
  if (!world || stateMachine.getMode() !== 'EXPLORING') return;
  audio.unlock();
  audio.playHoverTick();
  const next = world.toggleViewMode();
  showToast(next === 'DIORAMA' ? '2.5D Diorama View [V]' : '1st-Person Walk View [V]');
});

btnFallbackDirectory.addEventListener('click', () => {
  audio.unlock();
  openDirectory();
});

btnCloseDirectory.addEventListener('click', () => {
  audio.playHoverTick();
  closeDirectory();
});

btnMute.addEventListener('click', () => {
  audio.unlock();
  const muted = stateMachine.toggleMute();
  showToast(muted ? 'Audio muted' : 'Audio unmuted');
});

btnInsertCoin.addEventListener('click', () => {
  audio.unlock();
  if (nearbyGame) {
    launchCabinet(nearbyGame.id);
  }
});

btnStepBack.addEventListener('click', () => {
  exitCabinet();
});

btnToggleScanlines.addEventListener('click', () => {
  scanlinesEnabled = !scanlinesEnabled;
  crtOverlay.classList.toggle('scanlines-on', scanlinesEnabled);
  btnToggleScanlines.setAttribute('aria-pressed', String(scanlinesEnabled));
  scanlinesLabel.textContent = scanlinesEnabled ? 'CRT Scanlines: ON' : 'CRT Scanlines: OFF';
});

// Unlock WebAudio silently on first pointer interaction anywhere.
window.addEventListener(
  'pointerdown',
  () => {
    audio.unlock();
  },
  { once: true, passive: true },
);

// Global keyboard shortcuts (ONLY active outside PLAYING mode so game iframes own Esc/Tab/Enter).
window.addEventListener('keydown', (event) => {
  const mode = stateMachine.getMode();
  if (mode === 'PLAYING' || mode === 'ZOOMING_IN' || mode === 'ZOOMING_OUT') {
    // Do NOT intercept Escape or gameplay keys while inside a cabinet!
    return;
  }

  audio.unlock();

  if (event.key === 'Tab' && !event.ctrlKey && !event.altKey && !event.metaKey) {
    event.preventDefault();
    if (directoryDialog.open) {
      closeDirectory();
    } else {
      openDirectory();
    }
    return;
  }

  if (event.key === 'm' || event.key === 'M') {
    if (!event.ctrlKey && !event.altKey && !event.metaKey) {
      const muted = stateMachine.toggleMute();
      showToast(muted ? 'Audio muted [M]' : 'Audio unmuted [M]');
    }
    return;
  }

  if (
    !stateMachine.isDirectoryOpen() &&
    world &&
    (event.key === 'v' || event.key === 'V') &&
    !event.ctrlKey &&
    !event.altKey &&
    !event.metaKey
  ) {
    const next = world.toggleViewMode();
    audio.playHoverTick();
    showToast(next === 'DIORAMA' ? '2.5D Diorama View [V]' : '1st-Person Walk View [V]');
    return;
  }

  if (
    !stateMachine.isDirectoryOpen() &&
    nearbyGame &&
    (event.key === 'Enter' || event.key === ' ')
  ) {
    const activeEl = document.activeElement;
    if (activeEl instanceof HTMLButtonElement || activeEl instanceof HTMLAnchorElement) {
      return;
    }
    event.preventDefault();
    launchCabinet(nearbyGame.id);
  }
});

// Persist active play duration if user closes or refreshes tab while playing.
window.addEventListener('pagehide', () => {
  stateMachine.flushActiveSession(Date.now());
});

syncMuteUi();
renderDirectoryCards();
