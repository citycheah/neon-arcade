import * as THREE from 'three';
import { lerpAngleShortest } from '../arcade/diorama';
import type { Vec2 } from '../arcade/layout';
import { createRadialGlowTexture } from './textures';

export interface BuiltPlayerAvatar {
  group: THREE.Group;
  markerGroup: THREE.Group;
  setWalkMarker: (pos: Vec2 | null) => void;
  update: (
    dt: number,
    time: number,
    moveRatio: number,
    facingYaw: number,
    position: Vec2,
  ) => void;
  dispose: () => void;
}

/**
 * Stylized zero-asset procedural neon arcade avatar (~1.42m tall, front facing local +Z).
 * Includes hi-top sneakers, varsity jacket with back chevron, glowing cyan visor,
 * amber headphone rings, floor presence halo, and a click-to-walk destination beacon.
 */
export function buildPlayerAvatar(): BuiltPlayerAvatar {
  const group = new THREE.Group();
  group.name = 'player-avatar';

  const disposables: Array<{ dispose: () => void }> = [];

  // Shared materials
  const jacketMat = new THREE.MeshStandardMaterial({
    color: '#131f38',
    roughness: 0.45,
    metalness: 0.3,
  });
  const sleeveMat = new THREE.MeshStandardMaterial({
    color: '#1e293b',
    roughness: 0.5,
    metalness: 0.25,
  });
  const pantsMat = new THREE.MeshStandardMaterial({
    color: '#0c1220',
    roughness: 0.65,
    metalness: 0.15,
  });
  const shoeMat = new THREE.MeshStandardMaterial({
    color: '#1f2937',
    roughness: 0.4,
    metalness: 0.2,
  });
  const headMat = new THREE.MeshStandardMaterial({
    color: '#0f172a',
    roughness: 0.35,
    metalness: 0.45,
  });
  const cyanNeonMat = new THREE.MeshStandardMaterial({
    color: '#00f0ff',
    emissive: new THREE.Color('#00f0ff'),
    emissiveIntensity: 1.45,
    roughness: 0.2,
  });
  const amberNeonMat = new THREE.MeshStandardMaterial({
    color: '#f59e0b',
    emissive: new THREE.Color('#f59e0b'),
    emissiveIntensity: 1.25,
    roughness: 0.2,
  });
  disposables.push(
    jacketMat,
    sleeveMat,
    pantsMat,
    shoeMat,
    headMat,
    cyanNeonMat,
    amberNeonMat,
  );

  // Ground presence glow disc + crisp perimeter ring
  const glowTex = createRadialGlowTexture('#00f0ff');
  const glowGeom = new THREE.PlaneGeometry(1.35, 1.35);
  const glowMat = new THREE.MeshBasicMaterial({
    map: glowTex,
    transparent: true,
    opacity: 0.52,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  });
  const glowDisc = new THREE.Mesh(glowGeom, glowMat);
  glowDisc.rotation.x = -Math.PI / 2;
  glowDisc.position.y = 0.018;
  group.add(glowDisc);

  const ringGeom = new THREE.RingGeometry(0.36, 0.43, 32);
  const ringMat = new THREE.MeshBasicMaterial({
    color: '#00f0ff',
    transparent: true,
    opacity: 0.72,
    side: THREE.DoubleSide,
    depthWrite: false,
  });
  const presenceRing = new THREE.Mesh(ringGeom, ringMat);
  presenceRing.rotation.x = -Math.PI / 2;
  presenceRing.position.y = 0.024;
  group.add(presenceRing);
  disposables.push(glowTex, glowGeom, glowMat, ringGeom, ringMat);

  // Body pivot for idle bob & walk bounce
  const bodyPivot = new THREE.Group();
  group.add(bodyPivot);

  // Legs & retro hi-top sneakers with glowing sole strips
  const legGeom = new THREE.BoxGeometry(0.16, 0.40, 0.17);
  const shoeGeom = new THREE.BoxGeometry(0.18, 0.12, 0.29);
  const soleGeom = new THREE.BoxGeometry(0.19, 0.032, 0.30);
  disposables.push(legGeom, shoeGeom, soleGeom);

  const createLeg = (offsetX: number): THREE.Group => {
    const pivot = new THREE.Group();
    pivot.position.set(offsetX, 0.52, 0);

    const leg = new THREE.Mesh(legGeom, pantsMat);
    leg.position.set(0, -0.20, 0);
    pivot.add(leg);

    const shoe = new THREE.Mesh(shoeGeom, shoeMat);
    shoe.position.set(0, -0.44, 0.05);
    pivot.add(shoe);

    const sole = new THREE.Mesh(soleGeom, cyanNeonMat);
    sole.position.set(0, -0.495, 0.05);
    pivot.add(sole);

    bodyPivot.add(pivot);
    return pivot;
  };

  const leftLegPivot = createLeg(-0.13);
  const rightLegPivot = createLeg(0.13);

  // Synthwave varsity jacket torso
  const torsoGeom = new THREE.BoxGeometry(0.46, 0.48, 0.28);
  const torso = new THREE.Mesh(torsoGeom, jacketMat);
  torso.position.set(0, 0.76, 0);
  bodyPivot.add(torso);

  // Glowing cyan collar ring
  const collarGeom = new THREE.TorusGeometry(0.15, 0.028, 8, 20);
  const collar = new THREE.Mesh(collarGeom, cyanNeonMat);
  collar.rotation.x = Math.PI / 2;
  collar.position.set(0, 1.0, 0);
  bodyPivot.add(collar);

  // Back neon chevron badge (visible from the 3rd-person camera looking North!)
  const chevBarGeom = new THREE.BoxGeometry(0.16, 0.036, 0.03);
  const chevL = new THREE.Mesh(chevBarGeom, cyanNeonMat);
  chevL.position.set(-0.055, 0.80, -0.15);
  chevL.rotation.z = -0.58;
  bodyPivot.add(chevL);

  const chevR = new THREE.Mesh(chevBarGeom, cyanNeonMat);
  chevR.position.set(0.055, 0.80, -0.15);
  chevR.rotation.z = 0.58;
  bodyPivot.add(chevR);

  const beltGeom = new THREE.BoxGeometry(0.48, 0.04, 0.30);
  const belt = new THREE.Mesh(beltGeom, amberNeonMat);
  belt.position.set(0, 0.535, 0);
  bodyPivot.add(belt);
  disposables.push(torsoGeom, collarGeom, chevBarGeom, beltGeom);

  // Arms swinging opposite to legs
  const armGeom = new THREE.BoxGeometry(0.12, 0.38, 0.13);
  const cuffGeom = new THREE.BoxGeometry(0.13, 0.045, 0.14);
  disposables.push(armGeom, cuffGeom);

  const createArm = (offsetX: number): THREE.Group => {
    const pivot = new THREE.Group();
    pivot.position.set(offsetX, 0.94, 0);

    const arm = new THREE.Mesh(armGeom, sleeveMat);
    arm.position.set(0, -0.19, 0);
    pivot.add(arm);

    const cuff = new THREE.Mesh(cuffGeom, cyanNeonMat);
    cuff.position.set(0, -0.36, 0);
    pivot.add(cuff);

    bodyPivot.add(pivot);
    return pivot;
  };

  const leftArmPivot = createArm(-0.30);
  const rightArmPivot = createArm(0.30);

  // Head dome + glowing visor + amber headphone rings
  const headGroup = new THREE.Group();
  headGroup.position.set(0, 1.21, 0);
  bodyPivot.add(headGroup);

  const headGeom = new THREE.SphereGeometry(0.21, 20, 16);
  const head = new THREE.Mesh(headGeom, headMat);
  headGroup.add(head);

  const visorGeom = new THREE.BoxGeometry(0.32, 0.088, 0.14);
  const visor = new THREE.Mesh(visorGeom, cyanNeonMat);
  visor.position.set(0, 0.01, 0.155);
  headGroup.add(visor);

  const bandGeom = new THREE.TorusGeometry(0.225, 0.022, 8, 22, Math.PI);
  const band = new THREE.Mesh(bandGeom, amberNeonMat);
  headGroup.add(band);

  const cupGeom = new THREE.TorusGeometry(0.068, 0.022, 8, 16);
  const leftCup = new THREE.Mesh(cupGeom, amberNeonMat);
  leftCup.rotation.y = Math.PI / 2;
  leftCup.position.set(-0.22, 0, 0);
  headGroup.add(leftCup);

  const rightCup = new THREE.Mesh(cupGeom, amberNeonMat);
  rightCup.rotation.y = Math.PI / 2;
  rightCup.position.set(0.22, 0, 0);
  headGroup.add(rightCup);
  disposables.push(headGeom, visorGeom, bandGeom, cupGeom);

  // Floor destination marker beacon shown while auto-walking
  const markerGroup = new THREE.Group();
  markerGroup.name = 'walk-destination-marker';
  markerGroup.visible = false;

  const markerOuterGeom = new THREE.RingGeometry(0.24, 0.31, 28);
  const markerMat = new THREE.MeshBasicMaterial({
    color: '#00f0ff',
    transparent: true,
    opacity: 0.85,
    side: THREE.DoubleSide,
    depthWrite: false,
  });
  const markerOuter = new THREE.Mesh(markerOuterGeom, markerMat);
  markerOuter.rotation.x = -Math.PI / 2;
  markerOuter.position.y = 0.025;
  markerGroup.add(markerOuter);

  const markerInnerGeom = new THREE.CircleGeometry(0.08, 18);
  const markerInnerMat = new THREE.MeshBasicMaterial({
    color: '#f59e0b',
    transparent: true,
    opacity: 0.9,
    side: THREE.DoubleSide,
    depthWrite: false,
  });
  const markerInner = new THREE.Mesh(markerInnerGeom, markerInnerMat);
  markerInner.rotation.x = -Math.PI / 2;
  markerInner.position.y = 0.028;
  markerGroup.add(markerInner);
  disposables.push(markerOuterGeom, markerMat, markerInnerGeom, markerInnerMat);

  let currentYaw = Math.PI;
  let walkCycle = 0;

  return {
    group,
    markerGroup,
    setWalkMarker(pos: Vec2 | null) {
      if (!pos) {
        markerGroup.visible = false;
        return;
      }
      markerGroup.position.set(pos.x, 0, pos.z);
      markerGroup.visible = true;
    },
    update(dt: number, time: number, moveRatio: number, facingYaw: number, position: Vec2) {
      group.position.set(position.x, 0, position.z);

      const yawAlpha = 1 - Math.exp(-14 * dt);
      currentYaw = lerpAngleShortest(currentYaw, facingYaw, yawAlpha);
      group.rotation.y = currentYaw;

      const moving = Math.min(1, Math.max(0, moveRatio));
      if (moving > 0.04) {
        walkCycle += dt * (8.5 + moving * 3.5);
        const swing = Math.sin(walkCycle) * 0.58 * moving;
        leftLegPivot.rotation.x = swing;
        rightLegPivot.rotation.x = -swing;
        leftArmPivot.rotation.x = -swing * 0.85;
        rightArmPivot.rotation.x = swing * 0.85;
        bodyPivot.position.y = Math.abs(Math.sin(walkCycle)) * 0.065 * moving;
      } else {
        const settle = 1 - Math.exp(-10 * dt);
        leftLegPivot.rotation.x *= 1 - settle;
        rightLegPivot.rotation.x *= 1 - settle;
        leftArmPivot.rotation.x *= 1 - settle;
        rightArmPivot.rotation.x *= 1 - settle;
        bodyPivot.position.y = Math.sin(time * 2.8) * 0.018;
      }

      const pulse = 0.5 + 0.5 * Math.sin(time * 3.2);
      ringMat.opacity = 0.56 + pulse * 0.24;
      glowMat.opacity = 0.44 + pulse * 0.14;

      if (markerGroup.visible) {
        const mScale = 0.88 + 0.24 * Math.sin(time * 6.5);
        markerOuter.scale.set(mScale, mScale, 1);
        markerMat.opacity = 0.55 + 0.35 * Math.sin(time * 6.5);
      }
    },
    dispose() {
      for (const d of disposables) {
        d.dispose();
      }
    },
  };
}
