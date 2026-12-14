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

export interface BossTelegraphAttack {
  center: THREE.Vector3;
  radius: number;
  delay: number;
  damage: number;
  color: number;
  kind: 'flame_strike' | 'wing_slam' | 'solar_storm';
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

  public isWaveRaider: boolean;
  private homePosition = new THREE.Vector3();
  private attackTimer = 0;
  private hitFlashTimer = 0;
  private animLockTimer = 0;

  // Status effects
  public burnTimer = 0;
  public burnDps = 0;
  public slowTimer = 0;
  public chronoSlowTimer = 0;
  public isFrozen = false;

  // 3-Phase Dragon & Boss AI
  public bossPhase = 1;
  private dragonFlightState: 'flying' | 'landing' | 'ground' = 'flying';
  private flightAltitude = 0;
  private specialAttackTimer = 4.2;
  private telegraphTimer = 3.2;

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
      this.flightAltitude = 3.6;
      this.dragonFlightState = 'flying';
      this.visual.playAnim('fly', 0.01);
    }

    this.visual.root.position.copy(this.position);
    scene.add(this.visual.root);
  }

  public takeDamage(amount: number): boolean {
    if (this.isDead) return false;
    this.hp = Math.max(0, this.hp - amount);
    this.hitFlashTimer = 0.14;

    const ratio = this.hp / this.maxHp;
    if (this.def.isDragon) {
      if (ratio <= 0.30 && this.bossPhase < 3) {
        this.bossPhase = 3;
        this.dragonFlightState = 'flying';
        this.animLockTimer = 1.0;
        this.visual.playAnim('roar', 0.1, 1.0, true);
      } else if (ratio <= 0.65 && this.bossPhase < 2) {
        this.bossPhase = 2;
        this.dragonFlightState = 'landing';
        this.animLockTimer = 1.1;
        this.visual.playAnim('dive_land', 0.12, 1.0, true);
      }
    } else if (this.def.tier === 'boss') {
      if (ratio <= 0.30 && this.bossPhase < 3) {
        this.bossPhase = 3;
        this.animLockTimer = 0.7;
        this.visual.playAnim('heavy', 0.1, 1.0, true);
      } else if (ratio <= 0.65 && this.bossPhase < 2) {
        this.bossPhase = 2;
      }
    }

    if (this.hp <= 0) {
      this.isDead = true;
      this.deathTimer = 1.05;
      this.visual.playAnim('death', 0.1, 1.0, true);
      return true;
    } else if (this.animLockTimer <= 0 && !this.def.isDragon) {
      this.visual.playAnim('hit', 0.06, 1.2, true);
      this.animLockTimer = 0.22;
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
    _elapsed: number,
    playerPos: THREE.Vector3,
    playerDead: boolean,
    corePos: THREE.Vector3,
    getTerrainHeight: (x: number, z: number) => number,
    callbacks: {
      onDamagePlayer: (dmg: number) => void;
      onDamageCore: (dmg: number) => void;
      onSpawnProjectile: (proj: EnemyProjectileSpawn) => void;
      onBossSpecial: (enemy: EnemyEntity) => void;
      onBossTelegraph?: (spec: BossTelegraphAttack) => void;
      onBurnTick: (enemy: EnemyEntity, dmg: number) => void;
    },
  ): boolean {
    if (this.isDead) {
      this.deathTimer -= dt;
      this.visual.mixer?.update(dt);
      if (this.deathTimer < 0.35) {
        this.visual.root.position.y -= dt * 1.2;
      }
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
        this.deathTimer = 1.05;
        this.visual.playAnim('death', 0.1, 1.0, true);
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

    const slowMult = this.chronoSlowTimer > 0 ? 0.25 : this.slowTimer > 0 ? 0.55 : 1.0;
    const effDt = dt * slowMult;
    if (this.animLockTimer > 0) this.animLockTimer = Math.max(0, this.animLockTimer - effDt);

    // Subtle PBR status emissive (never crushes surface shading!)
    for (const mat of this.visual.bodyMats) {
      if (this.hitFlashTimer > 0) {
        mat.emissive.setHex(0xffffff);
        mat.emissiveIntensity = 0.48;
      } else if (this.isFrozen) {
        mat.emissive.setHex(0x0ea5e9);
        mat.emissiveIntensity = 0.16;
      } else if (this.burnTimer > 0) {
        mat.emissive.setHex(0xf97316);
        mat.emissiveIntensity = 0.22;
      } else {
        mat.emissive.setHex(0x000000);
        mat.emissiveIntensity = 0;
      }
    }
    if (this.hitFlashTimer > 0) this.hitFlashTimer -= dt;

    // 3-Phase Dragon Flight & Landing Cycle
    if (this.def.isDragon) {
      if (this.dragonFlightState === 'landing') {
        this.flightAltitude = THREE.MathUtils.lerp(this.flightAltitude, 0, dt * 2.8);
        if (this.flightAltitude < 0.25) {
          this.flightAltitude = 0;
          this.dragonFlightState = 'ground';
          callbacks.onBossTelegraph?.({
            center: this.position.clone(),
            radius: 7.5,
            delay: 0.75,
            damage: Math.round(this.damage * 1.1),
            color: this.def.accentColor,
            kind: 'wing_slam',
          });
        }
      } else if (this.bossPhase === 1) {
        this.flightAltitude = THREE.MathUtils.lerp(this.flightAltitude, 3.6, dt * 2.2);
      } else if (this.bossPhase === 2) {
        this.flightAltitude = THREE.MathUtils.lerp(this.flightAltitude, 0, dt * 2.5);
      } else {
        // Phase 3: Agile hover swoops
        const targetAlt = 2.4 + Math.sin(_elapsed * 1.6) * 1.2;
        this.flightAltitude = THREE.MathUtils.lerp(this.flightAltitude, targetAlt, dt * 2.5);
      }
    }

    // Target Selection
    const distToPlayer = this.position.distanceTo(playerPos);
    const distToCore = this.position.distanceTo(corePos);

    let targetPos: THREE.Vector3 | null = null;
    let targetType: 'player' | 'core' | 'home' = 'core';

    if (this.isWaveRaider) {
      if (!playerDead && distToPlayer < 24 && distToPlayer < distToCore + 10) {
        targetPos = playerPos;
        targetType = 'player';
      } else {
        targetPos = corePos;
        targetType = 'core';
      }
    } else {
      if (!playerDead && distToPlayer < 28) {
        targetPos = playerPos;
        targetType = 'player';
      } else if (this.position.distanceTo(this.homePosition) > 4.5) {
        targetPos = this.homePosition;
        targetType = 'home';
      }
    }

    const effectiveRange =
      this.def.isDragon && this.bossPhase === 2 ? 4.8 : this.def.attackRange;
    const attackDistThreshold = targetType === 'core' ? effectiveRange + 3.2 : effectiveRange;
    this.attackTimer = Math.max(0, this.attackTimer - effDt);

    let isMoving = false;
    if (targetPos) {
      const dx = targetPos.x - this.position.x;
      const dz = targetPos.z - this.position.z;
      const dist = Math.hypot(dx, dz);

      if (dist > 0.01) {
        const targetYaw = Math.atan2(dx, dz);
        let diff = targetYaw - this.visual.root.rotation.y;
        while (diff > Math.PI) diff -= Math.PI * 2;
        while (diff < -Math.PI) diff += Math.PI * 2;
        this.visual.root.rotation.y += diff * Math.min(1, dt * 8);
      }

      if (dist > attackDistThreshold && targetType !== 'home') {
        const phaseBoost = this.bossPhase >= 3 ? 1.28 : this.bossPhase === 2 ? 1.1 : 1.0;
        const moveStep = this.speed * phaseBoost * effDt;
        this.position.x += (dx / dist) * moveStep;
        this.position.z += (dz / dist) * moveStep;
        isMoving = true;
      } else if (targetType === 'home' && dist > 1.5) {
        this.position.x += (dx / dist) * this.speed * 0.55 * effDt;
        this.position.z += (dz / dist) * this.speed * 0.55 * effDt;
        isMoving = true;
      } else if (targetType !== 'home' && this.attackTimer <= 0) {
        this.attackTimer = this.def.attackCooldown / (this.bossPhase >= 3 ? 1.35 : 1.0);
        if (this.def.isDragon) {
          if (this.bossPhase === 2) {
            this.animLockTimer = 0.72;
            this.visual.playAnim('wing_slam', 0.1, 1.1, true);
            if (targetType === 'player') callbacks.onDamagePlayer(this.damage);
            else if (targetType === 'core') callbacks.onDamageCore(this.damage);
          } else {
            this.animLockTimer = 0.75;
            this.visual.playAnim('breath', 0.1, 1.15, true);
            callbacks.onSpawnProjectile({
              origin: new THREE.Vector3(this.position.x, this.position.y + this.flightAltitude + 2.4, this.position.z),
              target: targetPos.clone().add(new THREE.Vector3(0, targetType === 'core' ? 4.0 : 1.2, 0)),
              damage: this.damage,
              color: this.def.accentColor,
              speed: this.bossPhase >= 3 ? 28 : 23,
            });
          }
        } else if (this.def.isRanged) {
          this.animLockTimer = 0.45;
          this.visual.playAnim('attack', 0.08, 1.2, true);
          callbacks.onSpawnProjectile({
            origin: new THREE.Vector3(this.position.x, this.position.y + 1.8, this.position.z),
            target: targetPos.clone().add(new THREE.Vector3(0, targetType === 'core' ? 3.8 : 1.3, 0)),
            damage: this.damage,
            color: this.def.accentColor,
            speed: 19,
          });
        } else {
          this.animLockTimer = 0.45;
          this.visual.playAnim('attack', 0.08, 1.2, true);
          if (targetType === 'player') callbacks.onDamagePlayer(this.damage);
          else if (targetType === 'core') callbacks.onDamageCore(this.damage);
        }
      }
    }

    // Telegraphed Dragon & Boss Phase Special Attacks
    if (this.def.isDragon && (distToPlayer < 32 || distToCore < 32)) {
      this.telegraphTimer -= effDt;
      if (this.telegraphTimer <= 0) {
        this.telegraphTimer = this.bossPhase >= 3 ? 2.6 : 4.2;
        const strikePos = (distToPlayer < 28 ? playerPos : corePos).clone();
        callbacks.onBossTelegraph?.({
          center: strikePos,
          radius: this.bossPhase >= 3 ? 6.2 : 4.8,
          delay: 1.15,
          damage: Math.round(this.damage * (this.bossPhase >= 3 ? 1.45 : 1.15)),
          color: this.def.accentColor,
          kind: this.bossPhase === 2 ? 'wing_slam' : this.bossPhase >= 3 ? 'solar_storm' : 'flame_strike',
        });
        if (this.animLockTimer <= 0) {
          this.animLockTimer = 0.7;
          this.visual.playAnim(this.bossPhase === 2 ? 'wing_slam' : 'breath', 0.1, 1.15, true);
        }
      }
    }

    if (this.def.tier === 'boss' || this.def.tier === 'miniboss') {
      this.specialAttackTimer -= effDt;
      if (this.specialAttackTimer <= 0 && (distToPlayer < 26 || distToCore < 26)) {
        this.specialAttackTimer = this.bossPhase >= 3 ? 4.2 : 6.4;
        if (this.animLockTimer <= 0) {
          this.animLockTimer = 0.65;
          this.visual.playAnim('heavy', 0.1, 1.1, true);
        }
        callbacks.onBossSpecial(this);
      }
    }

    const groundY = getTerrainHeight(this.position.x, this.position.z);
    this.position.y = groundY;
    this.visual.root.position.set(this.position.x, groundY + this.flightAltitude, this.position.z);

    // Update continuous skeletal animation when not locked in attack/hit/roar
    if (this.animLockTimer <= 0) {
      if (this.def.isDragon) {
        if (this.flightAltitude > 0.6) {
          this.visual.playAnim('fly', 0.2, 1.0);
        } else {
          this.visual.playAnim(isMoving ? 'ground_walk' : 'ground_idle', 0.2, isMoving ? 1.15 : 1.0);
        }
      } else {
        this.visual.playAnim(isMoving ? 'walk' : 'idle', 0.16, isMoving ? Math.max(0.85, this.speed / 5.2) : 1.0);
      }
    }

    this.visual.mixer?.update(effDt);
    return true;
  }

  public dispose(scene: THREE.Scene): void {
    this.visual.mixer?.stopAllAction();
    scene.remove(this.visual.root);
  }
}
