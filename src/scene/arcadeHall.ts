import * as THREE from 'three';
import type { RoomLayout } from '../arcade/layout';
import {
  createArcadeCarpetTexture,
  createEntranceSignTexture,
  createHeroSignTexture,
  createRadialGlowTexture,
  createWallPanelTexture,
} from './textures';

export interface BuiltArcadeHall {
  group: THREE.Group;
  floorMesh: THREE.Mesh;
  setCutawayMode: (cutaway: boolean) => void;
  update: (dt: number, time: number) => void;
  dispose: () => void;
}

/**
 * Builds the procedural neon arcade hall enclosure, ceiling beams, hero signage,
 * entrance glass motif, perimeter LED strips, and drifting dust motes.
 * Zero shadow maps or heavy post-FX passes.
 */
export function buildArcadeHall(layout: RoomLayout): BuiltArcadeHall {
  const group = new THREE.Group();
  group.name = 'arcade-hall';
  const disposables: Array<{ dispose: () => void }> = [];

  const { width, depth, height, halfWidth, halfDepth } = layout;

  // Floor with retro geometric arcade carpet
  const carpetTex = createArcadeCarpetTexture(width, depth);
  const floorGeom = new THREE.PlaneGeometry(width, depth);
  const floorMat = new THREE.MeshStandardMaterial({
    map: carpetTex,
    roughness: 0.88,
    metalness: 0.08,
  });
  const floor = new THREE.Mesh(floorGeom, floorMat);
  floor.rotation.x = -Math.PI / 2;
  floor.userData.isFloor = true;
  group.add(floor);
  disposables.push(carpetTex, floorGeom, floorMat);

  // Groups for seamless 2.5D cutaway diorama <-> 1st-person enclosure switching
  const enclosureGroup = new THREE.Group();
  enclosureGroup.name = 'hall-enclosure-1p';
  group.add(enclosureGroup);

  const dioramaTrimGroup = new THREE.Group();
  dioramaTrimGroup.name = 'hall-cutaway-trim-25d';
  group.add(dioramaTrimGroup);

  // Dark acoustic slat walls
  const wallTexNS = createWallPanelTexture(Math.max(4, Math.round(width / 2.6)), 1);
  const wallTexEW = createWallPanelTexture(Math.max(4, Math.round(depth / 2.6)), 1);
  const wallMatNS = new THREE.MeshStandardMaterial({
    map: wallTexNS,
    roughness: 0.82,
    metalness: 0.22,
  });
  const wallMatEW = new THREE.MeshStandardMaterial({
    map: wallTexEW,
    roughness: 0.82,
    metalness: 0.22,
  });
  const nsGeom = new THREE.PlaneGeometry(width, height);
  const ewGeom = new THREE.PlaneGeometry(depth, height);
  disposables.push(wallTexNS, wallTexEW, wallMatNS, wallMatEW, nsGeom, ewGeom);

  const northWall = new THREE.Mesh(nsGeom, wallMatNS);
  northWall.position.set(0, height / 2, -halfDepth);
  group.add(northWall);

  const southWall = new THREE.Mesh(nsGeom, wallMatNS);
  southWall.position.set(0, height / 2, halfDepth);
  southWall.rotation.y = Math.PI;
  enclosureGroup.add(southWall);

  const westWall = new THREE.Mesh(ewGeom, wallMatEW);
  westWall.position.set(-halfWidth, height / 2, 0);
  westWall.rotation.y = Math.PI / 2;
  group.add(westWall);

  const eastWall = new THREE.Mesh(ewGeom, wallMatEW);
  eastWall.position.set(halfWidth, height / 2, 0);
  eastWall.rotation.y = -Math.PI / 2;
  group.add(eastWall);

  // Ceiling slab (1st-person only)
  const ceilingGeom = new THREE.PlaneGeometry(width, depth);
  const ceilingMat = new THREE.MeshStandardMaterial({
    color: '#050811',
    roughness: 0.95,
    metalness: 0.1,
  });
  const ceiling = new THREE.Mesh(ceilingGeom, ceilingMat);
  ceiling.position.set(0, height, 0);
  ceiling.rotation.x = Math.PI / 2;
  enclosureGroup.add(ceiling);
  disposables.push(ceilingGeom, ceilingMat);

  // Neon ceiling cross-beams (1st-person only)
  const beamMatCyan = new THREE.MeshBasicMaterial({ color: '#00f0ff' });
  const beamMatAmber = new THREE.MeshBasicMaterial({ color: '#f59e0b' });
  const beamMatMagenta = new THREE.MeshBasicMaterial({ color: '#ff2a85' });
  disposables.push(beamMatCyan, beamMatAmber, beamMatMagenta);

  const beamCount = Math.max(3, Math.floor(depth / 3.2));
  const beamGeom = new THREE.BoxGeometry(width - 0.8, 0.06, 0.07);
  const beamCasingGeom = new THREE.BoxGeometry(width - 0.5, 0.16, 0.24);
  const casingMat = new THREE.MeshStandardMaterial({
    color: '#0b101d',
    roughness: 0.7,
    metalness: 0.4,
  });
  disposables.push(beamGeom, beamCasingGeom, casingMat);

  for (let i = 0; i < beamCount; i++) {
    const z = -halfDepth + ((i + 0.5) / beamCount) * depth;
    const casing = new THREE.Mesh(beamCasingGeom, casingMat);
    casing.position.set(0, height - 0.08, z);
    enclosureGroup.add(casing);

    const tube = new THREE.Mesh(beamGeom, i % 2 === 0 ? beamMatCyan : beamMatAmber);
    tube.position.set(0, height - 0.17, z);
    enclosureGroup.add(tube);
  }

  // Perimeter LED floor baseboard & upper cove strips
  const nsStripGeom = new THREE.BoxGeometry(width - 0.12, 0.055, 0.055);
  const ewStripGeom = new THREE.BoxGeometry(0.055, 0.055, depth - 0.12);
  disposables.push(nsStripGeom, ewStripGeom);

  for (const sy of [0.06, height - 0.34]) {
    const mat = sy < 1 ? beamMatCyan : beamMatMagenta;
    const nStrip = new THREE.Mesh(nsStripGeom, mat);
    nStrip.position.set(0, sy, -halfDepth + 0.03);
    group.add(nStrip);

    const sStrip = new THREE.Mesh(nsStripGeom, mat);
    sStrip.position.set(0, sy, halfDepth - 0.03);
    enclosureGroup.add(sStrip);

    const wStrip = new THREE.Mesh(ewStripGeom, mat);
    wStrip.position.set(-halfWidth + 0.03, sy, 0);
    group.add(wStrip);

    const eStrip = new THREE.Mesh(ewStripGeom, mat);
    eStrip.position.set(halfWidth - 0.03, sy, 0);
    group.add(eStrip);
  }

  // Cutaway architectural diorama trim (wall caps, outer backing slabs, low south entrance threshold)
  const capMat = new THREE.MeshStandardMaterial({
    color: '#0c1526',
    roughness: 0.55,
    metalness: 0.4,
  });
  const northCapGeom = new THREE.BoxGeometry(width + 0.36, 0.14, 0.22);
  const sideCapGeom = new THREE.BoxGeometry(0.22, 0.14, depth + 0.18);
  const northBackGeom = new THREE.BoxGeometry(width + 0.36, height + 0.06, 0.18);
  const sideBackGeom = new THREE.BoxGeometry(0.18, height + 0.06, depth + 0.18);
  const plinthGeom = new THREE.BoxGeometry(width + 0.36, 0.22, depth + 0.36);
  const plinthMat = new THREE.MeshStandardMaterial({
    color: '#060a14',
    roughness: 0.85,
    metalness: 0.25,
  });
  disposables.push(capMat, northCapGeom, sideCapGeom, northBackGeom, sideBackGeom, plinthGeom, plinthMat);

  // Subtle floor slab base so the cutaway hall floats like a clean physical diorama
  const plinth = new THREE.Mesh(plinthGeom, plinthMat);
  plinth.position.set(0, -0.12, 0);
  dioramaTrimGroup.add(plinth);

  const northCap = new THREE.Mesh(northCapGeom, capMat);
  northCap.position.set(0, height + 0.04, -halfDepth - 0.07);
  dioramaTrimGroup.add(northCap);

  const westCap = new THREE.Mesh(sideCapGeom, capMat);
  westCap.position.set(-halfWidth - 0.07, height + 0.04, 0);
  dioramaTrimGroup.add(westCap);

  const eastCap = new THREE.Mesh(sideCapGeom, capMat);
  eastCap.position.set(halfWidth + 0.07, height + 0.04, 0);
  dioramaTrimGroup.add(eastCap);

  // Thin outer wall backing slabs give West/East/North cutaway walls real thickness
  const northBack = new THREE.Mesh(northBackGeom, capMat);
  northBack.position.set(0, height / 2, -halfDepth - 0.10);
  dioramaTrimGroup.add(northBack);

  const westBack = new THREE.Mesh(sideBackGeom, capMat);
  westBack.position.set(-halfWidth - 0.10, height / 2, 0);
  dioramaTrimGroup.add(westBack);

  const eastBack = new THREE.Mesh(sideBackGeom, capMat);
  eastBack.position.set(halfWidth + 0.10, height / 2, 0);
  dioramaTrimGroup.add(eastBack);

  // Glowing rim along the cutaway roofline
  const northRimGeom = new THREE.BoxGeometry(width + 0.24, 0.04, 0.04);
  const sideRimGeom = new THREE.BoxGeometry(0.04, 0.04, depth + 0.18);
  const northRim = new THREE.Mesh(northRimGeom, beamMatCyan);
  northRim.position.set(0, height + 0.12, -halfDepth + 0.02);
  dioramaTrimGroup.add(northRim);
  const westRim = new THREE.Mesh(sideRimGeom, beamMatCyan);
  westRim.position.set(-halfWidth + 0.02, height + 0.12, 0);
  dioramaTrimGroup.add(westRim);
  const eastRim = new THREE.Mesh(sideRimGeom, beamMatCyan);
  eastRim.position.set(halfWidth - 0.02, height + 0.12, 0);
  dioramaTrimGroup.add(eastRim);
  disposables.push(northRimGeom, sideRimGeom);

  // Low South entrance threshold curb & glowing doorway welcome mat
  const doorwayHalf = 1.4;
  const curbSegLen = Math.max(0.5, halfWidth - doorwayHalf);
  const curbGeom = new THREE.BoxGeometry(curbSegLen, 0.14, 0.18);
  const curbStripGeom = new THREE.BoxGeometry(curbSegLen - 0.1, 0.035, 0.04);
  const leftCurb = new THREE.Mesh(curbGeom, capMat);
  leftCurb.position.set(-halfWidth + curbSegLen / 2, 0.07, halfDepth);
  dioramaTrimGroup.add(leftCurb);
  const leftCurbLed = new THREE.Mesh(curbStripGeom, beamMatCyan);
  leftCurbLed.position.set(-halfWidth + curbSegLen / 2, 0.155, halfDepth - 0.04);
  dioramaTrimGroup.add(leftCurbLed);

  const rightCurb = new THREE.Mesh(curbGeom, capMat);
  rightCurb.position.set(halfWidth - curbSegLen / 2, 0.07, halfDepth);
  dioramaTrimGroup.add(rightCurb);
  const rightCurbLed = new THREE.Mesh(curbStripGeom, beamMatCyan);
  rightCurbLed.position.set(halfWidth - curbSegLen / 2, 0.155, halfDepth - 0.04);
  dioramaTrimGroup.add(rightCurbLed);

  // Neon entrance threshold welcome bar
  const matBarGeom = new THREE.BoxGeometry(doorwayHalf * 2, 0.03, 0.24);
  const welcomeMat = new THREE.Mesh(matBarGeom, beamMatMagenta);
  welcomeMat.position.set(0, 0.018, halfDepth - 0.05);
  dioramaTrimGroup.add(welcomeMat);

  // Two low neon entrance bollards flanking the doorway
  const bollardGeom = new THREE.BoxGeometry(0.18, 0.68, 0.18);
  const bollardCapGeom = new THREE.BoxGeometry(0.20, 0.06, 0.20);
  for (const bx of [-1.48, 1.48]) {
    const post = new THREE.Mesh(bollardGeom, capMat);
    post.position.set(bx, 0.34, halfDepth);
    dioramaTrimGroup.add(post);

    const glowCap = new THREE.Mesh(bollardCapGeom, beamMatAmber);
    glowCap.position.set(bx, 0.70, halfDepth);
    dioramaTrimGroup.add(glowCap);
  }
  disposables.push(curbGeom, curbStripGeom, matBarGeom, bollardGeom, bollardCapGeom);

  // Backlit North Hero Wall Sign: "NEON ARCADE"
  const heroTex = createHeroSignTexture('NEON ARCADE', 'VIRTUAL CARTRIDGE HALL // 24H');
  const heroMat = new THREE.MeshBasicMaterial({ map: heroTex });
  const heroGeom = new THREE.PlaneGeometry(Math.min(6.4, width - 2.6), 1.38);
  const heroSign = new THREE.Mesh(heroGeom, heroMat);
  heroSign.position.set(0, 3.55, -halfDepth + 0.06);
  group.add(heroSign);
  disposables.push(heroTex, heroMat, heroGeom);

  const heroGlowTex = createRadialGlowTexture('#00f0ff');
  const heroGlowMat = new THREE.MeshBasicMaterial({
    map: heroGlowTex,
    transparent: true,
    opacity: 0.36,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  });
  const heroGlowGeom = new THREE.PlaneGeometry(Math.min(9.0, width), 3.4);
  const heroGlow = new THREE.Mesh(heroGlowGeom, heroGlowMat);
  heroGlow.position.set(0, 3.35, -halfDepth + 0.03);
  group.add(heroGlow);
  disposables.push(heroGlowTex, heroGlowMat, heroGlowGeom);

  // South entrance glass door motif + "OPEN 24H" sign (1st-person only)
  const doorFrameMat = new THREE.MeshStandardMaterial({
    color: '#1e293b',
    roughness: 0.35,
    metalness: 0.75,
  });
  const glassMat = new THREE.MeshStandardMaterial({
    color: '#0b1829',
    emissive: new THREE.Color('#0ea5e9'),
    emissiveIntensity: 0.14,
    roughness: 0.15,
    metalness: 0.85,
  });
  const doorGeom = new THREE.BoxGeometry(2.6, 2.7, 0.08);
  const door = new THREE.Mesh(doorGeom, glassMat);
  door.position.set(0, 1.35, halfDepth - 0.05);
  enclosureGroup.add(door);

  const dividerGeom = new THREE.BoxGeometry(0.10, 2.8, 0.12);
  for (const dx of [-1.32, 0, 1.32]) {
    const mullion = new THREE.Mesh(dividerGeom, doorFrameMat);
    mullion.position.set(dx, 1.4, halfDepth - 0.06);
    enclosureGroup.add(mullion);
  }
  disposables.push(doorFrameMat, glassMat, doorGeom, dividerGeom);

  const entranceTex = createEntranceSignTexture();
  const entranceMat = new THREE.MeshBasicMaterial({ map: entranceTex });
  const entranceGeom = new THREE.PlaneGeometry(2.4, 0.74);
  const entranceSign = new THREE.Mesh(entranceGeom, entranceMat);
  entranceSign.position.set(0, 3.25, halfDepth - 0.07);
  entranceSign.rotation.y = Math.PI;
  enclosureGroup.add(entranceSign);
  disposables.push(entranceTex, entranceMat, entranceGeom);

  // Soft center aisle runner glow stripe leading from entrance to hero row
  const runnerMat = new THREE.MeshBasicMaterial({
    color: '#00f0ff',
    transparent: true,
    opacity: 0.16,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  });
  const runnerGeom = new THREE.PlaneGeometry(0.08, depth - 3.0);
  for (const rx of [-0.95, 0.95]) {
    const runner = new THREE.Mesh(runnerGeom, runnerMat);
    runner.rotation.x = -Math.PI / 2;
    runner.position.set(rx, 0.012, 0.25);
    group.add(runner);
  }
  disposables.push(runnerMat, runnerGeom);

  // Floating dust motes (lightweight THREE.Points)
  const moteCount = 160;
  const positions = new Float32Array(moteCount * 3);
  const baseY = new Float32Array(moteCount);
  const speeds = new Float32Array(moteCount);
  for (let i = 0; i < moteCount; i++) {
    // Deterministic pseudo-random distribution
    const r1 = Math.abs(Math.sin((i + 1) * 12.9898) * 43758.5453) % 1;
    const r2 = Math.abs(Math.sin((i + 1) * 78.233) * 19341.123) % 1;
    const r3 = Math.abs(Math.sin((i + 1) * 45.164) * 28471.719) % 1;
    positions[i * 3] = (r1 - 0.5) * (width - 1.2);
    const y = 0.5 + r2 * (height - 1.0);
    positions[i * 3 + 1] = y;
    baseY[i] = y;
    positions[i * 3 + 2] = (r3 - 0.5) * (depth - 1.2);
    speeds[i] = 0.25 + (i % 7) * 0.08;
  }

  const moteGeom = new THREE.BufferGeometry();
  const posAttr = new THREE.BufferAttribute(positions, 3);
  moteGeom.setAttribute('position', posAttr);
  const moteTex = createRadialGlowTexture('#bae6fd');
  const moteMat = new THREE.PointsMaterial({
    color: '#7dd3fc',
    map: moteTex,
    size: 0.14,
    transparent: true,
    opacity: 0.55,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  });
  const motes = new THREE.Points(moteGeom, moteMat);
  group.add(motes);
  disposables.push(moteGeom, moteTex, moteMat);

  // Subtle balanced ambient lighting — zero shadow maps for smooth laptop/software WebGL.
  const hemi = new THREE.HemisphereLight('#5cc8ff', '#1e1026', 1.05);
  group.add(hemi);

  const keyDir = new THREE.DirectionalLight('#cbe9ff', 0.72);
  keyDir.position.set(2, height + 2.5, 5);
  group.add(keyDir);

  const northFill = new THREE.PointLight('#00f0ff', 16, width * 1.4, 1.6);
  northFill.position.set(0, 3.4, -halfDepth + 1.8);
  group.add(northFill);

  const centerFill = new THREE.PointLight('#f59e0b', 10, depth * 1.1, 1.7);
  centerFill.position.set(0, 3.3, 0.5);
  group.add(centerFill);

  const southFill = new THREE.PointLight('#ff2a85', 11, width * 1.2, 1.7);
  southFill.position.set(0, 3.2, halfDepth - 1.5);
  group.add(southFill);

  const setCutawayMode = (cutaway: boolean): void => {
    enclosureGroup.visible = !cutaway;
    dioramaTrimGroup.visible = cutaway;
  };
  setCutawayMode(true);

  return {
    group,
    floorMesh: floor,
    setCutawayMode,
    update(_dt: number, time: number) {
      heroGlowMat.opacity = 0.30 + Math.sin(time * 1.6) * 0.07;
      for (let i = 0; i < moteCount; i++) {
        const y0 = baseY[i]!;
        const sp = speeds[i]!;
        posAttr.setY(i, y0 + Math.sin(time * sp + i) * 0.24);
      }
      posAttr.needsUpdate = true;
    },
    dispose() {
      for (const d of disposables) {
        d.dispose();
      }
    },
  };
}
