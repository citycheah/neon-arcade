import * as THREE from 'three';
import type { CabinetPlacement } from '../arcade/layout';
import type { GamePlayStats } from '../arcade/state';
import type { MysteryCabinetSpec, ResolvedArcadeGame } from '../registry/games';
import { AttractScreen, MysteryStaticScreen } from './attractScreen';
import {
  createCoinDoorTexture,
  createMarqueeTexture,
  createMysteryDecalTexture,
  createRadialGlowTexture,
} from './textures';

export interface BuiltCabinet {
  id: string;
  placement: CabinetPlacement;
  game?: ResolvedArcadeGame;
  mystery?: MysteryCabinetSpec;
  group: THREE.Group;
  primaryTrimMaterial: THREE.MeshStandardMaterial;
  floorGlowMaterial: THREE.MeshBasicMaterial;
  attractScreen?: AttractScreen;
  mysteryScreen?: MysteryStaticScreen;
  setHighlighted: (active: boolean) => void;
  update: (dt: number, time: number) => void;
  dispose: () => void;
}

const SHARED_COIN_DOOR_TEX = { tex: null as THREE.CanvasTexture | null };
function getCoinDoorTexture(): THREE.CanvasTexture {
  if (!SHARED_COIN_DOOR_TEX.tex) {
    SHARED_COIN_DOOR_TEX.tex = createCoinDoorTexture();
  }
  return SHARED_COIN_DOOR_TEX.tex;
}

/**
 * Builds the classic extruded arcade cabinet side silhouette geometry.
 * Local coordinates: cabinet sits on Y=0, front faces +Z, centered on X=0.
 */
function createSideProfileShape(): THREE.Shape {
  const s = new THREE.Shape();
  // X in shape coordinates maps to Z in world (after rotating -PI/2 around Y? No, we extrude along X!)
  // We define (z, y) directly then rotateY(-PI/2) so extruded +Z becomes +X.
  s.moveTo(-0.56, 0);
  s.lineTo(0.46, 0); // bottom base
  s.lineTo(0.46, 0.78); // front base up to control panel underside
  s.lineTo(0.62, 0.90); // control panel overhang lip
  s.lineTo(0.62, 1.04); // control panel top front
  s.lineTo(0.32, 1.12); // back edge of control panel
  s.lineTo(0.24, 1.88); // recessed screen bay wall
  s.lineTo(0.48, 2.02); // marquee visor bottom
  s.lineTo(0.48, 2.34); // marquee front vertical
  s.lineTo(0.18, 2.48); // roof bevel
  s.lineTo(-0.56, 2.48); // top back
  s.closePath();
  return s;
}

function tagInteractiveTree(root: THREE.Object3D, data: Record<string, unknown>): void {
  root.traverse((obj) => {
    Object.assign(obj.userData, data);
  });
}

function buildCurvedCrtGeometry(width: number, height: number): THREE.BufferGeometry {
  const geom = new THREE.PlaneGeometry(width, height, 10, 8);
  const pos = geom.attributes.position;
  if (pos) {
    for (let i = 0; i < pos.count; i++) {
      const x = pos.getX(i);
      const y = pos.getY(i);
      const nx = x / (width / 2);
      const ny = y / (height / 2);
      // Gentle convex CRT glass bulge
      const bulge = Math.max(0, 1 - (nx * nx * 0.65 + ny * ny * 0.65)) * 0.045;
      pos.setZ(i, bulge);
    }
  }
  geom.computeVertexNormals();
  return geom;
}

function buildChassisParts(params: {
  group: THREE.Group;
  bodyColor: string;
  primaryColor: string;
  secondaryColor: string;
  dimmed: boolean;
}): {
  primaryTrimMaterial: THREE.MeshStandardMaterial;
  secondaryTrimMaterial: THREE.MeshStandardMaterial;
  buttonMaterials: THREE.MeshStandardMaterial[];
  disposables: Array<{ dispose: () => void }>;
} {
  const { group, bodyColor, primaryColor, secondaryColor, dimmed } = params;
  const disposables: Array<{ dispose: () => void }> = [];

  const bodyMat = new THREE.MeshStandardMaterial({
    color: bodyColor,
    roughness: dimmed ? 0.85 : 0.45,
    metalness: dimmed ? 0.15 : 0.35,
  });
  disposables.push(bodyMat);

  const primaryTrimMaterial = new THREE.MeshStandardMaterial({
    color: primaryColor,
    emissive: new THREE.Color(primaryColor),
    emissiveIntensity: dimmed ? 0.18 : 1.15,
    roughness: 0.25,
    metalness: 0.1,
  });
  disposables.push(primaryTrimMaterial);

  const secondaryTrimMaterial = new THREE.MeshStandardMaterial({
    color: secondaryColor,
    emissive: new THREE.Color(secondaryColor),
    emissiveIntensity: dimmed ? 0.15 : 0.85,
    roughness: 0.3,
    metalness: 0.1,
  });
  disposables.push(secondaryTrimMaterial);

  // Sculpted side cheeks extruded from classic arcade profile
  const sideShape = createSideProfileShape();
  const sideGeom = new THREE.ExtrudeGeometry(sideShape, {
    depth: 0.09,
    bevelEnabled: true,
    bevelThickness: 0.015,
    bevelSize: 0.015,
    bevelSegments: 2,
  });
  // Shape X -> +Z, shape Y -> +Y, extrude depth -> -X after rotateY(-Math.PI/2)
  sideGeom.rotateY(-Math.PI / 2);
  disposables.push(sideGeom);

  const leftSide = new THREE.Mesh(sideGeom, bodyMat);
  leftSide.position.x = -0.60;
  group.add(leftSide);

  const rightSide = new THREE.Mesh(sideGeom, bodyMat);
  rightSide.position.x = 0.69;
  group.add(rightSide);

  // Glowing front T-molding trim bars following both cabinet edges
  const moldingPoints = [
    new THREE.Vector3(0, 0.04, 0.47),
    new THREE.Vector3(0, 0.78, 0.47),
    new THREE.Vector3(0, 0.90, 0.63),
    new THREE.Vector3(0, 1.04, 0.63),
    new THREE.Vector3(0, 1.12, 0.33),
    new THREE.Vector3(0, 1.88, 0.25),
    new THREE.Vector3(0, 2.02, 0.49),
    new THREE.Vector3(0, 2.34, 0.49),
    new THREE.Vector3(0, 2.48, 0.18),
  ];
  const moldingCurve = new THREE.CatmullRomCurve3(moldingPoints, false, 'catmullrom', 0.05);
  const moldingGeom = new THREE.TubeGeometry(moldingCurve, 28, 0.022, 6, false);
  disposables.push(moldingGeom);

  const leftTrim = new THREE.Mesh(moldingGeom, primaryTrimMaterial);
  leftTrim.position.x = -0.645;
  group.add(leftTrim);

  const rightTrim = new THREE.Mesh(moldingGeom, primaryTrimMaterial);
  rightTrim.position.x = 0.645;
  group.add(rightTrim);

  // Main rear/core cabinet carcass
  const backBoxGeom = new THREE.BoxGeometry(1.22, 2.46, 0.80);
  const backBox = new THREE.Mesh(backBoxGeom, bodyMat);
  backBox.position.set(0, 1.23, -0.15);
  group.add(backBox);
  disposables.push(backBoxGeom);

  // Lower coin pedestal panel
  const baseFrontGeom = new THREE.BoxGeometry(1.22, 0.84, 0.24);
  const baseFront = new THREE.Mesh(baseFrontGeom, bodyMat);
  baseFront.position.set(0, 0.42, 0.34);
  group.add(baseFront);
  disposables.push(baseFrontGeom);

  // Coin door plate
  const coinDoorMat = new THREE.MeshStandardMaterial({
    map: getCoinDoorTexture(),
    emissive: new THREE.Color('#f59e0b'),
    emissiveMap: getCoinDoorTexture(),
    emissiveIntensity: dimmed ? 0.06 : 0.42,
    roughness: 0.45,
    metalness: 0.6,
  });
  const coinDoorGeom = new THREE.PlaneGeometry(0.56, 0.56);
  const coinDoor = new THREE.Mesh(coinDoorGeom, coinDoorMat);
  coinDoor.position.set(0, 0.44, 0.468);
  group.add(coinDoor);
  disposables.push(coinDoorMat, coinDoorGeom);

  // Angled control deck
  const deckGeom = new THREE.BoxGeometry(1.26, 0.14, 0.48);
  const deck = new THREE.Mesh(deckGeom, bodyMat);
  deck.position.set(0, 0.99, 0.42);
  deck.rotation.x = 0.22;
  group.add(deck);
  disposables.push(deckGeom);

  // Control deck front accent strip
  const deckStripGeom = new THREE.BoxGeometry(1.24, 0.04, 0.03);
  const deckStrip = new THREE.Mesh(deckStripGeom, secondaryTrimMaterial);
  deckStrip.position.set(0, 0.92, 0.635);
  group.add(deckStrip);
  disposables.push(deckStripGeom);

  // Chrome ball-top joystick
  const metalMat = new THREE.MeshStandardMaterial({
    color: '#cbd5e1',
    roughness: 0.2,
    metalness: 0.85,
  });
  const stickGeom = new THREE.CylinderGeometry(0.015, 0.015, 0.12, 10);
  const stick = new THREE.Mesh(stickGeom, metalMat);
  stick.position.set(-0.28, 1.12, 0.45);
  stick.rotation.x = 0.14;
  group.add(stick);

  const ballGeom = new THREE.SphereGeometry(0.042, 14, 12);
  const ball = new THREE.Mesh(ballGeom, secondaryTrimMaterial);
  ball.position.set(-0.28, 1.19, 0.46);
  group.add(ball);
  disposables.push(metalMat, stickGeom, ballGeom);

  // 6 glowing arcade buttons arranged in 2x3 cluster
  const buttonMaterials: THREE.MeshStandardMaterial[] = [];
  const btnGeom = new THREE.CylinderGeometry(0.036, 0.04, 0.032, 14);
  disposables.push(btnGeom);
  for (let row = 0; row < 2; row++) {
    for (let col = 0; col < 3; col++) {
      const btnColor = (row + col) % 2 === 0 ? primaryColor : secondaryColor;
      const btnMat = new THREE.MeshStandardMaterial({
        color: btnColor,
        emissive: new THREE.Color(btnColor),
        emissiveIntensity: dimmed ? 0.08 : 0.95,
        roughness: 0.25,
      });
      buttonMaterials.push(btnMat);
      disposables.push(btnMat);

      const btn = new THREE.Mesh(btnGeom, btnMat);
      btn.position.set(0.06 + col * 0.12, 1.075 - row * 0.025, 0.42 + row * 0.11);
      btn.rotation.x = 0.22;
      group.add(btn);
    }
  }

  return { primaryTrimMaterial, secondaryTrimMaterial, buttonMaterials, disposables };
}

export function buildPlayableCabinet(
  placement: CabinetPlacement,
  game: ResolvedArcadeGame,
  initialStats?: GamePlayStats,
): BuiltCabinet {
  const group = new THREE.Group();
  group.name = `cabinet-${game.id}`;
  group.position.set(placement.position.x, placement.position.y, placement.position.z);
  group.rotation.y = placement.rotationY;

  const { primaryTrimMaterial, secondaryTrimMaterial, buttonMaterials, disposables } =
    buildChassisParts({
      group,
      bodyColor: game.theme.cabinetBody,
      primaryColor: game.theme.primary,
      secondaryColor: game.theme.secondary,
      dimmed: false,
    });

  // Backlit Marquee Header
  const marqueeTex = createMarqueeTexture(
    game.marqueeLabel,
    game.subtitle,
    game.theme.primary,
    game.theme.secondary,
  );
  const marqueeMat = new THREE.MeshBasicMaterial({ map: marqueeTex });
  const marqueeGeom = new THREE.PlaneGeometry(1.18, 0.30);
  const marquee = new THREE.Mesh(marqueeGeom, marqueeMat);
  marquee.position.set(0, 2.18, 0.488);
  group.add(marquee);
  disposables.push(marqueeTex, marqueeMat, marqueeGeom);

  // Speaker grille accent under marquee
  const grilleGeom = new THREE.BoxGeometry(0.92, 0.045, 0.04);
  const grille = new THREE.Mesh(grilleGeom, primaryTrimMaterial);
  grille.position.set(0, 1.98, 0.36);
  group.add(grille);
  disposables.push(grilleGeom);

  // Curved animated attract-mode CRT screen recessed in bay
  const attractScreen = new AttractScreen(game, initialStats);
  const bezelGeom = new THREE.BoxGeometry(1.16, 0.86, 0.08);
  const bezelMat = new THREE.MeshStandardMaterial({
    color: '#060911',
    roughness: 0.7,
    metalness: 0.3,
  });
  const bezel = new THREE.Mesh(bezelGeom, bezelMat);
  bezel.position.set(0, 1.48, 0.27);
  bezel.rotation.x = -0.10;
  group.add(bezel);
  disposables.push(bezelGeom, bezelMat);

  const crtGeom = buildCurvedCrtGeometry(0.98, 0.74);
  const crtMat = new THREE.MeshBasicMaterial({ map: attractScreen.texture });
  const crtMesh = new THREE.Mesh(crtGeom, crtMat);
  crtMesh.position.set(0, 1.48, 0.312);
  crtMesh.rotation.x = -0.10;
  group.add(crtMesh);
  disposables.push(crtGeom, crtMat);

  // Additive radial floor glow pool under the cabinet front
  const glowTex = createRadialGlowTexture(game.theme.primary);
  const floorGlowMat = new THREE.MeshBasicMaterial({
    map: glowTex,
    transparent: true,
    opacity: 0.56,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  });
  const floorGlowGeom = new THREE.PlaneGeometry(2.9, 2.8);
  const floorGlow = new THREE.Mesh(floorGlowGeom, floorGlowMat);
  floorGlow.rotation.x = -Math.PI / 2;
  floorGlow.position.set(0, 0.015, 0.95);
  group.add(floorGlow);
  disposables.push(glowTex, floorGlowMat, floorGlowGeom);

  // Secondary vertical wall halo behind the cabinet
  const haloTex = createRadialGlowTexture(game.theme.secondary);
  const haloMat = new THREE.MeshBasicMaterial({
    map: haloTex,
    transparent: true,
    opacity: 0.32,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  });
  const haloGeom = new THREE.PlaneGeometry(2.8, 3.2);
  const halo = new THREE.Mesh(haloGeom, haloMat);
  halo.position.set(0, 1.55, -0.58);
  group.add(halo);
  disposables.push(haloTex, haloMat, haloGeom);

  tagInteractiveTree(group, {
    cabinetId: placement.id,
    gameId: game.id,
    isMystery: false,
  });

  let highlighted = false;

  return {
    id: placement.id,
    placement,
    game,
    group,
    primaryTrimMaterial,
    floorGlowMaterial: floorGlowMat,
    attractScreen,
    setHighlighted(active: boolean) {
      highlighted = active;
      primaryTrimMaterial.emissiveIntensity = active ? 2.4 : 1.15;
      secondaryTrimMaterial.emissiveIntensity = active ? 1.85 : 0.85;
      for (const m of buttonMaterials) {
        m.emissiveIntensity = active ? 1.9 : 0.95;
      }
      haloMat.opacity = active ? 0.58 : 0.32;
    },
    update(dt: number, time: number) {
      attractScreen.update(dt);
      const pulse = 0.5 + 0.5 * Math.sin(time * 2.2 + placement.position.x);
      floorGlowMat.opacity = highlighted ? 0.85 : 0.44 + pulse * 0.16;
    },
    dispose() {
      attractScreen.dispose();
      for (const d of disposables) {
        d.dispose();
      }
    },
  };
}

export function buildMysteryCabinet(
  placement: CabinetPlacement,
  spec: MysteryCabinetSpec,
): BuiltCabinet {
  const group = new THREE.Group();
  group.name = `mystery-${spec.id}`;
  group.position.set(placement.position.x, placement.position.y, placement.position.z);
  group.rotation.y = placement.rotationY;

  const { primaryTrimMaterial, disposables } = buildChassisParts({
    group,
    bodyColor: '#101218',
    primaryColor: spec.accentColor,
    secondaryColor: '#334155',
    dimmed: true,
  });

  // Dimmed marquee panel
  const marqueeTex = createMysteryDecalTexture(spec.label, spec.sublabel, spec.accentColor);
  const marqueeMat = new THREE.MeshBasicMaterial({
    map: marqueeTex,
    color: new THREE.Color('#94a3b8'),
  });
  const marqueeGeom = new THREE.PlaneGeometry(1.16, 0.30);
  const marquee = new THREE.Mesh(marqueeGeom, marqueeMat);
  marquee.position.set(0, 2.18, 0.488);
  group.add(marquee);
  disposables.push(marqueeTex, marqueeMat, marqueeGeom);

  // Flickering static screen behind translucent tarp
  const mysteryScreen = new MysteryStaticScreen(spec);
  const crtGeom = buildCurvedCrtGeometry(0.96, 0.72);
  const crtMat = new THREE.MeshBasicMaterial({ map: mysteryScreen.texture });
  const crtMesh = new THREE.Mesh(crtGeom, crtMat);
  crtMesh.position.set(0, 1.48, 0.31);
  crtMesh.rotation.x = -0.10;
  group.add(crtMesh);
  disposables.push(crtGeom, crtMat);

  // Draped dark cloth shroud over upper crown & right corner
  const tarpMat = new THREE.MeshStandardMaterial({
    color: spec.dimColor,
    roughness: 0.96,
    metalness: 0.02,
    side: THREE.DoubleSide,
  });
  const tarpTopGeom = new THREE.BoxGeometry(1.42, 0.24, 1.18);
  const tarpTop = new THREE.Mesh(tarpTopGeom, tarpMat);
  tarpTop.position.set(0, 2.48, -0.02);
  tarpTop.rotation.z = 0.03;
  group.add(tarpTop);

  const tarpSideGeom = new THREE.PlaneGeometry(1.2, 1.42, 6, 6);
  const tPos = tarpSideGeom.attributes.position;
  if (tPos) {
    for (let i = 0; i < tPos.count; i++) {
      const x = tPos.getX(i);
      tPos.setZ(i, Math.sin(x * 8) * 0.035);
    }
  }
  tarpSideGeom.computeVertexNormals();
  const tarpDrape = new THREE.Mesh(tarpSideGeom, tarpMat);
  tarpDrape.position.set(0.16, 1.72, 0.56);
  tarpDrape.rotation.z = -0.12;
  tarpDrape.rotation.x = -0.08;
  group.add(tarpDrape);
  disposables.push(tarpMat, tarpTopGeom, tarpSideGeom);

  // Diagonal neon placard across front
  const decalMat = new THREE.MeshBasicMaterial({ map: marqueeTex });
  const decalGeom = new THREE.PlaneGeometry(1.18, 0.42);
  const decal = new THREE.Mesh(decalGeom, decalMat);
  decal.position.set(0, 1.42, 0.62);
  decal.rotation.z = -0.18;
  group.add(decal);
  disposables.push(decalMat, decalGeom);

  // Faint floor glow pool
  const glowTex = createRadialGlowTexture(spec.accentColor);
  const floorGlowMat = new THREE.MeshBasicMaterial({
    map: glowTex,
    transparent: true,
    opacity: 0.2,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  });
  const floorGlowGeom = new THREE.PlaneGeometry(2.4, 2.4);
  const floorGlow = new THREE.Mesh(floorGlowGeom, floorGlowMat);
  floorGlow.rotation.x = -Math.PI / 2;
  floorGlow.position.set(0, 0.015, 0.8);
  group.add(floorGlow);
  disposables.push(glowTex, floorGlowMat, floorGlowGeom);

  tagInteractiveTree(group, {
    cabinetId: placement.id,
    isMystery: true,
  });

  let highlighted = false;

  return {
    id: placement.id,
    placement,
    mystery: spec,
    group,
    primaryTrimMaterial,
    floorGlowMaterial: floorGlowMat,
    mysteryScreen,
    setHighlighted(active: boolean) {
      highlighted = active;
      primaryTrimMaterial.emissiveIntensity = active ? 0.65 : 0.18;
    },
    update(dt: number, time: number) {
      mysteryScreen.update(dt);
      const flicker = Math.sin(time * 9.3 + placement.position.z) > 0.72 ? 0.1 : 0.22;
      floorGlowMat.opacity = highlighted ? 0.42 : flicker;
    },
    dispose() {
      mysteryScreen.dispose();
      for (const d of disposables) {
        d.dispose();
      }
    },
  };
}
