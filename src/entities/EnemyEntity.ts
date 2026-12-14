import * as THREE from 'three';
import { ENEMY_DEFS } from '../data/enemies';
import { EnemyArchetype, EnemyDefinition } from '../types/game';
import { buildCreatureModel, EnemyVisual } from './CreatureBuilder';

export interface EnemyProjectileSpawn {
  origin: THREE.Vector3;
  target: THREE.Vector3;
  damage: number;
  color: number;
  speed: number;
}

export class EnemyEntity {
  public readonly id: string;
  public readonly def: EnemyDefinition;
  public readonly visual: EnemyVisual;
  public readonly position = new THREE.Vector3();

  public maxHp: number;
  public hp: number;
  public damage: number;
  public speed: number;
  public isDead = false;
  public deathTimer = 0;

  // Target mode: wave enemies march toward Sanctuary Core unless Resul draws aggro nearby
  public isWaveRaider: boolean;
  private homePosition = new THREE.Vector3();
  private attackTimer = 0;
  private hitFlashTimer = 0;

  // Status effects
  public burnTimer = 0;
  public burnDps = 0;
  public slowTimer = 0;
  public chronoSlowTimer = 0;
  public isFrozen = false;

  // Dragon & Boss Multi-Phase AI
  public bossPhase = 1;
  private dragonFlightState: 'flying' | 'landing' | 'ground' = 'flying';
  private dragonFlightTimer = 6.0;
  private flightAltitude = 0;
  private specialAttackTimer = 5.0;

  private static nextId = 1;

  constructor(
    archetype: EnemyArchetype,
    spawnPos: THREE.Vector3,
    waveScale: number,
    isWaveRaider: boolean,
    scene: THREE.Scene,
  ) {
    this.id = `enemy_${EnemyEntity.nextId++}`;
    this.def = ENEMY_DEFS[archetype];
    this.visual = buildCreatureModel(this.def);
    this.isWaveRaider = isWaveRaider;
    this.position.copy(spawnPos);
    this.homePosition.copy(spawnPos);

    this.maxHp = Math.round(this.def.baseHp * waveScale);
    this.hp = this.maxHp;
    this.damage = Math.round(this.def.baseDamage * (1 + (waveScale - 1) * 0.45));
    this.speed = this.def.speed;

    if (this.def.isDragon) {
      this.flightAltitude = 6.5;
      this.dragonFlightState = 'flying';
    }

    this.visual.root.position.copy(this.position);
    scene.add(this.visual.root);
  }

  public takeDamage(amount: number): boolean {
    if (this.isDead) return false;
    this.hp = Math.max(0, this.hp - amount);
    this.hitFlashTimer = 0.14;

    // Boss phase transitions
    if (this.def.tier === 'boss') {
      const ratio = this.hp / this.maxHp;
      if (ratio <= 0.25 && this.bossPhase < 4) this.bossPhase = 4;
      else if (ratio <= 0.5 && this.bossPhase < 3) this.bossPhase = 3;
      else if (ratio <= 0.75 && this.bossPhase < 2) this.bossPhase = 2;
    }

    if (this.hp <= 0) {
      this.isDead = true;
      this.deathTimer = 0.85;
      return true;
    }
    return false;
  }

  public applySlow(duration: number, freeze = false): void {
    this.slowTimer = Math.max(this.slowTimer, duration);
    if (freeze) this.isFrozen = true;
  }

  public applyChronoSlow(duration: number): void {
    this.chronoSlowTimer = Math.max(this.chronoSlowTimer, duration);
  }

  public applyBurn(dps: number, duration: number): void {
    this.burnDps = Math.max(this.burnDps, dps);
    this.burnTimer = Math.max(this.burnTimer, duration);
  }

  public update(
    dt: number,
    elapsed: number,
    playerPos: THREE.Vector3,
    playerDead: boolean,
    corePos: THREE.Vector3,
    getTerrainHeight: (x: number, z: number) => number,
    callbacks: {
      onDamagePlayer: (dmg: number) => void;
      onDamageCore: (dmg: number) => void;
      onSpawnProjectile: (proj: EnemyProjectileSpawn) => void;
      onBossSpecial: (enemy: EnemyEntity) => void;
      onBurnTick: (enemy: EnemyEntity, dmg: number) => void;
    },
  ): boolean {
    // Returns false when ready to remove from scene
    if (this.isDead) {
      this.deathTimer -= dt;
      this.visual.root.rotation.x = THREE.MathUtils.lerp(this.visual.root.rotation.x, Math.PI / 2, dt * 8);
      this.visual.root.position.y -= dt * 1.4;
      this.visual.root.scale.multiplyScalar(1 - dt * 0.55);
      return this.deathTimer > 0;
    }

    // Status Effects
    if (this.burnTimer > 0) {
      this.burnTimer -= dt;
      const tickDmg = this.burnDps * dt;
      this.hp -= tickDmg;
      if (Math.random() < dt * 2.5) {
        callbacks.onBurnTick(this, Math.round(this.burnDps * 0.4));
      }
      if (this.hp <= 0) {
        this.hp = 0;
        this.isDead = true;
        this.deathTimer = 0.85;
        return true;
      }
    }

    if (this.slowTimer > 0) {
      this.slowTimer -= dt;
      if (this.slowTimer <= 0) this.isFrozen = false;
    }
    if (this.chronoSlowTimer > 0) {
      this.chronoSlowTimer -= dt;
    }

    const slowMult = this.chronoSlowTimer > 0 ? 0.25 : this.slowTimer > 0 ? 0.5 : 1.0;
    const effDt = dt * slowMult;

    // Hit / Freeze visual tint
    if (this.hitFlashTimer > 0) {
      this.hitFlashTimer -= dt;
      this.visual.bodyMat.emissive.setHex(0xffffff);
      this.visual.bodyMat.emissiveIntensity = 0.7;
    } else if (this.isFrozen) {
      this.visual.bodyMat.emissive.setHex(0x38bdf8);
      this.visual.bodyMat.emissiveIntensity = 0.45;
    } else if (this.burnTimer > 0) {
      this.visual.bodyMat.emissive.setHex(0xf97316);
      this.visual.bodyMat.emissiveIntensity = 0.4;
    } else {
      this.visual.bodyMat.emissive.setHex(0x000000);
      this.visual.bodyMat.emissiveIntensity = 0;
    }

    // Dragon flight cycle
    if (this.def.isDragon) {
      this.dragonFlightTimer -= effDt;
      if (this.dragonFlightTimer <= 0) {
        if (this.dragonFlightState === 'flying') {
          this.dragonFlightState = 'ground';
          this.dragonFlightTimer = 7.0;
        } else {
          this.dragonFlightState = 'flying';
          this.dragonFlightTimer = 6.5;
        }
      }
      const targetAlt = this.dragonFlightState === 'flying' ? 6.5 : 0;
      this.flightAltitude = THREE.MathUtils.lerp(this.flightAltitude, targetAlt, dt * 2.4);
    }

    // Target Selection: wave raiders prioritize Resul if close, else Core
    const distToPlayer = this.position.distanceTo(playerPos);
    const distToCore = this.position.distanceTo(corePos);

    let targetPos: THREE.Vector3 | null = null;
    let targetType: 'player' | 'core' | 'home' = 'core';

    if (this.isWaveRaider) {
      if (!playerDead && distToPlayer < 22 && distToPlayer < distToCore + 8) {
        targetPos = playerPos;
        targetType = 'player';
      } else {
        targetPos = corePos;
        targetType = 'core';
      }
    } else {
      // Open-world biome monster: aggro Resul if within 26m, else patrol near home
      if (!playerDead && distToPlayer < 28) {
        targetPos = playerPos;
        targetType = 'player';
      } else if (this.position.distanceTo(this.homePosition) > 4) {
        targetPos = this.homePosition;
        targetType = 'home';
      }
    }

    const attackDistThreshold = targetType === 'core' ? this.def.attackRange + 3.2 : this.def.attackRange;
    this.attackTimer = Math.max(0, this.attackTimer - effDt);

    if (targetPos) {
      const dx = targetPos.x - this.position.x;
      const dz = targetPos.z - this.position.z;
      const dist = Math.hypot(dx, dz);

      if (dist > 0.01) {
        const targetYaw = Math.atan2(dx, dz);
        this.visual.root.rotation.y = targetYaw;
      }

      if (dist > attackDistThreshold && targetType !== 'home') {
        const moveStep = this.speed * (this.bossPhase >= 3 ? 1.2 : 1.0) * effDt;
        this.position.x += (dx / dist) * moveStep;
        this.position.z += (dz / dist) * moveStep;
      } else if (targetType === 'home' && dist > 1.5) {
        this.position.x += (dx / dist) * this.speed * 0.55 * effDt;
        this.position.z += (dz / dist) * this.speed * 0.55 * effDt;
      } else if (targetType !== 'home' && this.attackTimer <= 0) {
        this.attackTimer = this.def.attackCooldown / (this.bossPhase >= 4 ? 1.35 : 1.0);
        if (this.def.isRanged || (this.def.isDragon && this.dragonFlightState === 'flying')) {
          callbacks.onSpawnProjectile({
            origin: new THREE.Vector3(this.position.x, this.position.y + this.flightAltitude + 1.8, this.position.z),
            target: targetPos.clone().add(new THREE.Vector3(0, targetType === 'core' ? 4.0 : 1.3, 0)),
            damage: this.damage,
            color: this.def.accentColor,
            speed: this.def.isDragon ? 24 : 18,
          });
        } else {
          if (targetType === 'player') callbacks.onDamagePlayer(this.damage);
          else if (targetType === 'core') callbacks.onDamageCore(this.damage);
        }
      }
    }

    // Boss special phase AoE attacks
    if (this.def.tier === 'boss' || this.def.tier === 'miniboss') {
      this.specialAttackTimer -= effDt;
      if (this.specialAttackTimer <= 0 && (distToPlayer < 26 || distToCore < 26)) {
        this.specialAttackTimer = this.bossPhase >= 3 ? 4.5 : 6.5;
        callbacks.onBossSpecial(this);
      }
    }

    const groundY = getTerrainHeight(this.position.x, this.position.z);
    this.position.y = groundY;
    this.visual.root.position.set(this.position.x, groundY + this.flightAltitude, this.position.z);

    // Procedural Limb & Wing Animations
    const walkPhase = elapsed * (this.def.speed * 1.4) * slowMult;
    this.visual.limbs.forEach((limb, idx) => {
      limb.rotation.x = Math.sin(walkPhase + idx * Math.PI) * 0.45;
    });
    if (this.visual.wings) {
      const flapSpeed = this.flightAltitude > 0.5 ? 7.5 : 2.5;
      const flapAmp = this.flightAltitude > 0.5 ? 0.58 : 0.14;
      const flap = Math.sin(elapsed * flapSpeed) * flapAmp;
      this.visual.wings[0].rotation.z = -flap;
      this.visual.wings[1].rotation.z = flap;
    }
    if (this.visual.jaw) {
      this.visual.jaw.rotation.x = Math.max(0, Math.sin(elapsed * 3) * 0.22);
    }

    return true;
  }

  public dispose(scene: THREE.Scene): void {
    scene.remove(this.visual.root);
  }
}
