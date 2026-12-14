import * as THREE from 'three';
import { BIOMES } from '../data/enemies';
import { EnemyEntity } from '../entities/EnemyEntity';
import { EnemyArchetype } from '../types/game';
import { WorldBuilder } from '../world/WorldBuilder';

export class WaveManager {
  public currentWave = 0;
  public waveActive = false;
  public intermissionTimer = 6.0;
  public enemiesRemainingToSpawn = 0;
  private spawnTimer = 0;
  private spawnQueue: EnemyArchetype[] = [];
  private biomeRespawnTimer = 8.0;

  private readonly bossRotation: EnemyArchetype[] = [
    'ancient_dragon',
    'shadow_king',
    'infernal_titan',
    'frost_warlord',
    'abyssal_behemoth',
  ];
  private readonly dragonRotation: EnemyArchetype[] = [
    'fire_dragon',
    'frost_dragon',
    'shadow_dragon',
    'golden_dragon',
    'void_dragon',
  ];

  public populateOpenWorldBiomes(
    enemies: EnemyEntity[],
    world: WorldBuilder,
    scene: THREE.Scene,
  ): void {
    for (const biome of BIOMES) {
      const center = world.getBiomeCenter(biome);
      const existingInBiome = enemies.filter(
        (e) => !e.isWaveRaider && !e.isDead && e.position.distanceTo(center) < 55,
      ).length;

      if (existingInBiome < 5) {
        const safeLanding = world.getSafeBiomeLanding(biome);
        const needed = 5 - existingInBiome;
        for (let i = 0; i < needed; i++) {
          const arch =
            biome.ambientCreatures[Math.floor(Math.random() * biome.ambientCreatures.length)];
          let x = center.x;
          let z = center.z;
          for (let tries = 0; tries < 6; tries++) {
            const angle = Math.random() * Math.PI * 2;
            const dist = 14 + Math.random() * 26;
            x = center.x + Math.cos(angle) * dist;
            z = center.z + Math.sin(angle) * dist;
            if (Math.hypot(x - safeLanding.x, z - safeLanding.z) >= 22) break;
          }
          const pos = new THREE.Vector3(x, world.getHeightAt(x, z), z);
          enemies.push(new EnemyEntity(arch, pos, 1 + Math.max(0, this.currentWave - 1) * 0.12, false, scene));
        }
      }

      // Ensure region boss exists inside the biome arena (kept away from safe landing dais!)
      const hasRegionBoss = enemies.some(
        (e) => !e.isDead && e.def.archetype === biome.regionBoss && e.position.distanceTo(center) < 65,
      );
      if (!hasRegionBoss && Math.random() < 0.45) {
        const bx = center.x + 8;
        const bz = center.z + 16;
        const pos = new THREE.Vector3(bx, world.getHeightAt(bx, bz), bz);
        enemies.push(new EnemyEntity(biome.regionBoss, pos, 1 + this.currentWave * 0.15, false, scene));
      }
    }
  }

  public startNextWave(): {
    wave: number;
    isMiniBoss: boolean;
    isBoss: boolean;
    isDragonRaid: boolean;
    featuredBoss?: EnemyArchetype;
  } {
    this.currentWave += 1;
    this.waveActive = true;
    this.spawnQueue = [];

    const w = this.currentWave;
    const isDragonRaid = w % 20 === 0;
    const isBoss = w % 10 === 0;
    const isMiniBoss = !isBoss && w % 5 === 0;

    const normalPool: EnemyArchetype[] = [
      'goblin',
      'skeleton',
      'dark_wolf',
      'giant_spider',
      'orc',
      'venom_fiend',
      'shadow_assassin',
    ];
    const elitePool: EnemyArchetype[] = [
      'stone_golem',
      'dark_knight',
      'fire_demon',
      'frost_giant',
      'vampire_lord',
    ];

    const count = 6 + Math.floor(w * 2.4);
    for (let i = 0; i < count; i++) {
      if (w >= 3 && Math.random() < Math.min(0.32, 0.08 + w * 0.018)) {
        this.spawnQueue.push(elitePool[Math.floor(Math.random() * elitePool.length)]);
      } else {
        const maxIdx = Math.min(normalPool.length, 3 + Math.floor(w * 0.8));
        this.spawnQueue.push(normalPool[Math.floor(Math.random() * maxIdx)]);
      }
    }

    let featuredBoss: EnemyArchetype | undefined;

    if (isMiniBoss) {
      featuredBoss = w % 15 === 0 ? 'brood_queen' : 'fire_dragon';
      this.spawnQueue.unshift(featuredBoss);
    }

    if (isBoss) {
      const bossIdx = (Math.floor(w / 10) - 1) % this.bossRotation.length;
      featuredBoss = this.bossRotation[bossIdx];
      this.spawnQueue.unshift(featuredBoss);
    }

    if (isDragonRaid) {
      for (const dr of this.dragonRotation) {
        this.spawnQueue.push(dr);
      }
      featuredBoss = 'void_dragon';
    }

    this.enemiesRemainingToSpawn = this.spawnQueue.length;
    this.spawnTimer = 0.2;

    return { wave: w, isMiniBoss, isBoss, isDragonRaid, featuredBoss };
  }

  public update(
    dt: number,
    enemies: EnemyEntity[],
    world: WorldBuilder,
    scene: THREE.Scene,
    onWaveStart: (info: ReturnType<WaveManager['startNextWave']>) => void,
    onBossSpawned: (enemy: EnemyEntity) => void,
  ): void {
    // Keep 6 biomes populated
    this.biomeRespawnTimer -= dt;
    if (this.biomeRespawnTimer <= 0) {
      this.biomeRespawnTimer = 14.0;
      this.populateOpenWorldBiomes(enemies, world, scene);
    }

    if (!this.waveActive) {
      this.intermissionTimer -= dt;
      if (this.intermissionTimer <= 0) {
        const info = this.startNextWave();
        onWaveStart(info);
      }
      return;
    }

    if (this.spawnQueue.length > 0) {
      this.spawnTimer -= dt;
      if (this.spawnTimer <= 0) {
        this.spawnTimer = Math.max(0.28, 0.9 - this.currentWave * 0.03);
        const arch = this.spawnQueue.shift()!;
        this.enemiesRemainingToSpawn = this.spawnQueue.length;

        // Spawn from one of the 6 biome gateway directions around Sanctuary!
        const angle = (Math.floor(Math.random() * 6) * 60 + (Math.random() - 0.5) * 24) * (Math.PI / 180);
        const radius = 56 + Math.random() * 14;
        const x = Math.cos(angle) * radius;
        const z = Math.sin(angle) * radius;
        const pos = new THREE.Vector3(x, world.getHeightAt(x, z), z);

        const waveScale = 1 + (this.currentWave - 1) * 0.22;
        const enemy = new EnemyEntity(arch, pos, waveScale, true, scene);
        enemies.push(enemy);

        if (enemy.def.tier === 'boss' || enemy.def.tier === 'miniboss' || enemy.def.isDragon) {
          onBossSpawned(enemy);
        }
      }
    } else {
      const aliveRaiders = enemies.some((e) => e.isWaveRaider && !e.isDead);
      if (!aliveRaiders) {
        this.waveActive = false;
        this.intermissionTimer = 8.0;
      }
    }
  }

  public reset(): void {
    this.currentWave = 0;
    this.waveActive = false;
    this.intermissionTimer = 4.0;
    this.spawnQueue = [];
    this.enemiesRemainingToSpawn = 0;
  }
}
