import * as THREE from 'three';
import { AssetManager, ModelKey } from '../engine/AssetManager';
import { EnemyArchetype, EnemyDefinition } from '../types/game';

export type EnemyAnimRole =
  | 'idle'
  | 'walk'
  | 'attack'
  | 'heavy'
  | 'hit'
  | 'death'
  | 'fly'
  | 'dive_land'
  | 'ground_idle'
  | 'ground_walk'
  | 'breath'
  | 'wing_slam'
  | 'roar';

export interface EnemyVisual {
  root: THREE.Group;
  body: THREE.Group;
  mixer: THREE.AnimationMixer | null;
  actions: Map<string, THREE.AnimationAction>;
  activeAction: THREE.AnimationAction | null;
  activeClip: string;
  bodyMats: THREE.MeshStandardMaterial[];
  accentMats: THREE.MeshStandardMaterial[];
  heightOffset: number;
  playAnim: (role: EnemyAnimRole, fadeSec?: number, timeScale?: number, once?: boolean) => void;
}

const ARCHETYPE_MODEL: Record<EnemyArchetype, ModelKey> = {
  goblin: 'goblin_stalker',
  venom_fiend: 'goblin_stalker',
  shadow_assassin: 'goblin_stalker',
  skeleton: 'skeleton_warrior',
  dark_knight: 'skeleton_mage',
  dark_wolf: 'wolf',
  giant_spider: 'spider',
  brood_queen: 'spider',
  orc: 'golem_brute',
  stone_golem: 'golem_brute',
  frost_giant: 'golem_brute',
  frost_warlord: 'golem_brute',
  abyssal_behemoth: 'golem_brute',
  fire_demon: 'demon_titan',
  vampire_lord: 'demon_titan',
  shadow_king: 'demon_titan',
  infernal_titan: 'demon_titan',
  ancient_dragon: 'golden_dragon',
  fire_dragon: 'golden_dragon',
  frost_dragon: 'golden_dragon',
  shadow_dragon: 'golden_dragon',
  golden_dragon: 'golden_dragon',
  void_dragon: 'golden_dragon',
};

const ROLE_CANDIDATES: Record<EnemyAnimRole, string[]> = {
  idle: ['Idle', 'Idle_Combat', 'AnimalArmature|Idle', 'SpiderArmature|Spider_Idle', 'GroundIdle'],
  walk: ['Walk', 'Walking_A', 'Running_A', 'AnimalArmature|Gallop', 'AnimalArmature|Walk', 'SpiderArmature|Spider_Walk', 'GroundWalk'],
  attack: ['Attack', '1H_Melee_Attack_Chop', 'Spellcast_Shoot', 'AnimalArmature|Attack', 'SpiderArmature|Spider_Attack'],
  heavy: ['HeavySlam', 'WingSlam', 'BreathFire', 'Attack', '1H_Melee_Attack_Chop'],
  hit: ['Hit', 'Hit_A', 'AnimalArmature|Idle_HitReact_Left'],
  death: ['Death', 'Death_A', 'AnimalArmature|Death', 'SpiderArmature|Spider_Death'],
  fly: ['Fly', 'Idle'],
  dive_land: ['DiveLand', 'Fly'],
  ground_idle: ['GroundIdle', 'Idle'],
  ground_walk: ['GroundWalk', 'Walk'],
  breath: ['BreathFire', 'Attack'],
  wing_slam: ['WingSlam', 'HeavySlam', 'Attack'],
  roar: ['Roar', 'HeavySlam', 'Idle'],
};

export function buildCreatureModel(def: EnemyDefinition): EnemyVisual {
  const root = new THREE.Group();
  const body = new THREE.Group();
  root.add(body);

  const modelKey = ARCHETYPE_MODEL[def.archetype];
  const cloned = AssetManager.cloneSkinnedModel(modelKey);

  const bodyMats: THREE.MeshStandardMaterial[] = [];
  const accentMats: THREE.MeshStandardMaterial[] = [];
  const actions = new Map<string, THREE.AnimationAction>();
  let mixer: THREE.AnimationMixer | null = null;

  const primaryCol = new THREE.Color(def.primaryColor);
  const accentCol = new THREE.Color(def.accentColor);

  if (cloned) {
    body.add(cloned.root);

    // Adjust natural GLB scale to match world enemy sizes cleanly
    let baseScale = def.scale;
    if (modelKey === 'wolf') baseScale *= 0.85;
    else if (modelKey === 'spider') baseScale *= 0.58;
    else if (modelKey === 'skeleton_warrior' || modelKey === 'skeleton_mage') baseScale *= 0.96;
    else if (modelKey === 'golden_dragon') baseScale *= 0.88;
    body.scale.setScalar(baseScale);

    // Fix forward facing if Quaternius models face +Z vs -Z (Quaternius Wolf/Spider face +Z, Blender models face +Z in Three.js!)
    if (modelKey === 'spider') {
      cloned.root.rotation.y = Math.PI;
    }

    const showDemonWings = def.archetype === 'fire_demon' || def.archetype === 'vampire_lord' || def.archetype === 'shadow_king';
    const matCache = new Map<THREE.Material, THREE.MeshStandardMaterial>();

    cloned.root.traverse((obj) => {
      if (obj.name.startsWith('DemonWing') && !showDemonWings) {
        obj.visible = false;
      }

      if ((obj as THREE.Mesh).isMesh) {
        const mesh = obj as THREE.Mesh;
        mesh.castShadow = true;
        mesh.receiveShadow = true;

        const srcMat = mesh.material as THREE.MeshStandardMaterial;
        if (!srcMat || !srcMat.isMaterial) return;

        let m = matCache.get(srcMat);
        if (!m) {
          m = srcMat.clone();
          const mname = (m.name || '').toLowerCase();

          if (mname.includes('accent') || mname.includes('eyes')) {
            m.color.copy(accentCol);
            m.emissive.copy(accentCol);
            m.emissiveIntensity = def.tier === 'boss' || def.isDragon ? 2.1 : 1.5;
            accentMats.push(m);
          } else if (mname.includes('dragonwingmembrane')) {
            m.color.copy(primaryCol).lerp(accentCol, 0.35);
            m.emissive.copy(accentCol);
            m.emissiveIntensity = 0.25;
            bodyMats.push(m);
          } else if (mname.includes('dragonscales') || mname.includes('dragonbelly')) {
            if (def.archetype !== 'golden_dragon' && def.archetype !== 'ancient_dragon') {
              m.color.copy(primaryCol);
              m.metalness = 0.38;
              m.roughness = 0.42;
              if (mname.includes('belly')) m.color.lerp(accentCol, 0.25);
            }
            bodyMats.push(m);
          } else if (mname.includes('creaturebody')) {
            m.color.copy(primaryCol);
            bodyMats.push(m);
          } else if (mname.includes('creaturearmor')) {
            m.color.copy(primaryCol).multiplyScalar(0.65).lerp(new THREE.Color(0x2a2736), 0.45);
            bodyMats.push(m);
          } else {
            // Quaternius / KayKit textured meshes: subtle tint only so original texture reads crisply!
            if (def.archetype === 'dark_knight') {
              m.color.lerp(new THREE.Color(0x4c1d95), 0.45);
            } else if (def.archetype === 'brood_queen') {
              m.color.lerp(new THREE.Color(0x166534), 0.4);
            }
            bodyMats.push(m);
          }
          matCache.set(srcMat, m);
        }
        mesh.material = m;
      }
    });

    mixer = new THREE.AnimationMixer(cloned.root);
    for (const clip of cloned.animations) {
      const act = mixer.clipAction(clip);
      actions.set(clip.name, act);
    }
  } else {
    // Minimal non-blocking fallback
    const m = new THREE.MeshStandardMaterial({ color: def.primaryColor });
    bodyMats.push(m);
    const mesh = new THREE.Mesh(new THREE.OctahedronGeometry(0.9, 1), m);
    mesh.position.y = 1.1;
    body.add(mesh);
  }

  // Subtle elite/boss ground rune aura ring so threats are instantly readable on the battlefield
  if (def.tier === 'elite' || def.tier === 'miniboss' || def.tier === 'boss' || def.isDragon) {
    const ring = new THREE.Mesh(
      new THREE.RingGeometry(0.95 * def.scale, 1.15 * def.scale, 32),
      new THREE.MeshBasicMaterial({
        color: def.accentColor,
        transparent: true,
        opacity: def.tier === 'boss' ? 0.52 : 0.34,
        side: THREE.DoubleSide,
        depthWrite: false,
      }),
    );
    ring.rotation.x = -Math.PI / 2;
    ring.position.y = 0.08;
    root.add(ring);
  }

  const heightOffset = def.isDragon
    ? 3.6 * def.scale
    : def.tier === 'boss'
      ? 3.2 * def.scale
      : 1.9 * def.scale;

  const visual: EnemyVisual = {
    root,
    body,
    mixer,
    actions,
    activeAction: null,
    activeClip: '',
    bodyMats,
    accentMats,
    heightOffset,
    playAnim(role: EnemyAnimRole, fadeSec = 0.16, timeScale = 1.0, once = false) {
      if (!mixer) return;
      const candidates = ROLE_CANDIDATES[role];
      let chosenName = '';
      let chosenAct: THREE.AnimationAction | undefined;
      for (const c of candidates) {
        const a = actions.get(c);
        if (a) {
          chosenName = c;
          chosenAct = a;
          break;
        }
      }
      if (!chosenAct) return;
      chosenAct.timeScale = timeScale;
      if (visual.activeClip === chosenName && !once) return;

      chosenAct.reset();
      chosenAct.enabled = true;
      chosenAct.setEffectiveWeight(1);
      if (once) {
        chosenAct.setLoop(THREE.LoopOnce, 1);
        chosenAct.clampWhenFinished = role === 'death';
      } else {
        chosenAct.setLoop(THREE.LoopRepeat, Infinity);
      }
      chosenAct.play();
      if (visual.activeAction && visual.activeAction !== chosenAct) {
        visual.activeAction.crossFadeTo(chosenAct, fadeSec, true);
      }
      visual.activeAction = chosenAct;
      visual.activeClip = chosenName;
    },
  };

  visual.playAnim(def.isDragon ? 'fly' : 'idle', 0.01);
  return visual;
}
