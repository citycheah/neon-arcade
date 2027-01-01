import * as THREE from 'three';
import type { GamePlayStats } from '../arcade/state';
import type { MysteryCabinetSpec, ResolvedArcadeGame } from '../registry/games';

const SCREEN_W = 256;
const SCREEN_H = 320;
const FRAME_INTERVAL = 1 / 22; // ~22 FPS keep CPU/GPU overhead whisper-light

export class AttractScreen {
  readonly texture: THREE.CanvasTexture;
  private readonly canvas: HTMLCanvasElement;
  private readonly ctx: CanvasRenderingContext2D;
  private readonly game: ResolvedArcadeGame;
  private playsCount = 0;
  private elapsed = 0;
  private accum = FRAME_INTERVAL; // draw immediately on first tick

  constructor(game: ResolvedArcadeGame, initialStats?: GamePlayStats) {
    this.game = game;
    this.playsCount = initialStats?.timesPlayed ?? 0;

    this.canvas = document.createElement('canvas');
    this.canvas.width = SCREEN_W;
    this.canvas.height = SCREEN_H;
    const ctx = this.canvas.getContext('2d');
    if (!ctx) {
      throw new Error('Failed to create 2D context for attract screen.');
    }
    this.ctx = ctx;

    this.texture = new THREE.CanvasTexture(this.canvas);
    this.texture.colorSpace = THREE.SRGBColorSpace;
    this.texture.minFilter = THREE.LinearFilter;
    this.texture.magFilter = THREE.LinearFilter;

    this.renderFrame(0);
  }

  refreshStats(stats: GamePlayStats): void {
    this.playsCount = stats.timesPlayed;
    this.renderFrame(this.elapsed);
  }

  update(dt: number): void {
    this.elapsed += dt;
    this.accum += dt;
    if (this.accum < FRAME_INTERVAL) return;
    this.accum = 0;
    this.renderFrame(this.elapsed);
  }

  dispose(): void {
    this.texture.dispose();
  }

  private renderFrame(t: number): void {
    const ctx = this.ctx;
    ctx.fillStyle = '#040812';
    ctx.fillRect(0, 0, SCREEN_W, SCREEN_H);

    switch (this.game.attractPattern) {
      case 'arena':
        this.drawArenaPattern(ctx, t);
        break;
      case 'tactical':
        this.drawTacticalPattern(ctx, t);
        break;
      case 'orbital':
        this.drawOrbitalPattern(ctx, t);
        break;
      case 'bastion':
        this.drawBastionPattern(ctx, t);
        break;
      case 'drift':
        this.drawDriftPattern(ctx, t);
        break;
      case 'synth':
      default:
        this.drawSynthPattern(ctx, t);
        break;
    }

    this.drawChromeOverlay(ctx, t);
    this.texture.needsUpdate = true;
  }

  private drawArenaPattern(ctx: CanvasRenderingContext2D, t: number): void {
    const cx = SCREEN_W / 2;
    const cy = 148;

    // Beat-reactive perspective grid
    ctx.strokeStyle = 'rgba(0, 240, 255, 0.16)';
    ctx.lineWidth = 1;
    const scroll = (t * 28) % 28;
    for (let x = 0; x <= SCREEN_W; x += 28) {
      ctx.beginPath();
      ctx.moveTo(x, 0);
      ctx.lineTo(x, SCREEN_H);
      ctx.stroke();
    }
    for (let y = scroll; y <= SCREEN_H; y += 28) {
      ctx.beginPath();
      ctx.moveTo(0, y);
      ctx.lineTo(SCREEN_W, y);
      ctx.stroke();
    }

    // Expanding cryo pulse ring
    const pulseR = ((t * 58) % 105) + 12;
    ctx.strokeStyle = `rgba(0, 240, 255, ${Math.max(0, 0.65 - pulseR / 140)})`;
    ctx.lineWidth = 2.5;
    ctx.beginPath();
    ctx.arc(cx, cy, pulseR, 0, Math.PI * 2);
    ctx.stroke();

    // Swarm drifters & chain lightning
    const enemies: Array<{ x: number; y: number }> = [];
    for (let i = 0; i < 6; i++) {
      const ang = t * 0.7 + (i * Math.PI * 2) / 6;
      const dist = 62 + Math.sin(t * 2.1 + i) * 18;
      const ex = cx + Math.cos(ang) * dist;
      const ey = cy + Math.sin(ang) * dist;
      enemies.push({ x: ex, y: ey });

      ctx.save();
      ctx.translate(ex, ey);
      ctx.rotate(-ang);
      ctx.fillStyle = '#ff2a85';
      ctx.beginPath();
      ctx.moveTo(9, 0);
      ctx.lineTo(-6, 7);
      ctx.lineTo(-6, -7);
      ctx.closePath();
      ctx.fill();
      ctx.restore();
    }

    // Lightning arc jumping between 3 targets
    if (Math.sin(t * 7.5) > -0.25 && enemies.length >= 3) {
      ctx.strokeStyle = '#7dd3fc';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(cx, cy);
      for (let i = 0; i < 3; i++) {
        const e = enemies[(i + Math.floor(t * 2)) % enemies.length]!;
        ctx.lineTo((cx + e.x) / 2 + Math.sin(t * 40 + i) * 6, (cy + e.y) / 2);
        ctx.lineTo(e.x, e.y);
      }
      ctx.stroke();
    }

    // Orbiting Aegis Glaives
    for (let i = 0; i < 3; i++) {
      const ga = t * 3.1 + (i * Math.PI * 2) / 3;
      const gx = cx + Math.cos(ga) * 34;
      const gy = cy + Math.sin(ga) * 34;
      ctx.fillStyle = '#00f0ff';
      ctx.beginPath();
      ctx.arc(gx, gy, 5, 0, Math.PI * 2);
      ctx.fill();
    }

    // Player ship core
    ctx.save();
    ctx.translate(cx, cy);
    ctx.rotate(t * 1.4);
    ctx.fillStyle = '#e0fbff';
    ctx.strokeStyle = '#00f0ff';
    ctx.lineWidth = 2.5;
    ctx.beginPath();
    ctx.moveTo(14, 0);
    ctx.lineTo(-9, 10);
    ctx.lineTo(-5, 0);
    ctx.lineTo(-9, -10);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    ctx.restore();
  }

  private drawTacticalPattern(ctx: CanvasRenderingContext2D, t: number): void {
    const gridSize = 6;
    const cell = 31;
    const startX = (SCREEN_W - gridSize * cell) / 2;
    const startY = 58;

    // 6x6 tactical board
    for (let r = 0; r < gridSize; r++) {
      for (let c = 0; c < gridSize; c++) {
        const x = startX + c * cell;
        const y = startY + r * cell;
        const isLava = r === 2 && c === 4;
        const isRelay = r === 4 && c === 1;
        ctx.fillStyle = isLava
          ? 'rgba(245, 158, 11, 0.35)'
          : isRelay
            ? 'rgba(16, 185, 129, 0.25)'
            : (r + c) % 2 === 0
              ? 'rgba(16, 185, 129, 0.08)'
              : 'rgba(15, 23, 42, 0.65)';
        ctx.fillRect(x + 1, y + 1, cell - 2, cell - 2);
        ctx.strokeStyle = 'rgba(16, 185, 129, 0.34)';
        ctx.lineWidth = 1;
        ctx.strokeRect(x + 1, y + 1, cell - 2, cell - 2);
      }
    }

    // Animated threat telegraph line
    const pulse = 0.45 + 0.55 * Math.sin(t * 5);
    const enemyRow = 1;
    const enemyCol = 2 + (Math.floor(t * 0.7) % 3);
    const ex = startX + enemyCol * cell + cell / 2;
    const ey = startY + enemyRow * cell + cell / 2;
    const tx = startX + 1 * cell + cell / 2;
    const ty = startY + 4 * cell + cell / 2;

    ctx.strokeStyle = `rgba(245, 158, 11, ${pulse})`;
    ctx.setLineDash([5, 4]);
    ctx.lineWidth = 2.5;
    ctx.beginPath();
    ctx.moveTo(ex, ey);
    ctx.lineTo(tx, ty);
    ctx.stroke();
    ctx.setLineDash([]);

    // Active selection cursor
    const selCol = Math.floor(t * 1.1) % gridSize;
    const selRow = Math.floor(t * 0.55) % gridSize;
    ctx.strokeStyle = '#fbbf24';
    ctx.lineWidth = 2.5;
    ctx.strokeRect(startX + selCol * cell + 2, startY + selRow * cell + 2, cell - 4, cell - 4);

    // Friendly mechs
    const mechs = [
      [3, 1],
      [4, 3],
    ] as const;
    for (const [r, c] of mechs) {
      const mx = startX + c * cell + cell / 2;
      const my = startY + r * cell + cell / 2;
      ctx.fillStyle = '#10b981';
      ctx.beginPath();
      ctx.moveTo(mx, my - 10);
      ctx.lineTo(mx + 10, my);
      ctx.lineTo(mx, my + 10);
      ctx.lineTo(mx - 10, my);
      ctx.closePath();
      ctx.fill();
    }

    // Enemy unit
    ctx.fillStyle = '#f97316';
    ctx.beginPath();
    ctx.arc(ex, ey, 9, 0, Math.PI * 2);
    ctx.fill();
  }

  private drawOrbitalPattern(ctx: CanvasRenderingContext2D, t: number): void {
    const wx = SCREEN_W / 2;
    const wy = 136;

    // Swirling gravity well rings
    for (let i = 0; i < 4; i++) {
      const r = 18 + i * 18 + ((t * 14) % 18);
      ctx.strokeStyle = `rgba(34, 211, 238, ${Math.max(0.05, 0.5 - i * 0.11)})`;
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(wx, wy, r, t + i, t + i + Math.PI * 1.45);
      ctx.stroke();
    }
    ctx.fillStyle = '#0ea5e9';
    ctx.beginPath();
    ctx.arc(wx, wy, 13, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#020617';
    ctx.beginPath();
    ctx.arc(wx, wy, 8, 0, Math.PI * 2);
    ctx.fill();

    // Shielded prism targets near top
    const targets = [
      [54, 72],
      [128, 60],
      [202, 74],
    ] as const;
    for (let i = 0; i < targets.length; i++) {
      const [px, py] = targets[i]!;
      ctx.save();
      ctx.translate(px, py + Math.sin(t * 2 + i) * 4);
      ctx.strokeStyle = i === 1 ? '#fbbf24' : '#22d3ee';
      ctx.lineWidth = 2.5;
      ctx.fillStyle = 'rgba(14, 165, 233, 0.2)';
      ctx.beginPath();
      ctx.moveTo(0, -14);
      ctx.lineTo(14, 0);
      ctx.lineTo(0, 14);
      ctx.lineTo(-14, 0);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      ctx.restore();
    }

    // Slingshotting golden orb + curved tail
    ctx.strokeStyle = 'rgba(251, 191, 36, 0.72)';
    ctx.lineWidth = 2.5;
    ctx.beginPath();
    for (let s = 0; s < 16; s++) {
      const a = t * 2.4 - s * 0.14;
      const ox = wx + Math.cos(a) * (58 + Math.sin(a * 1.5) * 14);
      const oy = wy + Math.sin(a) * (52 + Math.cos(a) * 12);
      if (s === 0) ctx.moveTo(ox, oy);
      else ctx.lineTo(ox, oy);
    }
    ctx.stroke();

    const headA = t * 2.4;
    const ox = wx + Math.cos(headA) * (58 + Math.sin(headA * 1.5) * 14);
    const oy = wy + Math.sin(headA) * (52 + Math.cos(headA) * 12);
    ctx.fillStyle = '#fef3c7';
    ctx.beginPath();
    ctx.arc(ox, oy, 6.5, 0, Math.PI * 2);
    ctx.fill();

    // Bottom Aegis Deflector carriage
    const dx = wx + Math.sin(t * 1.65) * 62;
    ctx.fillStyle = '#22d3ee';
    ctx.fillRect(dx - 28, 224, 56, 8);
    ctx.fillStyle = '#fbbf24';
    ctx.fillRect(dx - 16, 222, 32, 4);
  }

  private drawBastionPattern(ctx: CanvasRenderingContext2D, t: number): void {
    // Subtle tactical grid background
    ctx.strokeStyle = 'rgba(24, 216, 240, 0.12)';
    ctx.lineWidth = 1;
    for (let x = 16; x < SCREEN_W; x += 24) {
      ctx.beginPath();
      ctx.moveTo(x, 48);
      ctx.lineTo(x, 240);
      ctx.stroke();
    }
    for (let y = 52; y <= 240; y += 24) {
      ctx.beginPath();
      ctx.moveTo(16, y);
      ctx.lineTo(SCREEN_W - 16, y);
      ctx.stroke();
    }

    // Glowing S-curve energy maze path (SPAWN -> CORE)
    const waypoints: ReadonlyArray<readonly [number, number]> = [
      [26, 76],
      [208, 76],
      [208, 142],
      [48, 142],
      [48, 208],
      [226, 208],
    ];

    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.strokeStyle = 'rgba(24, 216, 240, 0.22)';
    ctx.lineWidth = 22;
    ctx.beginPath();
    waypoints.forEach(([x, y], i) => {
      if (i === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    });
    ctx.stroke();

    ctx.strokeStyle = 'rgba(24, 216, 240, 0.65)';
    ctx.lineWidth = 2;
    ctx.setLineDash([8, 8]);
    ctx.lineDashOffset = -t * 28;
    ctx.beginPath();
    waypoints.forEach(([x, y], i) => {
      if (i === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    });
    ctx.stroke();
    ctx.setLineDash([]);

    // SPAWN beacon & CORE diamond
    ctx.fillStyle = '#f97316';
    ctx.fillRect(18, 68, 16, 16);
    ctx.save();
    ctx.translate(226, 208);
    ctx.rotate(t * 0.8);
    ctx.fillStyle = '#18d8f0';
    ctx.strokeStyle = '#e0fbff';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(0, -13);
    ctx.lineTo(13, 0);
    ctx.lineTo(0, 13);
    ctx.lineTo(-13, 0);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    ctx.restore();

    // Sample point along polyline helper
    const segLens: number[] = [];
    let totalLen = 0;
    for (let i = 0; i < waypoints.length - 1; i++) {
      const a = waypoints[i]!;
      const b = waypoints[i + 1]!;
      const l = Math.hypot(b[0] - a[0], b[1] - a[1]);
      segLens.push(l);
      totalLen += l;
    }
    const samplePath = (u: number): [number, number] => {
      let rem = ((u % 1) + 1) % 1 * totalLen;
      for (let i = 0; i < segLens.length; i++) {
        const len = segLens[i]!;
        if (rem <= len || i === segLens.length - 1) {
          const frac = len > 0 ? Math.min(1, rem / len) : 0;
          const a = waypoints[i]!;
          const b = waypoints[i + 1]!;
          return [a[0] + (b[0] - a[0]) * frac, a[1] + (b[1] - a[1]) * frac];
        }
        rem -= len;
      }
      return [waypoints[0]![0], waypoints[0]![1]];
    };

    // 5 animated enemy drones marching along the maze
    const drones: Array<[number, number]> = [];
    for (let i = 0; i < 5; i++) {
      const [dx, dy] = samplePath(t * 0.14 + i * 0.2);
      drones.push([dx, dy]);
      ctx.fillStyle = i === 0 ? '#fb923c' : '#f97316';
      ctx.beginPath();
      ctx.arc(dx, dy, i === 0 ? 7 : 5.5, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = '#ffedd5';
      ctx.lineWidth = 1.5;
      ctx.stroke();
    }

    // Turret 1: Cryo Emitter pulsing an expanding frost circle
    const cryoX = 118;
    const cryoY = 109;
    const cryoR = 12 + ((t * 42) % 34);
    ctx.strokeStyle = `rgba(125, 211, 252, ${Math.max(0, 0.72 - cryoR / 50)})`;
    ctx.lineWidth = 2.5;
    ctx.beginPath();
    ctx.arc(cryoX, cryoY, cryoR, 0, Math.PI * 2);
    ctx.stroke();

    // Turret 2: Tesla Coil zapping lightning arcs to marching drones
    const teslaX = 148;
    const teslaY = 175;
    if (Math.sin(t * 7.2) > -0.35 && drones.length >= 2) {
      const d1 = drones[Math.floor(t * 2) % drones.length]!;
      const d2 = drones[(Math.floor(t * 2) + 1) % drones.length]!;
      ctx.strokeStyle = '#e0f2fe';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(teslaX, teslaY);
      ctx.lineTo((teslaX + d1[0]) / 2 + Math.sin(t * 45) * 6, (teslaY + d1[1]) / 2);
      ctx.lineTo(d1[0], d1[1]);
      ctx.lineTo((d1[0] + d2[0]) / 2 + Math.cos(t * 38) * 5, (d1[1] + d2[1]) / 2);
      ctx.lineTo(d2[0], d2[1]);
      ctx.stroke();
    }

    // Turret 3: Railgun Lance firing periodic cyan beam down corridor
    const railX = 24;
    const railY = 208;
    if (Math.sin(t * 3.1) > 0.35) {
      ctx.strokeStyle = '#18d8f0';
      ctx.lineWidth = 4;
      ctx.globalAlpha = 0.85;
      ctx.beginPath();
      ctx.moveTo(railX + 8, railY);
      ctx.lineTo(222, railY);
      ctx.stroke();
      ctx.strokeStyle = '#f8fafc';
      ctx.lineWidth = 1.5;
      ctx.stroke();
      ctx.globalAlpha = 1;
    }

    // Draw turret bases & rotating barrels
    const turrets: ReadonlyArray<readonly [number, number, string]> = [
      [cryoX, cryoY, '#7dd3fc'],
      [teslaX, teslaY, '#facc15'],
      [railX, railY, '#18d8f0'],
    ];
    for (let i = 0; i < turrets.length; i++) {
      const [tx, ty, color] = turrets[i]!;
      ctx.save();
      ctx.translate(tx, ty);
      ctx.fillStyle = '#0f172a';
      ctx.strokeStyle = color;
      ctx.lineWidth = 2.5;
      ctx.beginPath();
      ctx.arc(0, 0, 11, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      ctx.rotate(i === 2 ? 0 : t * (1.2 + i * 0.4));
      ctx.fillStyle = color;
      ctx.fillRect(0, -2.5, 13, 5);
      ctx.restore();
    }
  }

  private drawDriftPattern(ctx: CanvasRenderingContext2D, t: number): void {
    const cx = SCREEN_W / 2;
    const cy = 148;
    const rx = 86;
    const ry = 66;

    // Chamfered neon highway oval arena
    const traceTrack = (inset: number) => {
      const ox = rx - inset;
      const oy = ry - inset;
      ctx.beginPath();
      ctx.ellipse(cx, cy, ox, oy, 0, 0, Math.PI * 2);
    };

    ctx.fillStyle = '#110a16';
    traceTrack(-16);
    ctx.fill();
    ctx.strokeStyle = 'rgba(255, 51, 102, 0.5)';
    ctx.lineWidth = 2.5;
    ctx.stroke();

    ctx.strokeStyle = 'rgba(0, 240, 255, 0.22)';
    ctx.lineWidth = 1.5;
    ctx.setLineDash([7, 7]);
    ctx.lineDashOffset = -t * 36;
    traceTrack(0);
    ctx.stroke();
    ctx.setLineDash([]);

    ctx.fillStyle = '#070914';
    traceTrack(18);
    ctx.fill();
    ctx.strokeStyle = 'rgba(0, 240, 255, 0.45)';
    ctx.lineWidth = 2;
    ctx.stroke();

    // Two interior neon pillars
    for (const px of [cx - 34, cx + 34]) {
      ctx.fillStyle = '#171022';
      ctx.strokeStyle = '#ff3366';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(px, cy, 10, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
    }

    // Spinning cyan diamond Data Cores
    const cores: ReadonlyArray<readonly [number, number]> = [
      [cx, cy - 28],
      [cx, cy + 28],
    ];
    for (let i = 0; i < cores.length; i++) {
      const [dx, dy] = cores[i]!;
      ctx.save();
      ctx.translate(dx, dy);
      ctx.rotate(t * 2.1 + i * Math.PI * 0.5);
      ctx.fillStyle = '#00f0ff';
      ctx.strokeStyle = '#e0fbff';
      ctx.lineWidth = 1.2;
      ctx.beginPath();
      ctx.moveTo(0, -6);
      ctx.lineTo(6, 0);
      ctx.lineTo(0, 6);
      ctx.lineTo(-6, 0);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      ctx.restore();
    }

    // Twin glowing drift skid trails cycling cyan -> crimson -> gold
    const tierColors = ['#00f0ff', '#ff3366', '#fbbf24'] as const;
    const tierColor = tierColors[Math.floor(t * 0.85) % tierColors.length]!;
    for (const laneOffset of [-5, 5]) {
      ctx.strokeStyle = tierColor;
      ctx.globalAlpha = 0.72;
      ctx.lineWidth = 3;
      ctx.beginPath();
      for (let s = 0; s < 18; s++) {
        const a = t * 2.0 - s * 0.08;
        const px = cx + Math.cos(a) * (rx + laneOffset);
        const py = cy + Math.sin(a) * (ry + laneOffset);
        if (s === 0) ctx.moveTo(px, py);
        else ctx.lineTo(px, py);
      }
      ctx.stroke();
    }
    ctx.globalAlpha = 1;

    // Pursuing patrol cruiser with red/cyan roof strobes
    const copA = t * 2.0 - 0.62;
    const copX = cx + Math.cos(copA) * rx;
    const copY = cy + Math.sin(copA) * ry;
    const copTangent = Math.atan2(Math.cos(copA) * ry, -Math.sin(copA) * rx);
    ctx.save();
    ctx.translate(copX, copY);
    ctx.rotate(copTangent);
    ctx.fillStyle = '#1e293b';
    ctx.strokeStyle = '#94a3b8';
    ctx.lineWidth = 1.2;
    ctx.fillRect(-10, -5.5, 20, 11);
    ctx.strokeRect(-10, -5.5, 20, 11);
    const strobe = Math.sin(t * 18) > 0;
    ctx.fillStyle = strobe ? '#ff3366' : '#00f0ff';
    ctx.fillRect(-2, -5, 4, 5);
    ctx.fillStyle = strobe ? '#00f0ff' : '#ff3366';
    ctx.fillRect(-2, 0, 4, 5);
    ctx.restore();

    // Drifting cyber-coupe angled sideways (slip angle)
    const carA = t * 2.0;
    const carX = cx + Math.cos(carA) * rx;
    const carY = cy + Math.sin(carA) * ry;
    const tangent = Math.atan2(Math.cos(carA) * ry, -Math.sin(carA) * rx);
    ctx.save();
    ctx.translate(carX, carY);
    ctx.rotate(tangent + 0.42);
    ctx.fillStyle = '#ff3366';
    ctx.strokeStyle = '#ffe4e6';
    ctx.lineWidth = 1.5;
    ctx.fillRect(-12, -6.5, 24, 13);
    ctx.strokeRect(-12, -6.5, 24, 13);
    // Windshield & headlights
    ctx.fillStyle = '#0f172a';
    ctx.fillRect(1, -4.5, 6, 9);
    ctx.fillStyle = '#fef08a';
    ctx.fillRect(10, -5, 2.5, 3);
    ctx.fillRect(10, 2, 2.5, 3);
    ctx.restore();
  }

  private drawSynthPattern(ctx: CanvasRenderingContext2D, t: number): void {
    // Outrun horizon sun fallback for future registered games
    const sunGrad = ctx.createLinearGradient(0, 62, 0, 178);
    sunGrad.addColorStop(0, this.game.theme.secondary);
    sunGrad.addColorStop(1, this.game.theme.primary);
    ctx.fillStyle = sunGrad;
    ctx.beginPath();
    ctx.arc(SCREEN_W / 2, 128, 52, 0, Math.PI * 2);
    ctx.fill();

    // Perspective horizon grid
    ctx.fillStyle = '#060a16';
    ctx.fillRect(0, 146, SCREEN_W, 174);
    ctx.strokeStyle = this.game.theme.primary;
    ctx.globalAlpha = 0.55;
    ctx.lineWidth = 1.5;
    for (let i = -5; i <= 5; i++) {
      ctx.beginPath();
      ctx.moveTo(SCREEN_W / 2 + i * 16, 146);
      ctx.lineTo(SCREEN_W / 2 + i * 68, SCREEN_H);
      ctx.stroke();
    }
    const zShift = (t * 48) % 24;
    for (let y = 148 + zShift; y < SCREEN_H; y += 24) {
      ctx.beginPath();
      ctx.moveTo(0, y);
      ctx.lineTo(SCREEN_W, y);
      ctx.stroke();
    }
    ctx.globalAlpha = 1;
  }

  private drawChromeOverlay(ctx: CanvasRenderingContext2D, t: number): void {
    // Top title banner fade
    const topFade = ctx.createLinearGradient(0, 0, 0, 60);
    topFade.addColorStop(0, 'rgba(3, 6, 14, 0.92)');
    topFade.addColorStop(1, 'rgba(3, 6, 14, 0)');
    ctx.fillStyle = topFade;
    ctx.fillRect(0, 0, SCREEN_W, 60);

    // Bottom info banner fade
    const botFade = ctx.createLinearGradient(0, 232, 0, SCREEN_H);
    botFade.addColorStop(0, 'rgba(3, 6, 14, 0)');
    botFade.addColorStop(0.35, 'rgba(3, 6, 14, 0.88)');
    botFade.addColorStop(1, 'rgba(3, 6, 14, 0.96)');
    ctx.fillStyle = botFade;
    ctx.fillRect(0, 232, SCREEN_W, 88);

    // Title
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = this.game.theme.primary;
    ctx.font = '900 22px system-ui, -apple-system, sans-serif';
    ctx.fillText(this.game.title.toUpperCase(), SCREEN_W / 2, 28, SCREEN_W - 22);

    // Blinking INSERT COIN prompt
    if (Math.sin(t * 4.5) > -0.2) {
      ctx.fillStyle = this.game.theme.secondary;
      ctx.font = '800 17px monospace';
      ctx.fillText('INSERT COIN', SCREEN_W / 2, 266);
    }

    // Plays counter from localStorage
    ctx.fillStyle = '#cbd5e1';
    ctx.font = '700 13px monospace';
    ctx.fillText(`PLAYS: ${this.playsCount}`, SCREEN_W / 2, 294);

    // Subtle CRT scanlines + edge vignette
    ctx.fillStyle = 'rgba(0, 0, 0, 0.22)';
    for (let y = 0; y < SCREEN_H; y += 4) {
      ctx.fillRect(0, y, SCREEN_W, 1.5);
    }

    ctx.strokeStyle = this.game.theme.primary;
    ctx.globalAlpha = 0.35;
    ctx.lineWidth = 4;
    ctx.strokeRect(2, 2, SCREEN_W - 4, SCREEN_H - 4);
    ctx.globalAlpha = 1;
  }
}

/**
 * Animated low-contrast static screen for dimmed "COMING SOON" mystery cabinets.
 */
export class MysteryStaticScreen {
  readonly texture: THREE.CanvasTexture;
  private readonly canvas: HTMLCanvasElement;
  private readonly ctx: CanvasRenderingContext2D;
  private readonly spec: MysteryCabinetSpec;
  private accum = 0.2;
  private phase = 0;

  constructor(spec: MysteryCabinetSpec) {
    this.spec = spec;
    this.canvas = document.createElement('canvas');
    this.canvas.width = 128;
    this.canvas.height = 160;
    const ctx = this.canvas.getContext('2d');
    if (!ctx) {
      throw new Error('Failed to create 2D context for mystery screen.');
    }
    this.ctx = ctx;
    this.texture = new THREE.CanvasTexture(this.canvas);
    this.texture.colorSpace = THREE.SRGBColorSpace;
    this.draw();
  }

  update(dt: number): void {
    this.phase += dt;
    this.accum += dt;
    if (this.accum < 0.14) return;
    this.accum = 0;
    this.draw();
  }

  dispose(): void {
    this.texture.dispose();
  }

  private draw(): void {
    const ctx = this.ctx;
    ctx.fillStyle = '#09090d';
    ctx.fillRect(0, 0, 128, 160);

    // Deterministic rolling horizontal static bars
    const shift = Math.floor(this.phase * 19);
    for (let y = 0; y < 160; y += 4) {
      const band = ((y + shift * 7) * 31) % 100;
      if (band < 28) {
        ctx.fillStyle = `rgba(148, 163, 184, ${0.06 + (band % 12) * 0.01})`;
        ctx.fillRect(0, y, 128, 2);
      }
    }

    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = this.spec.accentColor;
    ctx.globalAlpha = 0.5 + 0.3 * Math.sin(this.phase * 3.1);
    ctx.font = '800 13px monospace';
    ctx.fillText(this.spec.label, 64, 72, 112);
    ctx.fillStyle = '#94a3b8';
    ctx.font = '700 10px monospace';
    ctx.fillText(this.spec.sublabel, 64, 94, 112);
    ctx.globalAlpha = 1;

    this.texture.needsUpdate = true;
  }
}
