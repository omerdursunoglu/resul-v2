import * as THREE from 'three';
import { AudioEngine } from '../audio/AudioEngine';
import { SPELL_MAP } from '../data/spells';
import { SceneManager } from '../engine/SceneManager';
import { BossTelegraphAttack, EnemyEntity, EnemyProjectileSpawn } from '../entities/EnemyEntity';
import { ResulCharacter } from '../entities/ResulCharacter';
import { ActiveSynergies, PlayerStats, SpellId } from '../types/game';

interface PlayerProjectile {
  mesh: THREE.Group;
  velocity: THREE.Vector3;
  damage: number;
  isCrit: boolean;
  life: number;
  color: number;
  pierce: number;
  hitIds: Set<string>;
  homing: boolean;
  trailTimer: number;
}

interface EnemyProjectile {
  mesh: THREE.Group;
  velocity: THREE.Vector3;
  damage: number;
  life: number;
  color: number;
  trailTimer: number;
}

interface MeteorObject {
  mesh: THREE.Group;
  warningMesh: THREE.Mesh;
  target: THREE.Vector3;
  damage: number;
  radius: number;
  speed: number;
  isCrit: boolean;
  trailTimer: number;
}

interface BlackHoleObject {
  group: THREE.Group;
  position: THREE.Vector3;
  life: number;
  tickTimer: number;
  damagePerTick: number;
}

interface GroundZoneEffect {
  group: THREE.Group;
  position: THREE.Vector3;
  radius: number;
  life: number;
  maxLife: number;
  kind: 'apocalypse' | 'time_rift' | 'frost_ground' | 'scorch_decal';
  tickTimer: number;
  damagePerTick: number;
}

interface ActiveTelegraph {
  group: THREE.Group;
  fillMesh: THREE.Mesh;
  center: THREE.Vector3;
  radius: number;
  elapsed: number;
  delay: number;
  damage: number;
  color: number;
  kind: BossTelegraphAttack['kind'];
}

interface BurstParticle {
  mesh: THREE.Mesh;
  velocity: THREE.Vector3;
  life: number;
  maxLife: number;
  expandRate?: number;
}

export interface CombatCallbacks {
  onDamageEnemy: (enemy: EnemyEntity, dmg: number, isCrit: boolean, element: string) => void;
  onHealPlayer: (hp: number, mana: number) => void;
  onDamagePlayer: (dmg: number) => void;
}

export class SpellSystem {
  private scene: THREE.Scene;
  private sceneMgr: SceneManager;
  private audio: AudioEngine;

  private projectiles: PlayerProjectile[] = [];
  private enemyProjectiles: EnemyProjectile[] = [];
  private meteors: MeteorObject[] = [];
  private blackHoles: BlackHoleObject[] = [];
  private zones: GroundZoneEffect[] = [];
  private telegraphs: ActiveTelegraph[] = [];
  private particles: BurstParticle[] = [];
  private lightningLines: { line: THREE.Line; life: number }[] = [];

  private cooldowns: Record<SpellId, number> = {
    arcane_bolt: 0,
    shadow_strike: 0,
    lightning_chain: 0,
    frost_nova: 0,
    flame_burst: 0,
    meteor_rain: 0,
    black_hole: 0,
    dragons_wrath: 0,
    apocalypse: 0,
    time_rift: 0,
    divine_annihilation: 0,
  };

  private divineChannelTimer = 0;
  private divineSigilGroup: THREE.Group | null = null;
  private divineDamagePending = 0;

  constructor(sceneMgr: SceneManager, audio: AudioEngine) {
    this.sceneMgr = sceneMgr;
    this.scene = sceneMgr.scene;
    this.audio = audio;
  }

  public getCooldown(id: SpellId): number {
    return this.cooldowns[id] ?? 0;
  }

  public resetCooldowns(): void {
    (Object.keys(this.cooldowns) as SpellId[]).forEach((k) => {
      this.cooldowns[k] = 0;
    });
  }

  public castSpell(
    spellId: SpellId,
    resul: ResulCharacter,
    aimPoint: THREE.Vector3,
    stats: PlayerStats,
    synergies: ActiveSynergies,
    enemies: EnemyEntity[],
    currentMana: number,
    playerLevel: number,
    spendMana: (amount: number) => boolean,
    cb: CombatCallbacks,
  ): boolean {
    const def = SPELL_MAP[spellId];
    if (!def || resul.isDead) return false;
    if (playerLevel < def.unlockLevel) return false;
    if (this.cooldowns[spellId] > 0) return false;
    if (currentMana < def.manaCost) return false;
    if (!spendMana(def.manaCost)) return false;

    const cdr = Math.min(0.6, stats.cooldownReduction / 100);
    const atkSpd = 1 + stats.attackSpeed / 100;
    const cd =
      spellId === 'arcane_bolt'
        ? Math.max(0.16, (def.cooldown / atkSpd) * (1 - cdr))
        : Math.max(0.4, def.cooldown * (1 - cdr));
    this.cooldowns[spellId] = cd;

    const toAim = new THREE.Vector3(aimPoint.x - resul.position.x, 0, aimPoint.z - resul.position.z);
    if (toAim.lengthSq() > 0.05) {
      toAim.normalize();
      resul.yaw = Math.atan2(toAim.x, toAim.z);
    } else {
      toAim.copy(resul.getForwardDirection());
    }

    resul.triggerAttackAnim(def.isHeavy ? 'heavy_cast' : spellId === 'arcane_bolt' ? 'attack' : 'cast');
    this.audio.playSpell(def.element);

    const calcDmg = (mult: number, isAoe = false, isElem = false): { dmg: number; isCrit: boolean } => {
      let base = stats.spellDamage * mult;
      if (isElem) base *= 1 + stats.elementalDamage / 100;
      if (isAoe) base *= 1 + stats.aoeDamage / 100;
      const isCrit = Math.random() * 100 < stats.critChance;
      if (isCrit) base *= stats.critDamage / 100;
      return { dmg: Math.round(base), isCrit };
    };

    const staffTip = resul.getStaffTipWorldPos();

    switch (spellId) {
      case 'arcane_bolt': {
        const count = 1 + synergies.arcaneBoltSplit;
        this.spawnHitBurst(staffTip, 0xc084fc, 4);
        for (let i = 0; i < count; i++) {
          const spread = (i - (count - 1) / 2) * 0.16;
          const dir = toAim.clone().applyAxisAngle(new THREE.Vector3(0, 1, 0), spread);
          const { dmg, isCrit } = calcDmg(def.damageMultiplier, false, false);
          this.spawnBolt(staffTip, dir, 36, dmg, isCrit, 0xa855f7, 1, true);
        }
        break;
      }

      case 'shadow_strike': {
        const { dmg, isCrit } = calcDmg(def.damageMultiplier, true, false);
        this.spawnWaveSlash(resul.position, toAim, 0xa855f7);
        this.sceneMgr.triggerShake(0.22, 0.15);
        let hitAny = false;
        for (const e of enemies) {
          if (e.isDead) continue;
          const toE = e.position.clone().sub(resul.position);
          const dist = toE.length();
          if (dist < 11.5) {
            toE.y = 0;
            toE.normalize();
            if (toE.dot(toAim) > 0.32 || dist < 3.4) {
              const bossMult = e.def.tier === 'boss' || e.def.isDragon ? 1 + stats.bossDamage / 100 : 1;
              cb.onDamageEnemy(e, Math.round(dmg * bossMult), isCrit, 'shadow');
              this.spawnHitBurst(e.position.clone().add(new THREE.Vector3(0, 1.5, 0)), 0xc026d3, 12);
              hitAny = true;
            }
          }
        }
        if (hitAny) cb.onHealPlayer(Math.round(stats.maxHp * 0.04), 0);
        break;
      }

      case 'lightning_chain': {
        const maxBounces = 3 + synergies.lightningBounces;
        const { dmg, isCrit } = calcDmg(def.damageMultiplier, false, true);
        this.castLightningChain(staffTip, resul.position, toAim, enemies, maxBounces, dmg, isCrit, stats, cb);
        break;
      }

      case 'frost_nova': {
        const { dmg, isCrit } = calcDmg(def.damageMultiplier, true, true);
        this.spawnShockwaveRing(resul.position, 11.5, 0x38bdf8);
        this.spawnShockwaveRing(resul.position, 7.5, 0xe0f2fe);
        this.sceneMgr.triggerShake(0.32, 0.22);

        for (let i = 0; i < 14; i++) {
          const a = (i / 14) * Math.PI * 2;
          const dist = 4.2 + (i % 2) * 2.2;
          const p = resul.position.clone().add(new THREE.Vector3(Math.cos(a) * dist, 0.2, Math.sin(a) * dist));
          this.spawnIceSpike(p);
        }

        for (const e of enemies) {
          if (e.isDead) continue;
          if (e.position.distanceTo(resul.position) <= 11.5) {
            const bossMult = e.def.tier === 'boss' || e.def.isDragon ? 1 + stats.bossDamage / 100 : 1;
            const shatterBonus = synergies.frostShatter && e.slowTimer > 0 ? 1.45 : 1.0;
            cb.onDamageEnemy(e, Math.round(dmg * bossMult * shatterBonus), isCrit, 'frost');
            e.applySlow(3.5, true);
          }
        }

        if (synergies.chillingFrostGround) {
          this.spawnGroundZone(resul.position, 10, 4.0, 'frost_ground', Math.round(dmg * 0.25));
        }
        break;
      }

      case 'flame_burst': {
        const targetPos = this.findClosestTargetPos(resul.position, aimPoint, enemies, 22);
        const { dmg, isCrit } = calcDmg(def.damageMultiplier, true, true);
        this.spawnFlamePillar(targetPos);
        this.spawnShockwaveRing(targetPos, 8.8, 0xf97316);
        this.spawnGroundZone(targetPos, 6.2, 2.5, 'scorch_decal', 0);
        this.sceneMgr.triggerShake(0.4, 0.25);

        for (const e of enemies) {
          if (e.isDead) continue;
          if (e.position.distanceTo(targetPos) <= 8.8) {
            const bossMult = e.def.tier === 'boss' || e.def.isDragon ? 1 + stats.bossDamage / 100 : 1;
            cb.onDamageEnemy(e, Math.round(dmg * bossMult), isCrit, 'fire');
            if (synergies.fireBurn) e.applyBurn(Math.round(dmg * 0.35), 4.0);
          }
        }
        break;
      }

      case 'meteor_rain': {
        const center = this.findClosestTargetPos(resul.position, aimPoint, enemies, 28);
        const { dmg, isCrit } = calcDmg(def.damageMultiplier, true, true);
        const count = 6;
        const scale = synergies.meteorScale;
        for (let i = 0; i < count; i++) {
          const offset = new THREE.Vector3((Math.random() - 0.5) * 14, 0, (Math.random() - 0.5) * 14);
          const target = center.clone().add(offset);
          this.spawnMeteor(target, Math.round(dmg * 0.72), 6.5 * scale, scale, isCrit, i * 0.16);
        }
        this.sceneMgr.triggerShake(0.4, 0.3);
        break;
      }

      case 'black_hole': {
        const center = this.findClosestTargetPos(resul.position, aimPoint, enemies, 25);
        const { dmg } = calcDmg(def.damageMultiplier, true, false);
        this.spawnBlackHole(center, Math.round(dmg));
        break;
      }

      case 'dragons_wrath': {
        const { dmg, isCrit } = calcDmg(def.damageMultiplier, true, true);
        this.sceneMgr.triggerShake(0.5, 0.32);
        for (let i = -2; i <= 2; i++) {
          const dir = toAim.clone().applyAxisAngle(new THREE.Vector3(0, 1, 0), i * 0.14);
          this.spawnBolt(staffTip, dir, 28, Math.round(dmg * 0.68), isCrit, 0xf97316, 4, false);
        }
        this.spawnDragonBreathVFX(resul.position, toAim);
        break;
      }

      case 'apocalypse': {
        const center = this.findClosestTargetPos(resul.position, aimPoint, enemies, 28);
        const { dmg } = calcDmg(def.damageMultiplier, true, true);
        this.spawnGroundZone(center, 13.5, 4.5, 'apocalypse', Math.round(dmg * 0.55));
        this.sceneMgr.triggerShake(0.6, 0.4);
        break;
      }

      case 'time_rift': {
        const { dmg, isCrit } = calcDmg(def.damageMultiplier, true, false);
        this.spawnGroundZone(resul.position.clone(), 14.5, 5.5, 'time_rift', Math.round(dmg * 0.2));
        for (const e of enemies) {
          if (!e.isDead && e.position.distanceTo(resul.position) <= 14.5) {
            e.applyChronoSlow(5.5);
            cb.onDamageEnemy(e, dmg, isCrit, 'chrono');
          }
        }
        break;
      }

      case 'divine_annihilation': {
        const { dmg } = calcDmg(def.damageMultiplier, true, true);
        this.divineChannelTimer = 1.45;
        this.divineDamagePending = dmg;
        this.startDivineChannel(resul);
        this.sceneMgr.triggerShake(0.4, 1.35);
        break;
      }
    }

    return true;
  }

  public spawnEnemyProjectile(spec: EnemyProjectileSpawn): void {
    const group = new THREE.Group();
    const core = new THREE.Mesh(
      new THREE.SphereGeometry(0.36, 10, 10),
      new THREE.MeshBasicMaterial({ color: 0xfff7ed }),
    );
    const shell = new THREE.Mesh(
      new THREE.SphereGeometry(0.58, 10, 10),
      new THREE.MeshBasicMaterial({
        color: spec.color,
        transparent: true,
        opacity: 0.72,
        blending: THREE.AdditiveBlending,
      }),
    );
    group.add(core, shell);
    group.position.copy(spec.origin);
    this.scene.add(group);

    const vel = spec.target.clone().sub(spec.origin).normalize().multiplyScalar(spec.speed);
    this.enemyProjectiles.push({ mesh: group, velocity: vel, damage: spec.damage, life: 3.4, color: spec.color, trailTimer: 0 });
  }

  public spawnBossTelegraph(spec: BossTelegraphAttack): void {
    const group = new THREE.Group();
    group.position.set(spec.center.x, spec.center.y + 0.18, spec.center.z);

    const outer = new THREE.Mesh(
      new THREE.RingGeometry(spec.radius * 0.88, spec.radius, 40),
      new THREE.MeshBasicMaterial({
        color: spec.color,
        transparent: true,
        opacity: 0.9,
        side: THREE.DoubleSide,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      }),
    );
    outer.rotation.x = -Math.PI / 2;

    const fillMesh = new THREE.Mesh(
      new THREE.CircleGeometry(spec.radius, 36),
      new THREE.MeshBasicMaterial({
        color: spec.color,
        transparent: true,
        opacity: 0.28,
        side: THREE.DoubleSide,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      }),
    );
    fillMesh.rotation.x = -Math.PI / 2;
    fillMesh.scale.setScalar(0.05);

    group.add(outer, fillMesh);
    this.scene.add(group);

    this.telegraphs.push({
      group,
      fillMesh,
      center: spec.center.clone(),
      radius: spec.radius,
      elapsed: 0,
      delay: spec.delay,
      damage: spec.damage,
      color: spec.color,
      kind: spec.kind,
    });
  }

  public triggerBossAoE(boss: EnemyEntity, cb: CombatCallbacks, playerPos: THREE.Vector3): void {
    const color = boss.def.accentColor;
    this.spawnShockwaveRing(boss.position, 11.5, color);
    this.sceneMgr.triggerShake(0.55, 0.35);
    if (playerPos.distanceTo(boss.position) <= 11.0) {
      cb.onDamagePlayer(Math.round(boss.damage * 1.25));
    }
  }

  public triggerSecondaryCritExplosion(pos: THREE.Vector3, baseDmg: number, enemies: EnemyEntity[], cb: CombatCallbacks): void {
    this.spawnShockwaveRing(pos, 4.8, 0xc084fc);
    for (const e of enemies) {
      if (!e.isDead && e.position.distanceTo(pos) <= 4.8) {
        cb.onDamageEnemy(e, Math.round(baseDmg * 0.45), false, 'arcane');
      }
    }
  }

  private findClosestTargetPos(
    playerPos: THREE.Vector3,
    fallback: THREE.Vector3,
    enemies: EnemyEntity[],
    maxRange: number,
  ): THREE.Vector3 {
    let best: EnemyEntity | null = null;
    let bestDist = maxRange;
    for (const e of enemies) {
      if (e.isDead) continue;
      const d = e.position.distanceTo(playerPos);
      if (d < bestDist) {
        bestDist = d;
        best = e;
      }
    }
    if (best) return best.position.clone();
    const dir = fallback.clone().sub(playerPos);
    dir.y = 0;
    if (dir.length() > maxRange) dir.setLength(maxRange * 0.65);
    return playerPos.clone().add(dir);
  }

  private spawnBolt(
    origin: THREE.Vector3,
    dir: THREE.Vector3,
    speed: number,
    damage: number,
    isCrit: boolean,
    color: number,
    pierce: number,
    homing: boolean,
  ): void {
    const group = new THREE.Group();
    const core = new THREE.Mesh(
      new THREE.OctahedronGeometry(0.24, 1),
      new THREE.MeshBasicMaterial({ color: 0xf8fafc }),
    );
    const aura = new THREE.Mesh(
      new THREE.SphereGeometry(0.42, 10, 10),
      new THREE.MeshBasicMaterial({
        color,
        transparent: true,
        opacity: 0.72,
        blending: THREE.AdditiveBlending,
      }),
    );
    const ring = new THREE.Mesh(
      new THREE.TorusGeometry(0.48, 0.045, 6, 18),
      new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.85 }),
    );
    group.add(core, aura, ring);
    group.position.copy(origin);
    this.scene.add(group);

    this.projectiles.push({
      mesh: group,
      velocity: dir.clone().normalize().multiplyScalar(speed),
      damage,
      isCrit,
      life: 1.85,
      color,
      pierce,
      hitIds: new Set(),
      homing,
      trailTimer: 0,
    });
  }

  private castLightningChain(
    staffTip: THREE.Vector3,
    playerPos: THREE.Vector3,
    aimDir: THREE.Vector3,
    enemies: EnemyEntity[],
    maxTargets: number,
    dmg: number,
    isCrit: boolean,
    stats: PlayerStats,
    cb: CombatCallbacks,
  ): void {
    const hitSet = new Set<string>();
    let currentOrigin = staffTip.clone();
    const searchPos = playerPos.clone().addScaledVector(aimDir, 8);

    let currentTarget: EnemyEntity | null = null;
    let bestDist = 26;
    for (const e of enemies) {
      if (e.isDead) continue;
      const d = e.position.distanceTo(searchPos);
      if (d < bestDist && e.position.distanceTo(playerPos) < 28) {
        bestDist = d;
        currentTarget = e;
      }
    }

    for (let jump = 0; jump < maxTargets && currentTarget; jump++) {
      hitSet.add(currentTarget.id);
      const targetCenter = currentTarget.position.clone().add(new THREE.Vector3(0, 1.5, 0));
      this.spawnLightningBoltMesh(currentOrigin, targetCenter, 0x38bdf8);
      this.spawnLightningBoltMesh(currentOrigin, targetCenter, 0xe0f2fe);
      this.spawnHitBurst(targetCenter, 0x38bdf8, 9);

      const bossMult =
        currentTarget.def.tier === 'boss' || currentTarget.def.isDragon ? 1 + stats.bossDamage / 100 : 1;
      cb.onDamageEnemy(currentTarget, Math.round(dmg * Math.pow(0.9, jump) * bossMult), isCrit, 'lightning');

      currentOrigin = targetCenter;
      let nextTarget: EnemyEntity | null = null;
      let nextDist = 14;
      for (const e of enemies) {
        if (e.isDead || hitSet.has(e.id)) continue;
        const d = e.position.distanceTo(currentTarget.position);
        if (d < nextDist) {
          nextDist = d;
          nextTarget = e;
        }
      }
      currentTarget = nextTarget;
    }
  }

  private spawnLightningBoltMesh(from: THREE.Vector3, to: THREE.Vector3, color: number): void {
    const pts: THREE.Vector3[] = [];
    const segs = 10;
    for (let i = 0; i <= segs; i++) {
      const t = i / segs;
      const p = new THREE.Vector3().lerpVectors(from, to, t);
      if (i > 0 && i < segs) {
        p.x += (Math.random() - 0.5) * 1.3;
        p.y += (Math.random() - 0.5) * 1.1;
        p.z += (Math.random() - 0.5) * 1.3;
      }
      pts.push(p);
    }
    const geo = new THREE.BufferGeometry().setFromPoints(pts);
    const mat = new THREE.LineBasicMaterial({ color, transparent: true, opacity: 1 });
    const line = new THREE.Line(geo, mat);
    this.scene.add(line);
    this.lightningLines.push({ line, life: 0.25 });
  }

  private spawnWaveSlash(origin: THREE.Vector3, dir: THREE.Vector3, color: number): void {
    const arcGeo = new THREE.RingGeometry(1.5, 4.4, 24, 1, -Math.PI * 0.45, Math.PI * 0.9);
    arcGeo.rotateX(-Math.PI / 2);
    const arcMat = new THREE.MeshBasicMaterial({
      color,
      transparent: true,
      opacity: 0.92,
      side: THREE.DoubleSide,
      blending: THREE.AdditiveBlending,
    });
    const mesh = new THREE.Mesh(arcGeo, arcMat);
    mesh.position.copy(origin).add(new THREE.Vector3(0, 1.3, 0));
    mesh.rotation.y = Math.atan2(dir.x, dir.z) - Math.PI / 2;
    this.scene.add(mesh);
    this.particles.push({
      mesh,
      velocity: dir.clone().multiplyScalar(19),
      life: 0.36,
      maxLife: 0.36,
      expandRate: 2.6,
    });
  }

  private spawnShockwaveRing(pos: THREE.Vector3, maxRadius: number, color: number): void {
    const geo = new THREE.RingGeometry(0.65, 1.25, 36);
    geo.rotateX(-Math.PI / 2);
    const mat = new THREE.MeshBasicMaterial({
      color,
      transparent: true,
      opacity: 0.9,
      side: THREE.DoubleSide,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    const mesh = new THREE.Mesh(geo, mat);
    mesh.position.set(pos.x, pos.y + 0.32, pos.z);
    this.scene.add(mesh);
    this.particles.push({
      mesh,
      velocity: new THREE.Vector3(),
      life: 0.44,
      maxLife: 0.44,
      expandRate: maxRadius * 2.0,
    });
  }

  private spawnIceSpike(pos: THREE.Vector3): void {
    const mesh = new THREE.Mesh(
      new THREE.ConeGeometry(0.45, 2.5, 6),
      new THREE.MeshBasicMaterial({ color: 0x7dd3fc, transparent: true, opacity: 0.85 }),
    );
    mesh.position.copy(pos);
    mesh.rotation.set((Math.random() - 0.5) * 0.35, Math.random() * Math.PI, (Math.random() - 0.5) * 0.35);
    this.scene.add(mesh);
    this.particles.push({
      mesh,
      velocity: new THREE.Vector3(0, 1.8, 0),
      life: 0.7,
      maxLife: 0.7,
    });
  }

  private spawnFlamePillar(pos: THREE.Vector3): void {
    const mesh = new THREE.Mesh(
      new THREE.CylinderGeometry(1.3, 2.6, 8.5, 14, 1, true),
      new THREE.MeshBasicMaterial({
        color: 0xf97316,
        transparent: true,
        opacity: 0.85,
        side: THREE.DoubleSide,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      }),
    );
    mesh.position.set(pos.x, pos.y + 4.2, pos.z);
    this.scene.add(mesh);
    this.particles.push({
      mesh,
      velocity: new THREE.Vector3(0, 3.2, 0),
      life: 0.55,
      maxLife: 0.55,
      expandRate: 3.4,
    });
    this.spawnHitBurst(pos.clone().add(new THREE.Vector3(0, 1.5, 0)), 0xfb923c, 16);
  }

  private spawnDragonBreathVFX(origin: THREE.Vector3, dir: THREE.Vector3): void {
    for (let i = 0; i < 20; i++) {
      const spreadDir = dir
        .clone()
        .applyAxisAngle(new THREE.Vector3(0, 1, 0), (Math.random() - 0.5) * 0.65);
      const mesh = new THREE.Mesh(
        new THREE.SphereGeometry(0.42 + Math.random() * 0.35, 6, 6),
        new THREE.MeshBasicMaterial({
          color: i % 2 === 0 ? 0xf97316 : 0xfacc15,
          transparent: true,
          opacity: 0.85,
          blending: THREE.AdditiveBlending,
        }),
      );
      mesh.position.copy(origin).add(new THREE.Vector3(0, 1.6, 0));
      this.scene.add(mesh);
      this.particles.push({
        mesh,
        velocity: spreadDir.multiplyScalar(18 + Math.random() * 12),
        life: 0.55,
        maxLife: 0.55,
        expandRate: 1.5,
      });
    }
  }

  private spawnMeteor(
    target: THREE.Vector3,
    damage: number,
    radius: number,
    scale: number,
    isCrit: boolean,
    delayOffset: number,
  ): void {
    const group = new THREE.Group();
    const rock = new THREE.Mesh(
      new THREE.DodecahedronGeometry(1.15 * scale, 1),
      new THREE.MeshStandardMaterial({
        color: 0x450a0a,
        emissive: 0xf97316,
        emissiveIntensity: 2.2,
        roughness: 0.6,
      }),
    );
    const halo = new THREE.Mesh(
      new THREE.SphereGeometry(1.55 * scale, 10, 10),
      new THREE.MeshBasicMaterial({
        color: 0xfb923c,
        transparent: true,
        opacity: 0.45,
        blending: THREE.AdditiveBlending,
      }),
    );
    group.add(rock, halo);
    const startHeight = 28 + delayOffset * 40;
    group.position.set(target.x + 8, target.y + startHeight, target.z - 6);
    this.scene.add(group);

    // Ground target warning sigil
    const warningMesh = new THREE.Mesh(
      new THREE.RingGeometry(radius * 0.85, radius, 28),
      new THREE.MeshBasicMaterial({
        color: 0xf97316,
        transparent: true,
        opacity: 0.55,
        side: THREE.DoubleSide,
        depthWrite: false,
      }),
    );
    warningMesh.rotation.x = -Math.PI / 2;
    warningMesh.position.set(target.x, target.y + 0.18, target.z);
    this.scene.add(warningMesh);

    this.meteors.push({ mesh: group, warningMesh, target, damage, radius, speed: 36, isCrit, trailTimer: 0 });
  }

  private spawnBlackHole(center: THREE.Vector3, damagePerTick: number): void {
    const group = new THREE.Group();
    group.position.set(center.x, center.y + 2.2, center.z);

    const core = new THREE.Mesh(
      new THREE.SphereGeometry(1.35, 18, 18),
      new THREE.MeshBasicMaterial({ color: 0x05020d }),
    );
    const rim = new THREE.Mesh(
      new THREE.TorusGeometry(2.6, 0.28, 10, 36),
      new THREE.MeshBasicMaterial({
        color: 0xa855f7,
        transparent: true,
        opacity: 0.88,
        blending: THREE.AdditiveBlending,
      }),
    );
    rim.rotation.x = Math.PI * 0.4;
    const outerDisk = new THREE.Mesh(
      new THREE.RingGeometry(2.2, 4.4, 36),
      new THREE.MeshBasicMaterial({
        color: 0x7e22ce,
        transparent: true,
        opacity: 0.45,
        side: THREE.DoubleSide,
        blending: THREE.AdditiveBlending,
      }),
    );
    outerDisk.rotation.x = Math.PI * 0.45;
    group.add(core, rim, outerDisk);
    this.scene.add(group);

    this.blackHoles.push({
      group,
      position: center.clone(),
      life: 4.5,
      tickTimer: 0,
      damagePerTick,
    });
  }

  private spawnGroundZone(
    center: THREE.Vector3,
    radius: number,
    duration: number,
    kind: GroundZoneEffect['kind'],
    damagePerTick: number,
  ): void {
    const group = new THREE.Group();
    group.position.set(center.x, center.y + 0.22, center.z);

    const color =
      kind === 'apocalypse'
        ? 0xef4444
        : kind === 'time_rift'
          ? 0x2dd4bf
          : kind === 'scorch_decal'
            ? 0xf97316
            : 0x67e8f9;

    const ring = new THREE.Mesh(
      new THREE.RingGeometry(radius * 0.88, radius, 40),
      new THREE.MeshBasicMaterial({
        color,
        transparent: true,
        opacity: kind === 'scorch_decal' ? 0.45 : 0.82,
        side: THREE.DoubleSide,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      }),
    );
    ring.rotation.x = -Math.PI / 2;
    group.add(ring);

    const fill = new THREE.Mesh(
      new THREE.CircleGeometry(radius, 36),
      new THREE.MeshBasicMaterial({
        color: kind === 'scorch_decal' ? 0x291109 : color,
        transparent: true,
        opacity: kind === 'scorch_decal' ? 0.55 : 0.2,
        side: THREE.DoubleSide,
        blending: kind === 'scorch_decal' ? THREE.NormalBlending : THREE.AdditiveBlending,
        depthWrite: false,
      }),
    );
    fill.rotation.x = -Math.PI / 2;
    group.add(fill);

    if (kind === 'time_rift') {
      const dome = new THREE.Mesh(
        new THREE.SphereGeometry(radius, 24, 16, 0, Math.PI * 2, 0, Math.PI / 2),
        new THREE.MeshBasicMaterial({
          color: 0x2dd4bf,
          transparent: true,
          opacity: 0.14,
          wireframe: true,
        }),
      );
      group.add(dome);
    }

    this.scene.add(group);
    this.zones.push({
      group,
      position: center.clone(),
      radius,
      life: duration,
      maxLife: duration,
      kind,
      tickTimer: 0,
      damagePerTick,
    });
  }

  private startDivineChannel(resul: ResulCharacter): void {
    const g = new THREE.Group();
    g.position.copy(resul.position);

    const circle1 = new THREE.Mesh(
      new THREE.RingGeometry(4.5, 5.2, 48),
      new THREE.MeshBasicMaterial({
        color: 0xfde047,
        side: THREE.DoubleSide,
        transparent: true,
        opacity: 0.9,
        blending: THREE.AdditiveBlending,
      }),
    );
    circle1.rotation.x = -Math.PI / 2;
    circle1.position.y = 0.4;

    const circle2 = new THREE.Mesh(
      new THREE.RingGeometry(9.0, 9.8, 48),
      new THREE.MeshBasicMaterial({
        color: 0xc084fc,
        side: THREE.DoubleSide,
        transparent: true,
        opacity: 0.85,
        blending: THREE.AdditiveBlending,
      }),
    );
    circle2.rotation.x = -Math.PI / 2;
    circle2.position.y = 0.35;

    g.add(circle1, circle2);
    this.scene.add(g);
    this.divineSigilGroup = g;
  }

  public spawnHitBurst(pos: THREE.Vector3, color: number, count: number): void {
    for (let i = 0; i < count; i++) {
      const mesh = new THREE.Mesh(
        new THREE.SphereGeometry(0.15, 6, 6),
        new THREE.MeshBasicMaterial({
          color,
          transparent: true,
          opacity: 0.9,
          blending: THREE.AdditiveBlending,
        }),
      );
      mesh.position.copy(pos);
      this.scene.add(mesh);
      const vel = new THREE.Vector3(
        (Math.random() - 0.5) * 11,
        Math.random() * 7 + 1,
        (Math.random() - 0.5) * 11,
      );
      this.particles.push({ mesh, velocity: vel, life: 0.4, maxLife: 0.4 });
    }
  }

  private spawnTrailMote(pos: THREE.Vector3, color: number, radius = 0.16): void {
    const mesh = new THREE.Mesh(
      new THREE.SphereGeometry(radius, 5, 5),
      new THREE.MeshBasicMaterial({
        color,
        transparent: true,
        opacity: 0.7,
        blending: THREE.AdditiveBlending,
      }),
    );
    mesh.position.copy(pos);
    this.scene.add(mesh);
    this.particles.push({
      mesh,
      velocity: new THREE.Vector3((Math.random() - 0.5) * 1.2, 0.8, (Math.random() - 0.5) * 1.2),
      life: 0.25,
      maxLife: 0.25,
    });
  }

  public update(
    dt: number,
    elapsed: number,
    resul: ResulCharacter,
    enemies: EnemyEntity[],
    stats: PlayerStats,
    synergies: ActiveSynergies,
    cb: CombatCallbacks,
  ): void {
    (Object.keys(this.cooldowns) as SpellId[]).forEach((k) => {
      if (this.cooldowns[k] > 0) this.cooldowns[k] = Math.max(0, this.cooldowns[k] - dt);
    });

    // Telegraphed Boss / Dragon Ground Attacks
    for (let i = this.telegraphs.length - 1; i >= 0; i--) {
      const t = this.telegraphs[i];
      t.elapsed += dt;
      const pct = Math.min(1, t.elapsed / t.delay);
      t.fillMesh.scale.setScalar(0.08 + 0.92 * pct);
      if (t.elapsed >= t.delay) {
        this.spawnShockwaveRing(t.center, t.radius, t.color);
        this.spawnHitBurst(t.center.clone().add(new THREE.Vector3(0, 1.2, 0)), t.color, 18);
        this.spawnGroundZone(t.center, t.radius * 0.75, 2.2, 'scorch_decal', 0);
        this.sceneMgr.triggerShake(0.65, 0.35);
        this.audio.playSpell(t.kind === 'wing_slam' ? 'shadow' : 'fire');

        if (!resul.isDead && resul.position.distanceTo(t.center) <= t.radius) {
          cb.onDamagePlayer(t.damage);
        }
        this.scene.remove(t.group);
        this.telegraphs.splice(i, 1);
      }
    }

    // Divine Annihilation channel
    if (this.divineChannelTimer > 0) {
      this.divineChannelTimer -= dt;
      resul.levitateHeight = THREE.MathUtils.lerp(resul.levitateHeight, 5.2, dt * 4);
      if (this.divineSigilGroup) {
        this.divineSigilGroup.position.set(resul.position.x, resul.position.y, resul.position.z);
        this.divineSigilGroup.rotation.y = elapsed * 2.5;
      }
      if (this.divineChannelTimer <= 0) {
        resul.levitateHeight = 0;
        if (this.divineSigilGroup) {
          this.scene.remove(this.divineSigilGroup);
          this.divineSigilGroup = null;
        }
        this.spawnShockwaveRing(resul.position, 26, 0xfde047);
        this.spawnShockwaveRing(resul.position, 20, 0xc084fc);
        this.spawnFlamePillar(resul.position);
        this.sceneMgr.triggerShake(1.2, 0.65);
        this.audio.playSpell('divine');
        for (const e of enemies) {
          if (!e.isDead && e.position.distanceTo(resul.position) <= 26) {
            const bossMult = e.def.tier === 'boss' || e.def.isDragon ? 1 + stats.bossDamage / 100 : 1;
            cb.onDamageEnemy(e, Math.round(this.divineDamagePending * bossMult), true, 'divine');
          }
        }
      }
    } else if (resul.levitateHeight > 0.01) {
      resul.levitateHeight = THREE.MathUtils.lerp(resul.levitateHeight, 0, dt * 8);
    }

    // Player Projectiles with ribbon trails
    for (let i = this.projectiles.length - 1; i >= 0; i--) {
      const p = this.projectiles[i];
      p.life -= dt;
      p.trailTimer += dt;
      p.mesh.rotation.z += dt * 10;
      p.mesh.rotation.x += dt * 6;

      if (p.trailTimer >= 0.028) {
        p.trailTimer = 0;
        this.spawnTrailMote(p.mesh.position, p.color, 0.14);
      }

      if (p.homing && enemies.length > 0) {
        let nearest: EnemyEntity | null = null;
        let nd = 12;
        for (const e of enemies) {
          if (e.isDead || p.hitIds.has(e.id)) continue;
          const d = e.position.distanceTo(p.mesh.position);
          if (d < nd) {
            nd = d;
            nearest = e;
          }
        }
        if (nearest) {
          const desired = nearest.position
            .clone()
            .add(new THREE.Vector3(0, 1.4, 0))
            .sub(p.mesh.position)
            .normalize()
            .multiplyScalar(p.velocity.length());
          p.velocity.lerp(desired, dt * 5);
        }
      }

      p.mesh.position.addScaledVector(p.velocity, dt);

      let remove = p.life <= 0;
      for (const e of enemies) {
        if (e.isDead || p.hitIds.has(e.id)) continue;
        const hitRadius = 1.65 * e.def.scale;
        const center = e.position.clone().add(new THREE.Vector3(0, 1.25 * e.def.scale, 0));
        if (p.mesh.position.distanceTo(center) <= hitRadius) {
          p.hitIds.add(e.id);
          const bossMult = e.def.tier === 'boss' || e.def.isDragon ? 1 + stats.bossDamage / 100 : 1;
          cb.onDamageEnemy(e, Math.round(p.damage * bossMult), p.isCrit, 'arcane');
          this.spawnHitBurst(p.mesh.position, p.color, 9);
          this.spawnShockwaveRing(p.mesh.position, 2.2, p.color);
          p.pierce--;
          if (p.pierce <= 0) {
            remove = true;
            break;
          }
        }
      }

      if (remove) {
        this.scene.remove(p.mesh);
        this.projectiles.splice(i, 1);
      }
    }

    // Enemy Projectiles
    for (let i = this.enemyProjectiles.length - 1; i >= 0; i--) {
      const ep = this.enemyProjectiles[i];
      ep.life -= dt;
      ep.trailTimer += dt;
      if (ep.trailTimer >= 0.04) {
        ep.trailTimer = 0;
        this.spawnTrailMote(ep.mesh.position, ep.color, 0.18);
      }
      ep.mesh.position.addScaledVector(ep.velocity, dt);
      const playerCenter = resul.position.clone().add(new THREE.Vector3(0, 1.3, 0));
      let remove = ep.life <= 0;
      if (!resul.isDead && ep.mesh.position.distanceTo(playerCenter) < 1.35) {
        cb.onDamagePlayer(ep.damage);
        this.spawnHitBurst(ep.mesh.position, ep.color, 8);
        remove = true;
      }
      if (remove) {
        this.scene.remove(ep.mesh);
        this.enemyProjectiles.splice(i, 1);
      }
    }

    // Meteors
    for (let i = this.meteors.length - 1; i >= 0; i--) {
      const m = this.meteors[i];
      const dir = m.target.clone().sub(m.mesh.position);
      const dist = dir.length();
      m.trailTimer += dt;
      if (m.trailTimer >= 0.03) {
        m.trailTimer = 0;
        this.spawnTrailMote(m.mesh.position, 0xf97316, 0.45);
      }
      if (dist <= 1.2) {
        this.spawnShockwaveRing(m.target, m.radius, 0xef4444);
        this.spawnGroundZone(m.target, m.radius * 0.7, 3.0, 'scorch_decal', 0);
        this.spawnHitBurst(m.target.clone().add(new THREE.Vector3(0, 1, 0)), 0xf97316, 16);
        this.sceneMgr.triggerShake(0.45, 0.25);
        this.audio.playSpell('fire');

        for (const e of enemies) {
          if (!e.isDead && e.position.distanceTo(m.target) <= m.radius) {
            const bossMult = e.def.tier === 'boss' || e.def.isDragon ? 1 + stats.bossDamage / 100 : 1;
            cb.onDamageEnemy(e, Math.round(m.damage * bossMult), m.isCrit, 'fire');
            if (synergies.fireBurn) e.applyBurn(Math.round(m.damage * 0.25), 4.0);
          }
        }
        this.scene.remove(m.mesh);
        this.scene.remove(m.warningMesh);
        this.meteors.splice(i, 1);
      } else {
        m.mesh.position.addScaledVector(dir.normalize(), m.speed * dt);
        m.mesh.rotation.x += dt * 4;
        m.mesh.rotation.z += dt * 3;
      }
    }

    // Black Holes
    for (let i = this.blackHoles.length - 1; i >= 0; i--) {
      const bh = this.blackHoles[i];
      bh.life -= dt;
      bh.tickTimer += dt;
      bh.group.rotation.y += dt * 5;

      const pullRadius = 15.5;
      for (const e of enemies) {
        if (e.isDead) continue;
        const d = e.position.distanceTo(bh.position);
        if (d < pullRadius && d > 1.2) {
          const pull = bh.position.clone().sub(e.position).normalize();
          const pullStrength = e.def.tier === 'boss' ? 2.8 : 9.0;
          e.position.addScaledVector(pull, pullStrength * dt);
        }
      }

      if (bh.tickTimer >= 0.45) {
        bh.tickTimer = 0;
        let drained = 0;
        for (const e of enemies) {
          if (!e.isDead && e.position.distanceTo(bh.position) <= 10) {
            cb.onDamageEnemy(e, bh.damagePerTick, false, 'shadow');
            drained++;
          }
        }
        if (drained > 0 && synergies.blackHoleDrain) {
          cb.onHealPlayer(drained * 8, drained * 4);
        }
      }

      if (bh.life <= 0) {
        this.spawnShockwaveRing(bh.position, 11.5, 0xa855f7);
        this.scene.remove(bh.group);
        this.blackHoles.splice(i, 1);
      }
    }

    // Ground Zone Effects
    for (let i = this.zones.length - 1; i >= 0; i--) {
      const z = this.zones[i];
      z.life -= dt;
      z.tickTimer += dt;
      if (z.kind !== 'scorch_decal') {
        z.group.rotation.y += dt * (z.kind === 'time_rift' ? 0.8 : 1.5);
      }

      if (z.tickTimer >= 0.6 && z.kind !== 'scorch_decal') {
        z.tickTimer = 0;
        for (const e of enemies) {
          if (e.isDead) continue;
          if (e.position.distanceTo(z.position) <= z.radius) {
            if (z.kind === 'apocalypse') {
              cb.onDamageEnemy(e, z.damagePerTick, Math.random() < 0.3, 'shadow');
              this.spawnHitBurst(e.position.clone().add(new THREE.Vector3(0, 1.5, 0)), 0xef4444, 4);
            } else if (z.kind === 'time_rift') {
              e.applyChronoSlow(1.2);
            } else if (z.kind === 'frost_ground') {
              e.applySlow(1.2, false);
              cb.onDamageEnemy(e, z.damagePerTick, false, 'frost');
            }
          }
        }
      }

      if (z.life <= 0) {
        this.scene.remove(z.group);
        this.zones.splice(i, 1);
      }
    }

    // Lightning Lines fade
    for (let i = this.lightningLines.length - 1; i >= 0; i--) {
      const l = this.lightningLines[i];
      l.life -= dt;
      (l.line.material as THREE.LineBasicMaterial).opacity = Math.max(0, l.life / 0.25);
      if (l.life <= 0) {
        this.scene.remove(l.line);
        this.lightningLines.splice(i, 1);
      }
    }

    // Particles
    for (let i = this.particles.length - 1; i >= 0; i--) {
      const pt = this.particles[i];
      pt.life -= dt;
      pt.mesh.position.addScaledVector(pt.velocity, dt);
      if (pt.expandRate) {
        const s = 1 + (1 - pt.life / pt.maxLife) * pt.expandRate;
        pt.mesh.scale.set(s, pt.mesh.scale.y, s);
      }
      const mat = pt.mesh.material as THREE.MeshBasicMaterial;
      mat.opacity = Math.max(0, pt.life / pt.maxLife);
      if (pt.life <= 0) {
        this.scene.remove(pt.mesh);
        this.particles.splice(i, 1);
      }
    }
  }
}
