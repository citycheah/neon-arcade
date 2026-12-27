import * as THREE from 'three';

function makeCanvas(width: number, height: number): {
  canvas: HTMLCanvasElement;
  ctx: CanvasRenderingContext2D;
} {
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (!ctx) {
    throw new Error('Could not initialize 2D canvas context for procedural texture.');
  }
  return { canvas, ctx };
}

function finalizeTexture(
  canvas: HTMLCanvasElement,
  repeatX = 1,
  repeatY = 1,
  isColor = true,
): THREE.CanvasTexture {
  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = repeatX > 1 ? THREE.RepeatWrapping : THREE.ClampToEdgeWrapping;
  tex.wrapT = repeatY > 1 ? THREE.RepeatWrapping : THREE.ClampToEdgeWrapping;
  if (repeatX > 1 || repeatY > 1) {
    tex.repeat.set(repeatX, repeatY);
  }
  if (isColor) {
    tex.colorSpace = THREE.SRGBColorSpace;
  }
  tex.anisotropy = 4;
  tex.needsUpdate = true;
  return tex;
}

/**
 * 80s/90s geometric neon arcade carpet woven on a deep midnight navy base.
 * Deterministic pattern (no random flicker across reloads).
 */
export function createArcadeCarpetTexture(roomWidth: number, roomDepth: number): THREE.CanvasTexture {
  const size = 512;
  const { canvas, ctx } = makeCanvas(size, size);

  ctx.fillStyle = '#070b15';
  ctx.fillRect(0, 0, size, size);

  // Subtle fabric weave lines
  for (let y = 0; y < size; y += 4) {
    ctx.fillStyle = y % 8 === 0 ? 'rgba(255,255,255,0.022)' : 'rgba(0,0,0,0.12)';
    ctx.fillRect(0, y, size, 2);
  }
  for (let x = 0; x < size; x += 4) {
    ctx.fillStyle = x % 8 === 0 ? 'rgba(0,240,255,0.014)' : 'rgba(0,0,0,0.08)';
    ctx.fillRect(x, 0, 2, size);
  }

  // Diagonal micro-grid
  ctx.strokeStyle = 'rgba(0, 240, 255, 0.08)';
  ctx.lineWidth = 1.5;
  for (let i = -size; i <= size * 2; i += 64) {
    ctx.beginPath();
    ctx.moveTo(i, 0);
    ctx.lineTo(i + size, size);
    ctx.stroke();

    ctx.beginPath();
    ctx.moveTo(i, size);
    ctx.lineTo(i + size, 0);
    ctx.stroke();
  }

  // Repeating retro diamonds, rings, and crisp geometric confetti
  const centers = [
    [128, 128],
    [384, 128],
    [128, 384],
    [384, 384],
    [256, 256],
    [0, 0],
    [512, 0],
    [0, 512],
    [512, 512],
  ] as const;

  for (let i = 0; i < centers.length; i++) {
    const [cx, cy] = centers[i]!;
    const r = i === 4 ? 46 : 30;
    const stroke = i % 3 === 0 ? '#00d8f5' : i % 3 === 1 ? '#f59e0b' : '#ff2a85';
    ctx.save();
    ctx.translate(cx, cy);
    ctx.strokeStyle = stroke;
    ctx.globalAlpha = 0.28;
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(0, -r);
    ctx.lineTo(r, 0);
    ctx.lineTo(0, r);
    ctx.lineTo(-r, 0);
    ctx.closePath();
    ctx.stroke();

    ctx.globalAlpha = 0.2;
    ctx.strokeStyle = '#38bdf8';
    ctx.beginPath();
    ctx.arc(0, 0, r * 0.42, 0, Math.PI * 2);
    ctx.stroke();
    ctx.restore();
  }

  // Deterministic chevron zigs and accent confetti specks
  const palette = ['#00f0ff', '#ff2a85', '#f59e0b', '#10b981'];
  for (let i = 0; i < 42; i++) {
    const px = ((i * 137 + 41) % size);
    const py = ((i * 223 + 89) % size);
    const color = palette[i % palette.length]!;
    ctx.save();
    ctx.translate(px, py);
    ctx.rotate(((i * 53) % 360) * (Math.PI / 180));
    ctx.strokeStyle = color;
    ctx.globalAlpha = 0.36;
    ctx.lineWidth = 3;
    if (i % 2 === 0) {
      ctx.beginPath();
      ctx.moveTo(-10, 4);
      ctx.lineTo(0, -6);
      ctx.lineTo(10, 4);
      ctx.stroke();
    } else {
      ctx.fillStyle = color;
      ctx.fillRect(-7, -2.5, 14, 5);
    }
    ctx.restore();
  }

  const repeatX = Math.max(2, Math.round(roomWidth / 3.4));
  const repeatY = Math.max(2, Math.round(roomDepth / 3.4));
  return finalizeTexture(canvas, repeatX, repeatY, true);
}

/**
 * Dark acoustic ribbed wall paneling with subtle horizontal tech seams.
 */
export function createWallPanelTexture(repeatX = 4, repeatY = 1): THREE.CanvasTexture {
  const { canvas, ctx } = makeCanvas(256, 512);

  const grad = ctx.createLinearGradient(0, 0, 0, 512);
  grad.addColorStop(0, '#0a0f1c');
  grad.addColorStop(0.55, '#0f1626');
  grad.addColorStop(1, '#080c16');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 256, 512);

  // Vertical acoustic slats
  for (let x = 0; x < 256; x += 16) {
    ctx.fillStyle = 'rgba(0,0,0,0.45)';
    ctx.fillRect(x, 0, 4, 512);
    ctx.fillStyle = 'rgba(148,163,184,0.06)';
    ctx.fillRect(x + 4, 0, 2, 512);
  }

  // Horizontal wainscot trim band
  ctx.fillStyle = '#070b14';
  ctx.fillRect(0, 340, 256, 18);
  ctx.fillStyle = 'rgba(0, 240, 255, 0.22)';
  ctx.fillRect(0, 346, 256, 3);
  ctx.fillStyle = 'rgba(245, 158, 11, 0.14)';
  ctx.fillRect(0, 353, 256, 2);

  return finalizeTexture(canvas, repeatX, repeatY, true);
}

/**
 * Soft additive radial glow texture for floor pools under cabinets and signs.
 */
export function createRadialGlowTexture(colorHex: string): THREE.CanvasTexture {
  const size = 256;
  const { canvas, ctx } = makeCanvas(size, size);
  const c = new THREE.Color(colorHex);
  const r = Math.round(c.r * 255);
  const g = Math.round(c.g * 255);
  const b = Math.round(c.b * 255);

  const grad = ctx.createRadialGradient(size / 2, size / 2, 4, size / 2, size / 2, size / 2);
  grad.addColorStop(0, `rgba(${r}, ${g}, ${b}, 0.72)`);
  grad.addColorStop(0.32, `rgba(${r}, ${g}, ${b}, 0.34)`);
  grad.addColorStop(0.68, `rgba(${r}, ${g}, ${b}, 0.09)`);
  grad.addColorStop(1, `rgba(${r}, ${g}, ${b}, 0)`);
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, size, size);

  return finalizeTexture(canvas, 1, 1, true);
}

/**
 * Backlit arcade marquee header texture.
 */
export function createMarqueeTexture(
  label: string,
  subtitle: string,
  primary: string,
  secondary: string,
): THREE.CanvasTexture {
  const { canvas, ctx } = makeCanvas(512, 160);

  const bg = ctx.createLinearGradient(0, 0, 512, 160);
  bg.addColorStop(0, '#07111e');
  bg.addColorStop(0.5, '#0f1c30');
  bg.addColorStop(1, '#08101c');
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, 512, 160);

  // Diagonal neon speed stripes
  ctx.save();
  ctx.globalAlpha = 0.22;
  ctx.fillStyle = primary;
  ctx.beginPath();
  ctx.moveTo(-20, 160);
  ctx.lineTo(130, 0);
  ctx.lineTo(185, 0);
  ctx.lineTo(35, 160);
  ctx.closePath();
  ctx.fill();

  ctx.fillStyle = secondary;
  ctx.beginPath();
  ctx.moveTo(350, 160);
  ctx.lineTo(485, 0);
  ctx.lineTo(540, 0);
  ctx.lineTo(405, 160);
  ctx.closePath();
  ctx.fill();
  ctx.restore();

  // Inner glowing frame
  ctx.strokeStyle = primary;
  ctx.lineWidth = 6;
  ctx.shadowColor = primary;
  ctx.shadowBlur = 16;
  ctx.strokeRect(10, 10, 492, 140);
  ctx.shadowBlur = 0;

  ctx.strokeStyle = secondary;
  ctx.lineWidth = 2;
  ctx.strokeRect(18, 18, 476, 124);

  // Main marquee wordmark
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  const fontSize = label.length > 14 ? 42 : label.length > 10 ? 50 : 58;
  ctx.font = `900 ${fontSize}px system-ui, -apple-system, "Segoe UI", sans-serif`;
  ctx.shadowColor = primary;
  ctx.shadowBlur = 22;
  ctx.fillStyle = '#f8fafc';
  ctx.fillText(label.toUpperCase(), 256, 68, 456);

  ctx.shadowColor = secondary;
  ctx.shadowBlur = 10;
  ctx.fillStyle = secondary;
  ctx.font = '700 20px system-ui, -apple-system, "Segoe UI", sans-serif';
  ctx.fillText(subtitle.toUpperCase(), 256, 118, 444);

  return finalizeTexture(canvas, 1, 1, true);
}

/**
 * Coin-door front plate texture with dual amber coin slots.
 */
export function createCoinDoorTexture(): THREE.CanvasTexture {
  const { canvas, ctx } = makeCanvas(256, 256);

  ctx.fillStyle = '#0c1019';
  ctx.fillRect(0, 0, 256, 256);

  // Embossed door frame
  ctx.strokeStyle = '#334155';
  ctx.lineWidth = 6;
  ctx.strokeRect(18, 18, 220, 220);

  // Dual coin insert bezels
  const slotCenters = [86, 170];
  for (const cx of slotCenters) {
    ctx.fillStyle = '#1e293b';
    ctx.fillRect(cx - 28, 46, 56, 84);
    ctx.strokeStyle = '#475569';
    ctx.lineWidth = 3;
    ctx.strokeRect(cx - 28, 46, 56, 84);

    // Amber glowing coin button
    const glow = ctx.createRadialGradient(cx, 78, 2, cx, 78, 26);
    glow.addColorStop(0, '#fde68a');
    glow.addColorStop(0.5, '#f59e0b');
    glow.addColorStop(1, '#78350f');
    ctx.fillStyle = glow;
    ctx.fillRect(cx - 18, 60, 36, 36);

    ctx.fillStyle = '#09090b';
    ctx.fillRect(cx - 3, 66, 6, 24);

    ctx.fillStyle = '#1f2937';
    ctx.font = 'bold 12px monospace';
    ctx.textAlign = 'center';
    ctx.fillText('25¢', cx, 116);
  }

  // Lower coin return flap
  ctx.fillStyle = '#111827';
  ctx.fillRect(58, 158, 140, 56);
  ctx.strokeStyle = '#334155';
  ctx.strokeRect(58, 158, 140, 56);
  ctx.fillStyle = '#00f0ff';
  ctx.globalAlpha = 0.65;
  ctx.font = '700 13px monospace';
  ctx.textAlign = 'center';
  ctx.fillText('FREE PLAY // TOKEN READY', 128, 190);
  ctx.globalAlpha = 1;

  return finalizeTexture(canvas, 1, 1, true);
}

/**
 * Decal placard placed diagonally across mystery "Coming Soon" cabinets.
 */
export function createMysteryDecalTexture(
  label: string,
  sublabel: string,
  accentColor: string,
): THREE.CanvasTexture {
  const { canvas, ctx } = makeCanvas(512, 180);

  ctx.fillStyle = '#111117';
  ctx.fillRect(0, 0, 512, 180);

  // Hazard diagonal border stripes top & bottom
  ctx.fillStyle = accentColor;
  for (let x = -40; x < 560; x += 36) {
    ctx.beginPath();
    ctx.moveTo(x, 0);
    ctx.lineTo(x + 18, 0);
    ctx.lineTo(x + 6, 22);
    ctx.lineTo(x - 12, 22);
    ctx.closePath();
    ctx.fill();

    ctx.beginPath();
    ctx.moveTo(x, 158);
    ctx.lineTo(x + 18, 158);
    ctx.lineTo(x + 6, 180);
    ctx.lineTo(x - 12, 180);
    ctx.closePath();
    ctx.fill();
  }

  ctx.strokeStyle = accentColor;
  ctx.lineWidth = 4;
  ctx.strokeRect(8, 28, 496, 124);

  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.shadowColor = accentColor;
  ctx.shadowBlur = 18;
  ctx.fillStyle = '#f8fafc';
  ctx.font = '900 44px system-ui, -apple-system, sans-serif';
  ctx.fillText(label, 256, 76);

  ctx.shadowBlur = 8;
  ctx.fillStyle = accentColor;
  ctx.font = '700 22px monospace';
  ctx.fillText(sublabel, 256, 122);

  return finalizeTexture(canvas, 1, 1, true);
}

/**
 * Large neon backlit hero wall sign above the North row of cabinets.
 */
export function createHeroSignTexture(title: string, subtitle: string): THREE.CanvasTexture {
  const { canvas, ctx } = makeCanvas(1024, 240);

  const grad = ctx.createLinearGradient(0, 0, 1024, 240);
  grad.addColorStop(0, '#040914');
  grad.addColorStop(0.5, '#0a1426');
  grad.addColorStop(1, '#040914');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 1024, 240);

  // Subtle horizontal scan stripes
  ctx.fillStyle = 'rgba(0, 240, 255, 0.04)';
  for (let y = 0; y < 240; y += 6) {
    ctx.fillRect(0, y, 1024, 2);
  }

  // Outer dual neon border
  ctx.strokeStyle = '#00f0ff';
  ctx.lineWidth = 6;
  ctx.shadowColor = '#00f0ff';
  ctx.shadowBlur = 24;
  ctx.strokeRect(18, 18, 988, 204);

  ctx.shadowColor = '#f59e0b';
  ctx.shadowBlur = 12;
  ctx.strokeStyle = '#f59e0b';
  ctx.lineWidth = 3;
  ctx.strokeRect(30, 30, 964, 180);

  // Title typography
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.shadowColor = '#00f0ff';
  ctx.shadowBlur = 32;
  ctx.fillStyle = '#e0fbff';
  ctx.font = '900 94px system-ui, -apple-system, "Segoe UI", sans-serif';
  ctx.fillText(title, 512, 106);

  ctx.shadowColor = '#f59e0b';
  ctx.shadowBlur = 14;
  ctx.fillStyle = '#fbbf24';
  ctx.font = '700 28px monospace';
  ctx.fillText(subtitle, 512, 174);

  return finalizeTexture(canvas, 1, 1, true);
}

/**
 * Compact "OPEN 24H" neon window placard for the South entrance wall.
 */
export function createEntranceSignTexture(): THREE.CanvasTexture {
  const { canvas, ctx } = makeCanvas(512, 160);
  ctx.fillStyle = '#050914';
  ctx.fillRect(0, 0, 512, 160);

  ctx.strokeStyle = '#ff2a85';
  ctx.lineWidth = 6;
  ctx.shadowColor = '#ff2a85';
  ctx.shadowBlur = 22;
  ctx.strokeRect(14, 14, 484, 132);

  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillStyle = '#ffe4ef';
  ctx.font = '900 54px system-ui, -apple-system, sans-serif';
  ctx.fillText('OPEN 24H', 256, 70);

  ctx.shadowColor = '#00f0ff';
  ctx.shadowBlur = 10;
  ctx.fillStyle = '#67e8f9';
  ctx.font = '700 20px monospace';
  ctx.fillText('EXIT / ENTRANCE FOYER', 256, 118);

  return finalizeTexture(canvas, 1, 1, true);
}
