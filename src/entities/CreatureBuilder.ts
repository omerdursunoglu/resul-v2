import * as THREE from 'three';
import { EnemyArchetype, EnemyDefinition } from '../types/game';

export interface EnemyVisual {
  root: THREE.Group;
  body: THREE.Group;
  limbs: THREE.Object3D[];
  wings?: [THREE.Object3D, THREE.Object3D];
  jaw?: THREE.Object3D;
  bodyMat: THREE.MeshStandardMaterial;
  accentMat: THREE.MeshStandardMaterial;
  heightOffset: number;
}

export function buildCreatureModel(def: EnemyDefinition): EnemyVisual {
  const root = new THREE.Group();
  const body = new THREE.Group();
  root.add(body);

  const bodyMat = new THREE.MeshStandardMaterial({
    color: def.primaryColor,
    roughness: 0.65,
    metalness: def.tier === 'elite' || def.tier === 'boss' ? 0.35 : 0.15,
  });

  const accentMat = new THREE.MeshStandardMaterial({
    color: def.accentColor,
    emissive: def.accentColor,
    emissiveIntensity: def.tier === 'boss' || def.isDragon ? 1.8 : 1.2,
    roughness: 0.3,
  });

  const darkMat = new THREE.MeshStandardMaterial({ color: 0x14131a, roughness: 0.7, metalness: 0.4 });
  const limbs: THREE.Object3D[] = [];
  let wings: [THREE.Object3D, THREE.Object3D] | undefined;
  let jaw: THREE.Object3D | undefined;
  let heightOffset = 1.6 * def.scale;

  if (def.isDragon) {
    const res = buildDragonAnatomy(body, bodyMat, accentMat, darkMat, def.archetype);
    limbs.push(...res.legs);
    wings = res.wings;
    jaw = res.jaw;
    heightOffset = 3.2 * def.scale;
  } else if (def.archetype === 'dark_wolf') {
    buildQuadrupedWolf(body, bodyMat, accentMat, limbs);
    heightOffset = 1.2 * def.scale;
  } else if (def.archetype === 'giant_spider' || def.archetype === 'brood_queen') {
    buildSpiderAnatomy(body, bodyMat, accentMat, limbs, def.archetype === 'brood_queen');
    heightOffset = 1.4 * def.scale;
  } else {
    buildHumanoidCreature(body, bodyMat, accentMat, darkMat, limbs, def);
    heightOffset = (def.tier === 'boss' ? 3.5 : 2.0) * def.scale;
  }

  root.scale.setScalar(def.scale);
  return { root, body, limbs, wings, jaw, bodyMat, accentMat, heightOffset };
}

function buildDragonAnatomy(
  body: THREE.Group,
  scaleMat: THREE.MeshStandardMaterial,
  accentMat: THREE.MeshStandardMaterial,
  hornMat: THREE.MeshStandardMaterial,
  archetype: EnemyArchetype,
): { legs: THREE.Object3D[]; wings: [THREE.Object3D, THREE.Object3D]; jaw: THREE.Object3D } {
  const legs: THREE.Object3D[] = [];

  // Muscular scaled torso
  const torso = new THREE.Mesh(new THREE.CapsuleGeometry(0.62, 1.5, 6, 12), scaleMat);
  torso.rotation.x = Math.PI / 2;
  torso.position.y = 1.45;
  torso.castShadow = true;
  body.add(torso);

  // Dorsal spine ridges
  for (let i = 0; i < 6; i++) {
    const spine = new THREE.Mesh(new THREE.ConeGeometry(0.12, 0.42, 4), accentMat);
    spine.position.set(0, 2.08, 0.7 - i * 0.45);
    spine.rotation.x = -0.35;
    body.add(spine);
  }

  // Long articulated neck + Head
  const neck = new THREE.Mesh(new THREE.CylinderGeometry(0.26, 0.42, 1.35, 8), scaleMat);
  neck.position.set(0, 2.15, 1.15);
  neck.rotation.x = 0.55;
  neck.castShadow = true;
  body.add(neck);

  const headGroup = new THREE.Group();
  headGroup.position.set(0, 2.72, 1.68);
  body.add(headGroup);

  const skull = new THREE.Mesh(new THREE.BoxGeometry(0.56, 0.42, 0.85), scaleMat);
  skull.position.z = 0.2;
  skull.castShadow = true;
  headGroup.add(skull);

  const snout = new THREE.Mesh(new THREE.BoxGeometry(0.38, 0.24, 0.65), scaleMat);
  snout.position.set(0, 0.04, 0.72);
  headGroup.add(snout);

  // Lower jaw + teeth
  const jawGroup = new THREE.Group();
  jawGroup.position.set(0, -0.1, 0.25);
  const lowerJaw = new THREE.Mesh(new THREE.BoxGeometry(0.34, 0.14, 0.78), scaleMat);
  lowerJaw.position.z = 0.35;
  jawGroup.add(lowerJaw);

  for (let t = -1; t <= 1; t += 2) {
    const fang = new THREE.Mesh(new THREE.ConeGeometry(0.04, 0.16, 4), new THREE.MeshStandardMaterial({ color: 0xfef3c7 }));
    fang.position.set(t * 0.12, 0.12, 0.68);
    jawGroup.add(fang);
  }
  headGroup.add(jawGroup);

  // Glowing Dragon Eyes & Swept Horns
  for (const s of [-1, 1]) {
    const eye = new THREE.Mesh(new THREE.SphereGeometry(0.08, 8, 8), accentMat);
    eye.position.set(s * 0.24, 0.1, 0.42);
    headGroup.add(eye);

    const horn = new THREE.Mesh(new THREE.ConeGeometry(0.11, 0.85, 6), hornMat);
    horn.position.set(s * 0.26, 0.32, -0.25);
    horn.rotation.x = -0.85;
    horn.rotation.z = s * -0.25;
    headGroup.add(horn);
  }

  // Articulated Leathery Wings (Left & Right)
  const wingMembraneMat = new THREE.MeshStandardMaterial({
    color: archetype === 'golden_dragon' ? 0xd97706 : scaleMat.color,
    emissive: accentMat.color,
    emissiveIntensity: 0.25,
    roughness: 0.6,
    side: THREE.DoubleSide,
  });

  const makeWing = (side: number): THREE.Group => {
    const wingPivot = new THREE.Group();
    wingPivot.position.set(side * 0.55, 1.85, 0.35);

    const bone1 = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.1, 2.2, 6), hornMat);
    bone1.rotation.z = side * -Math.PI * 0.42;
    bone1.position.set(side * 1.0, 0.45, 0);
    wingPivot.add(bone1);

    const bone2 = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.08, 2.1, 6), hornMat);
    bone2.rotation.z = side * -Math.PI * 0.55;
    bone2.position.set(side * 2.8, 0.55, -0.2);
    wingPivot.add(bone2);

    const membraneShape = new THREE.Shape();
    membraneShape.moveTo(0, 0);
    membraneShape.lineTo(side * 2.0, 0.7);
    membraneShape.lineTo(side * 3.8, 0.4);
    membraneShape.lineTo(side * 3.1, -1.2);
    membraneShape.lineTo(side * 1.4, -1.0);
    membraneShape.lineTo(0, -0.5);
    membraneShape.closePath();

    const membrane = new THREE.Mesh(new THREE.ShapeGeometry(membraneShape), wingMembraneMat);
    membrane.rotation.x = Math.PI * 0.35;
    membrane.castShadow = true;
    wingPivot.add(membrane);

    body.add(wingPivot);
    return wingPivot;
  };

  const wingL = makeWing(-1);
  const wingR = makeWing(1);

  // 4 Clawed Legs
  for (const [lx, lz] of [
    [-0.58, 0.65],
    [0.58, 0.65],
    [-0.6, -0.65],
    [0.6, -0.65],
  ]) {
    const leg = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.12, 1.15, 7), scaleMat);
    leg.position.set(lx, 0.65, lz);
    leg.castShadow = true;
    body.add(leg);
    legs.push(leg);
  }

  // Spiked Tail
  for (let i = 0; i < 4; i++) {
    const seg = new THREE.Mesh(new THREE.ConeGeometry(0.32 - i * 0.06, 0.85, 6), scaleMat);
    seg.rotation.x = -Math.PI / 2;
    seg.position.set(0, 1.2 - i * 0.12, -1.2 - i * 0.68);
    body.add(seg);
  }

  return { legs, wings: [wingL, wingR], jaw: jawGroup };
}

function buildQuadrupedWolf(
  body: THREE.Group,
  furMat: THREE.MeshStandardMaterial,
  eyeMat: THREE.MeshStandardMaterial,
  limbs: THREE.Object3D[],
): void {
  const torso = new THREE.Mesh(new THREE.CapsuleGeometry(0.36, 0.9, 6, 10), furMat);
  torso.rotation.x = Math.PI / 2;
  torso.position.y = 0.82;
  torso.castShadow = true;
  body.add(torso);

  const head = new THREE.Mesh(new THREE.BoxGeometry(0.36, 0.34, 0.55), furMat);
  head.position.set(0, 1.05, 0.72);
  head.castShadow = true;
  body.add(head);

  const snout = new THREE.Mesh(new THREE.ConeGeometry(0.14, 0.38, 6), furMat);
  snout.rotation.x = Math.PI / 2;
  snout.position.set(0, 0.99, 1.08);
  body.add(snout);

  for (const s of [-1, 1]) {
    const ear = new THREE.Mesh(new THREE.ConeGeometry(0.08, 0.24, 4), furMat);
    ear.position.set(s * 0.13, 1.28, 0.62);
    body.add(ear);

    const eye = new THREE.Mesh(new THREE.SphereGeometry(0.045, 6, 6), eyeMat);
    eye.position.set(s * 0.12, 1.1, 0.96);
    body.add(eye);
  }

  const tail = new THREE.Mesh(new THREE.ConeGeometry(0.12, 0.75, 6), furMat);
  tail.rotation.x = -0.9;
  tail.position.set(0, 0.95, -0.78);
  body.add(tail);

  for (const [lx, lz] of [
    [-0.22, 0.42],
    [0.22, 0.42],
    [-0.22, -0.42],
    [0.22, -0.42],
  ]) {
    const leg = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.06, 0.72, 6), furMat);
    leg.position.set(lx, 0.36, lz);
    leg.castShadow = true;
    body.add(leg);
    limbs.push(leg);
  }
}

function buildSpiderAnatomy(
  body: THREE.Group,
  chitinMat: THREE.MeshStandardMaterial,
  venomMat: THREE.MeshStandardMaterial,
  limbs: THREE.Object3D[],
  isQueen: boolean,
): void {
  const abdomen = new THREE.Mesh(new THREE.SphereGeometry(0.62, 12, 10), chitinMat);
  abdomen.scale.set(1, 0.82, 1.35);
  abdomen.position.set(0, 0.82, -0.58);
  abdomen.castShadow = true;
  body.add(abdomen);

  const venomPatch = new THREE.Mesh(new THREE.SphereGeometry(0.28, 8, 8), venomMat);
  venomPatch.position.set(0, 1.18, -0.62);
  body.add(venomPatch);

  const thorax = new THREE.Mesh(new THREE.SphereGeometry(0.38, 10, 10), chitinMat);
  thorax.position.set(0, 0.72, 0.35);
  thorax.castShadow = true;
  body.add(thorax);

  if (isQueen) {
    const crown = new THREE.Mesh(new THREE.ConeGeometry(0.28, 0.55, 6), venomMat);
    crown.position.set(0, 1.25, 0.35);
    body.add(crown);
  }

  // Fangs & Cluster of glowing eyes
  for (const s of [-1, 1]) {
    const eye = new THREE.Mesh(new THREE.SphereGeometry(0.065, 6, 6), venomMat);
    eye.position.set(s * 0.14, 0.84, 0.68);
    body.add(eye);

    const fang = new THREE.Mesh(new THREE.ConeGeometry(0.06, 0.28, 5), venomMat);
    fang.rotation.x = Math.PI * 0.85;
    fang.position.set(s * 0.12, 0.56, 0.72);
    body.add(fang);
  }

  // 8 Articulated Spider Legs
  for (let i = 0; i < 4; i++) {
    for (const side of [-1, 1]) {
      const legPivot = new THREE.Group();
      legPivot.position.set(side * 0.35, 0.72, 0.32 - i * 0.25);

      const upper = new THREE.Mesh(new THREE.CylinderGeometry(0.055, 0.045, 0.75, 5), chitinMat);
      upper.rotation.z = side * -0.9;
      upper.position.set(side * 0.32, 0.2, 0);
      legPivot.add(upper);

      const lower = new THREE.Mesh(new THREE.CylinderGeometry(0.045, 0.02, 0.9, 5), chitinMat);
      lower.rotation.z = side * 0.35;
      lower.position.set(side * 0.72, -0.25, 0);
      legPivot.add(lower);

      body.add(legPivot);
      limbs.push(legPivot);
    }
  }
}

function buildHumanoidCreature(
  body: THREE.Group,
  bodyMat: THREE.MeshStandardMaterial,
  accentMat: THREE.MeshStandardMaterial,
  darkMat: THREE.MeshStandardMaterial,
  limbs: THREE.Object3D[],
  def: EnemyDefinition,
): void {
  const isBulky =
    def.archetype === 'stone_golem' ||
    def.archetype === 'orc' ||
    def.archetype === 'frost_giant' ||
    def.archetype === 'infernal_titan' ||
    def.archetype === 'abyssal_behemoth';

  const chestW = isBulky ? 0.46 : 0.3;
  const torso = new THREE.Mesh(
    new THREE.CylinderGeometry(chestW, chestW * 0.74, 0.75, isBulky ? 7 : 10),
    bodyMat,
  );
  torso.position.y = 1.25;
  torso.castShadow = true;
  body.add(torso);

  // Glowing chest core for golems, titans, behemoth, shadow king
  if (def.tier === 'elite' || def.tier === 'boss') {
    const core = new THREE.Mesh(new THREE.OctahedronGeometry(0.16, 0), accentMat);
    core.position.set(0, 1.32, chestW * 0.82);
    body.add(core);
  }

  // Head
  const head = new THREE.Mesh(
    def.archetype === 'skeleton' ? new THREE.BoxGeometry(0.32, 0.34, 0.32) : new THREE.SphereGeometry(0.24, 10, 10),
    bodyMat,
  );
  head.position.y = 1.85;
  head.castShadow = true;
  body.add(head);

  // Glowing Eyes
  for (const s of [-1, 1]) {
    const eye = new THREE.Mesh(new THREE.SphereGeometry(0.042, 6, 6), accentMat);
    eye.position.set(s * 0.085, 1.88, 0.21);
    body.add(eye);
  }

  // Archetype-specific features (Horns, Ears, Tusks, Crown, Wings, Weapons)
  if (def.archetype === 'goblin') {
    for (const s of [-1, 1]) {
      const ear = new THREE.Mesh(new THREE.ConeGeometry(0.06, 0.28, 4), bodyMat);
      ear.rotation.z = s * -1.1;
      ear.position.set(s * 0.28, 1.9, 0);
      body.add(ear);
    }
  } else if (def.archetype === 'orc' || def.archetype === 'frost_warlord') {
    for (const s of [-1, 1]) {
      const tusk = new THREE.Mesh(new THREE.ConeGeometry(0.035, 0.18, 4), new THREE.MeshStandardMaterial({ color: 0xfef3c7 }));
      tusk.position.set(s * 0.1, 1.76, 0.24);
      body.add(tusk);
    }
  } else if (
    def.archetype === 'fire_demon' ||
    def.archetype === 'infernal_titan' ||
    def.archetype === 'abyssal_behemoth' ||
    def.archetype === 'shadow_king'
  ) {
    for (const s of [-1, 1]) {
      const horn = new THREE.Mesh(new THREE.ConeGeometry(0.08, 0.5, 5), accentMat);
      horn.position.set(s * 0.16, 2.15, 0);
      horn.rotation.z = s * -0.35;
      body.add(horn);
    }
  }

  // Vampire Lord / Fire Demon Wings
  if (def.archetype === 'vampire_lord' || def.archetype === 'fire_demon') {
    for (const s of [-1, 1]) {
      const wing = new THREE.Mesh(new THREE.BoxGeometry(0.85, 1.15, 0.06), accentMat);
      wing.position.set(s * 0.65, 1.45, -0.22);
      wing.rotation.y = s * -0.4;
      wing.rotation.z = s * 0.25;
      body.add(wing);
    }
  }

  // Arms + Weapon
  for (const side of [-1, 1]) {
    const arm = new THREE.Group();
    arm.position.set(side * (chestW + 0.12), 1.52, 0);

    const pauldron = new THREE.Mesh(new THREE.SphereGeometry(isBulky ? 0.22 : 0.14, 8, 8), darkMat);
    arm.add(pauldron);

    const limb = new THREE.Mesh(new THREE.CylinderGeometry(0.1, 0.08, 0.68, 7), bodyMat);
    limb.position.y = -0.34;
    limb.castShadow = true;
    arm.add(limb);

    // Weapon in right hand
    if (side === 1) {
      const blade = new THREE.Mesh(
        new THREE.BoxGeometry(0.08, isBulky ? 1.25 : 0.95, 0.16),
        def.tier === 'boss' || def.tier === 'elite' ? accentMat : darkMat,
      );
      blade.position.set(0, -0.68, 0.42);
      blade.rotation.x = Math.PI * 0.42;
      arm.add(blade);
    }

    body.add(arm);
    limbs.push(arm);
  }

  // Legs
  for (const side of [-1, 1]) {
    const leg = new THREE.Mesh(new THREE.CylinderGeometry(0.13, 0.1, 0.86, 7), darkMat);
    leg.position.set(side * (chestW * 0.48), 0.43, 0);
    leg.castShadow = true;
    body.add(leg);
    limbs.push(leg);
  }
}
