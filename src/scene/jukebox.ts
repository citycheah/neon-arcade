import * as THREE from 'three';
import type { JukeboxPlacement } from '../arcade/layout';
import { createRadialGlowTexture } from './textures';

export interface BuiltJukebox {
  group: THREE.Group;
  update: (dt: number, time: number, muted: boolean) => void;
  dispose: () => void;
}

/**
 * Corner cyber-Wurlitzer jukebox with glowing arch tubes and live procedural equalizer.
 */
export function buildJukebox(placement: JukeboxPlacement): BuiltJukebox {
  const group = new THREE.Group();
  group.name = 'arcade-jukebox';
  group.position.set(placement.position.x, placement.position.y, placement.position.z);
  group.rotation.y = placement.rotationY;

  const disposables: Array<{ dispose: () => void }> = [];

  const bodyMat = new THREE.MeshStandardMaterial({
    color: '#111624',
    roughness: 0.4,
    metalness: 0.55,
  });
  const archCyanMat = new THREE.MeshStandardMaterial({
    color: '#00f0ff',
    emissive: new THREE.Color('#00f0ff'),
    emissiveIntensity: 1.35,
    roughness: 0.2,
  });
  const archAmberMat = new THREE.MeshStandardMaterial({
    color: '#f59e0b',
    emissive: new THREE.Color('#f59e0b'),
    emissiveIntensity: 1.25,
    roughness: 0.2,
  });
  disposables.push(bodyMat, archCyanMat, archAmberMat);

  // Main pedestal & arched dome
  const baseGeom = new THREE.BoxGeometry(0.96, 1.32, 0.70);
  const base = new THREE.Mesh(baseGeom, bodyMat);
  base.position.set(0, 0.66, 0);
  group.add(base);
  disposables.push(baseGeom);

  const domeGeom = new THREE.CylinderGeometry(0.48, 0.48, 0.70, 20, 1, false, 0, Math.PI);
  domeGeom.rotateZ(Math.PI / 2);
  domeGeom.rotateY(Math.PI / 2);
  const dome = new THREE.Mesh(domeGeom, bodyMat);
  dome.position.set(0, 1.32, 0);
  group.add(dome);
  disposables.push(domeGeom);

  // Dual glowing arch tubes
  const archOuterGeom = new THREE.TorusGeometry(0.49, 0.032, 8, 28, Math.PI);
  const archOuter = new THREE.Mesh(archOuterGeom, archCyanMat);
  archOuter.position.set(0, 1.32, 0.35);
  group.add(archOuter);

  const archInnerGeom = new THREE.TorusGeometry(0.40, 0.022, 8, 24, Math.PI);
  const archInner = new THREE.Mesh(archInnerGeom, archAmberMat);
  archInner.position.set(0, 1.32, 0.36);
  group.add(archInner);
  disposables.push(archOuterGeom, archInnerGeom);

  // Vertical side neon pillars
  const pillarGeom = new THREE.CylinderGeometry(0.026, 0.026, 1.28, 10);
  for (const sx of [-0.48, 0.48]) {
    const pillar = new THREE.Mesh(pillarGeom, sx < 0 ? archCyanMat : archAmberMat);
    pillar.position.set(sx, 0.68, 0.35);
    group.add(pillar);
  }
  disposables.push(pillarGeom);

  // Procedural equalizer display canvas
  const eqCanvas = document.createElement('canvas');
  eqCanvas.width = 256;
  eqCanvas.height = 192;
  const eqCtx = eqCanvas.getContext('2d');
  const eqTex = new THREE.CanvasTexture(eqCanvas);
  eqTex.colorSpace = THREE.SRGBColorSpace;

  const eqMat = new THREE.MeshBasicMaterial({ map: eqTex });
  const eqGeom = new THREE.PlaneGeometry(0.68, 0.56);
  const eqScreen = new THREE.Mesh(eqGeom, eqMat);
  eqScreen.position.set(0, 1.08, 0.36);
  group.add(eqScreen);
  disposables.push(eqTex, eqMat, eqGeom);

  // Floor additive glow pool
  const glowTex = createRadialGlowTexture('#f59e0b');
  const glowMat = new THREE.MeshBasicMaterial({
    map: glowTex,
    transparent: true,
    opacity: 0.42,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  });
  const glowGeom = new THREE.PlaneGeometry(2.3, 2.3);
  const glow = new THREE.Mesh(glowGeom, glowMat);
  glow.rotation.x = -Math.PI / 2;
  glow.position.set(0, 0.016, 0.32);
  group.add(glow);
  disposables.push(glowTex, glowMat, glowGeom);

  group.traverse((obj) => {
    obj.userData.isJukebox = true;
    obj.userData.cabinetId = placement.id;
  });

  let accum = 0.1;
  const drawEq = (time: number, muted: boolean) => {
    if (!eqCtx) return;
    eqCtx.fillStyle = '#060a14';
    eqCtx.fillRect(0, 0, 256, 192);

    eqCtx.textAlign = 'center';
    eqCtx.fillStyle = muted ? '#94a3b8' : '#00f0ff';
    eqCtx.font = '800 18px monospace';
    eqCtx.fillText(muted ? 'JUKEBOX MUTED [M]' : 'SYNTHWAVE FM', 128, 28);

    const bars = 12;
    const barW = 14;
    const gap = 5;
    const startX = (256 - bars * (barW + gap)) / 2 + gap / 2;
    for (let i = 0; i < bars; i++) {
      const level = muted
        ? 0.08
        : 0.22 + 0.72 * Math.abs(Math.sin(time * (3.2 + (i % 4) * 0.65) + i * 0.7));
      const h = Math.round(level * 112);
      const x = startX + i * (barW + gap);
      const y = 166 - h;
      eqCtx.fillStyle = muted ? '#475569' : i % 3 === 0 ? '#f59e0b' : '#00f0ff';
      eqCtx.fillRect(x, y, barW, h);
    }

    eqCtx.strokeStyle = 'rgba(245, 158, 11, 0.45)';
    eqCtx.lineWidth = 3;
    eqCtx.strokeRect(4, 4, 248, 184);
    eqTex.needsUpdate = true;
  };

  drawEq(0, false);

  return {
    group,
    update(dt: number, time: number, muted: boolean) {
      archCyanMat.emissiveIntensity = muted ? 0.35 : 1.15 + Math.sin(time * 3.1) * 0.25;
      archAmberMat.emissiveIntensity = muted ? 0.3 : 1.1 + Math.cos(time * 2.6) * 0.22;
      glowMat.opacity = muted ? 0.14 : 0.36 + Math.sin(time * 2.4) * 0.08;
      accum += dt;
      if (accum >= 0.08) {
        accum = 0;
        drawEq(time, muted);
      }
    },
    dispose() {
      for (const d of disposables) {
        d.dispose();
      }
    },
  };
}
