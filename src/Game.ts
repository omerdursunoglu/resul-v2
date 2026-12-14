import * as THREE from 'three';
import { AudioEngine } from './audio/AudioEngine';
import { CombatCallbacks, SpellSystem } from './combat/SpellSystem';
import { BIOMES, STRUCTURE_DEFS } from './data/enemies';
import { generateItem, rollRarity } from './data/items';
import { SPELLS } from './data/spells';
import { AssetManager } from './engine/AssetManager';
import { SceneManager } from './engine/SceneManager';
import { EnemyEntity } from './entities/EnemyEntity';
import { ResulCharacter } from './entities/ResulCharacter';
import { MultiplayerPrep } from './net/MultiplayerPrep';
import { DefenseStructures } from './systems/DefenseStructures';
import { LootSystem } from './systems/LootSystem';
import { ProgressionSystem } from './systems/ProgressionSystem';
import { WaveManager } from './systems/WaveManager';
import { HUDManager } from './ui/HUDManager';
import { BiomeId, RoguelikeUpgrade, SpellId, StructureType } from './types/game';
import { WorldBuilder } from './world/WorldBuilder';

export class Game {
  private sceneMgr: SceneManager;
  private audio: AudioEngine;
  private world: WorldBuilder | null = null;
  private resul: ResulCharacter | null = null;
  private spells: SpellSystem;
  private waves: WaveManager;
  private structures: DefenseStructures | null = null;
  private loot: LootSystem;
  private prog: ProgressionSystem;
  private net: MultiplayerPrep;
  private hud: HUDManager;

  private enemies: EnemyEntity[] = [];
  private keys = new Set<string>();
  private mouseNdc = new THREE.Vector2(0, 0);
  private raycaster = new THREE.Raycaster();
  private groundPlane = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);

  private isRightDragging = false;
  private lastMouseX = 0;
  private lastMouseY = 0;
  private leftMouseHeld = false;

  private clock = new THREE.Clock();
  private elapsed = 0;
  private gameOver = false;
  private lastBiomeId: BiomeId = 'sanctuary';
  private ready = false;

  constructor(canvas: HTMLCanvasElement) {
    this.sceneMgr = new SceneManager(canvas);
    this.audio = new AudioEngine();
    this.spells = new SpellSystem(this.sceneMgr, this.audio);
    this.waves = new WaveManager();
    this.loot = new LootSystem(this.sceneMgr.scene);
    this.prog = new ProgressionSystem();
    this.net = new MultiplayerPrep();

    this.hud = new HUDManager({
      onStartGame: () => this.onStartGame(),
      onCastSpell: (id) => this.tryCastSpell(id),
      onStartNextWave: () => this.forceNextWave(),
      onHealCore: () => this.healCore(),
      onUpgradeCore: () => this.upgradeCore(),
      onEquipItem: (itemId) => {
        if (this.prog.equipItem(itemId)) {
          this.resul?.applyEvolutionAndEquipment(this.prog.level, this.prog.equipped);
          this.audio.playLoot();
        }
      },
      onSalvageItem: (itemId) => {
        if (this.prog.salvageItem(itemId)) this.audio.playLoot();
      },
      onUpgradeSkill: (nodeId) => {
        if (this.prog.upgradeSkillNode(nodeId)) this.audio.playLevelUp();
      },
      onPickRoguelike: (u) => this.pickRoguelike(u),
      onBuildStructure: (t) => this.buildStructure(t),
      onUpgradeStructure: (id) => this.upgradeStructure(id),
      onTeleportBiome: (b) => this.teleportToBiome(b),
      onToggleMute: () => this.audio.setMuted(!this.audio.isMuted()),
      onSetVolume: (v) => this.audio.setVolume(v),
      onSetQuality: (q) => this.sceneMgr.setQuality(q),
      onRestartGame: () => this.restartGame(),
      onUiClick: () => this.audio.playUiClick(),
    });

    this.bindInput(canvas);
    void this.initAssets();
    this.animate();
  }

  private async initAssets(): Promise<void> {
    await AssetManager.preloadAll((pct) => {
      this.hud.setLoadProgress(pct, false);
    });

    this.world = new WorldBuilder(this.sceneMgr.scene);
    this.resul = new ResulCharacter(this.sceneMgr.scene);
    this.resul.onFootstep = () => this.audio.playFootstep();
    this.structures = new DefenseStructures(this.sceneMgr.scene);

    this.resul.applyEvolutionAndEquipment(this.prog.level, this.prog.equipped);
    this.waves.populateOpenWorldBiomes(this.enemies, this.world, this.sceneMgr.scene);

    this.ready = true;
    this.hud.setLoadProgress(100, true);
  }

  private onStartGame(): void {
    if (!this.ready || !this.structures) return;
    this.audio.init();
    this.hud.addToast('Hoş geldin, Resul! Sanctuary Core’u gelen dalgalara karşı savun.', '#c084fc');
    if (this.structures.structures.length === 0) {
      this.structures.buildStructure('defense_tower');
    }
    this.waves.intermissionTimer = 3.0;
  }

  private restartGame(): void {
    if (!this.world || !this.resul || !this.structures) return;
    for (const e of this.enemies) e.dispose(this.sceneMgr.scene);
    this.enemies = [];
    this.structures.clear();
    this.loot.clear();
    this.world.resetCore();
    this.waves.reset();
    this.spells.resetCooldowns();

    this.prog = new ProgressionSystem();
    this.resul.isDead = false;
    this.resul.position.set(0, 0, 14);
    this.resul.applyEvolutionAndEquipment(this.prog.level, this.prog.equipped);
    this.gameOver = false;

    this.structures.buildStructure('defense_tower');
    this.waves.populateOpenWorldBiomes(this.enemies, this.world, this.sceneMgr.scene);
    this.hud.addToast('Sanctuary yenilendi. Tekrar yüksel, Resul!', '#fde047');
  }

  private bindInput(canvas: HTMLCanvasElement): void {
    window.addEventListener('keydown', (e) => {
      if (!this.hud.started || !this.resul || !this.structures) return;
      const code = e.code;
      this.keys.add(code);

      if (code === 'Escape') {
        if (this.hud.activeModal !== 'none' && this.hud.activeModal !== 'roguelike' && this.hud.activeModal !== 'gameover') {
          this.hud.toggleModal('none');
        }
        return;
      }

      if (code === 'KeyI') {
        this.hud.toggleModal('inventory', this.prog, this.structures);
        return;
      }
      if (code === 'KeyK') {
        this.hud.toggleModal('skills', this.prog, this.structures);
        return;
      }
      if (code === 'KeyJ') {
        this.hud.toggleModal('quests', this.prog, this.structures);
        return;
      }
      if (code === 'KeyB') {
        this.hud.toggleModal('build', this.prog, this.structures);
        return;
      }
      if (code === 'KeyM') {
        this.hud.toggleModal('world', this.prog, this.structures);
        return;
      }
      if (code === 'KeyO') {
        this.hud.toggleModal('settings', this.prog, this.structures);
        return;
      }
      if (code === 'KeyN') {
        this.forceNextWave();
        return;
      }

      if (this.hud.activeModal !== 'none') return;

      if (code === 'Space') {
        e.preventDefault();
        this.resul.triggerJump();
      } else if (code === 'ShiftLeft' || code === 'ShiftRight') {
        const dir = this.computeMoveInputDir();
        this.resul.triggerDodge(dir);
      }

      const spellMap: Record<string, SpellId> = {
        Digit1: 'arcane_bolt',
        Digit2: 'shadow_strike',
        Digit3: 'lightning_chain',
        Digit4: 'frost_nova',
        Digit5: 'flame_burst',
        Digit6: 'meteor_rain',
        Digit7: 'black_hole',
        Digit8: 'dragons_wrath',
        Digit9: 'apocalypse',
        Digit0: 'time_rift',
        KeyR: 'divine_annihilation',
      };
      if (spellMap[code]) {
        this.tryCastSpell(spellMap[code]);
      }
    });

    window.addEventListener('keyup', (e) => {
      this.keys.delete(e.code);
    });

    canvas.addEventListener('contextmenu', (e) => e.preventDefault());

    canvas.addEventListener('mousedown', (e) => {
      if (!this.hud.started || this.hud.activeModal !== 'none') return;
      this.audio.init();
      if (e.button === 2) {
        this.isRightDragging = true;
        this.lastMouseX = e.clientX;
        this.lastMouseY = e.clientY;
      } else if (e.button === 0) {
        this.leftMouseHeld = true;
        this.tryCastSpell('arcane_bolt');
      }
    });

    window.addEventListener('mouseup', (e) => {
      if (e.button === 2) this.isRightDragging = false;
      if (e.button === 0) this.leftMouseHeld = false;
    });

    window.addEventListener('mousemove', (e) => {
      this.mouseNdc.x = (e.clientX / window.innerWidth) * 2 - 1;
      this.mouseNdc.y = -(e.clientY / window.innerHeight) * 2 + 1;

      if (this.isRightDragging && this.resul) {
        const dx = e.clientX - this.lastMouseX;
        const dy = e.clientY - this.lastMouseY;
        this.lastMouseX = e.clientX;
        this.lastMouseY = e.clientY;
        this.resul.camYaw -= dx * 0.0065;
        this.resul.camPitch = THREE.MathUtils.clamp(this.resul.camPitch + dy * 0.005, 0.12, 1.08);
      }
    });

    canvas.addEventListener(
      'wheel',
      (e) => {
        if (!this.hud.started || !this.resul) return;
        this.resul.camDistance = THREE.MathUtils.clamp(this.resul.camDistance + e.deltaY * 0.01, 5.5, 22);
      },
      { passive: true },
    );
  }

  private getAimWorldPoint(): THREE.Vector3 {
    if (!this.resul) return new THREE.Vector3();
    this.raycaster.setFromCamera(this.mouseNdc, this.sceneMgr.camera);
    const hit = new THREE.Vector3();
    this.groundPlane.constant = -this.resul.position.y;
    const res = this.raycaster.ray.intersectPlane(this.groundPlane, hit);
    if (res) return res;
    return this.resul.position.clone().addScaledVector(this.resul.getForwardDirection(), 14);
  }

  private computeMoveInputDir(): THREE.Vector3 {
    if (!this.resul) return new THREE.Vector3();
    let fwd = 0;
    let right = 0;
    if (this.keys.has('KeyW') || this.keys.has('ArrowUp')) fwd += 1;
    if (this.keys.has('KeyS') || this.keys.has('ArrowDown')) fwd -= 1;
    if (this.keys.has('KeyD') || this.keys.has('ArrowRight')) right += 1;
    if (this.keys.has('KeyA') || this.keys.has('ArrowLeft')) right -= 1;

    if (fwd === 0 && right === 0) return new THREE.Vector3();

    const camFwd = new THREE.Vector3(Math.sin(this.resul.camYaw), 0, Math.cos(this.resul.camYaw));
    const camRight = new THREE.Vector3(-Math.cos(this.resul.camYaw), 0, Math.sin(this.resul.camYaw));
    return camFwd.multiplyScalar(fwd).addScaledVector(camRight, right).normalize();
  }

  private getCombatCallbacks(): CombatCallbacks {
    return {
      onDamageEnemy: (enemy, dmg, isCrit, element) => this.applyDamageToEnemy(enemy, dmg, isCrit, element),
      onHealPlayer: (hp, mana) => {
        if (!this.resul) return;
        const st = this.prog.getComputedStats();
        if (hp > 0) {
          this.prog.hp = Math.min(st.maxHp, this.prog.hp + hp);
          this.hud.spawnDamageNumber(
            this.resul.position.clone().add(new THREE.Vector3(0, 2.5, 0)),
            this.sceneMgr.camera,
            `+${Math.round(hp)}`,
            'heal',
          );
        }
        if (mana > 0) this.prog.mana = Math.min(st.maxMana, this.prog.mana + mana);
      },
      onDamagePlayer: (dmg) => this.damagePlayer(dmg),
    };
  }

  private tryCastSpell(spellId: SpellId): void {
    if (!this.hud.started || this.gameOver || this.hud.activeModal !== 'none' || !this.resul) return;
    const stats = this.prog.getComputedStats();
    const aim = this.getAimWorldPoint();
    const def = SPELLS.find((s) => s.id === spellId);

    if (def && this.prog.level < def.unlockLevel) {
      this.hud.addToast(`${def.name} yeteneği Level ${def.unlockLevel}’de açılır!`, '#94a3b8');
      return;
    }

    this.spells.castSpell(
      spellId,
      this.resul,
      aim,
      stats,
      this.prog.synergies,
      this.enemies,
      this.prog.mana,
      this.prog.level,
      (cost) => {
        if (this.prog.mana < cost) return false;
        this.prog.mana -= cost;
        return true;
      },
      this.getCombatCallbacks(),
    );
  }

  private applyDamageToEnemy(enemy: EnemyEntity, dmg: number, isCrit: boolean, element: string): void {
    if (enemy.isDead) return;
    const stats = this.prog.getComputedStats();
    const died = enemy.takeDamage(dmg);
    this.audio.playHit(isCrit);

    if (stats.lifesteal > 0) {
      const heal = Math.max(1, Math.round((dmg * stats.lifesteal) / 100));
      this.prog.hp = Math.min(stats.maxHp, this.prog.hp + heal);
    }

    if (isCrit && this.prog.synergies.critExplosion && element !== 'arcane') {
      this.spells.triggerSecondaryCritExplosion(
        enemy.position.clone(),
        dmg,
        this.enemies,
        this.getCombatCallbacks(),
      );
    }

    this.hud.spawnDamageNumber(
      enemy.position.clone().add(new THREE.Vector3(0, enemy.visual.heightOffset, 0)),
      this.sceneMgr.camera,
      isCrit ? `${dmg}!` : `${dmg}`,
      isCrit ? 'crit' : 'normal',
    );

    if (died) {
      this.handleEnemyKilled(enemy);
    }
  }

  private handleEnemyKilled(enemy: EnemyEntity): void {
    const isBoss = enemy.def.tier === 'boss';
    const isDragon = Boolean(enemy.def.isDragon);
    const completedQuests = this.prog.recordKill(isBoss, isDragon);

    if (isBoss || isDragon) {
      this.resul?.triggerVictory();
    }

    for (const qName of completedQuests) {
      this.hud.addToast(`Görev Tamamlandı: ${qName}!`, '#4ade80');
      this.audio.playLevelUp();
    }

    this.prog.materials.essence += enemy.def.essenceReward;
    if (Math.random() < 0.35 || enemy.def.tier === 'elite') {
      this.prog.materials.darkStone += enemy.def.tier === 'elite' ? 2 : 1;
    }
    if (enemy.def.tier === 'elite' || isBoss || Math.random() < 0.14) {
      this.prog.materials.arcaneCrystal += isBoss ? 4 : 1;
    }
    if (isDragon) {
      this.prog.materials.dragonScale += isBoss ? 3 : 1;
    }

    const dropChance = isBoss || isDragon ? 1.0 : enemy.def.tier === 'elite' ? 0.65 : 0.24;
    if (Math.random() < dropChance) {
      const minRarity = isBoss ? 'Legendary' : isDragon ? 'Epic' : undefined;
      const rarity = rollRarity(this.prog.level * 1.2, minRarity);
      const item = generateItem(this.prog.level, rarity);
      this.loot.spawnDrop(item, enemy.position.clone());
    }

    const leveledUp = this.prog.addXp(enemy.def.xpReward);
    if (leveledUp) {
      this.audio.playLevelUp();
      this.resul?.applyEvolutionAndEquipment(this.prog.level, this.prog.equipped);
      this.hud.addToast(`LEVEL ATLADIN! Resul Level ${this.prog.level} oldu!`, '#fde047');
      const choices = this.prog.rollRoguelikeChoices();
      this.hud.openRoguelikeModal(choices);
    }
  }

  private damagePlayer(rawDmg: number): void {
    if (!this.resul || this.resul.isDead || this.resul.invulnerableTimer > 0) return;
    const stats = this.prog.getComputedStats();
    const mitigated = Math.max(2, Math.round(rawDmg * (100 / (100 + stats.armor * 2))));
    this.prog.hp = Math.max(0, this.prog.hp - mitigated);
    this.resul.triggerHit();
    this.hud.spawnDamageNumber(
      this.resul.position.clone().add(new THREE.Vector3(0, 2.3, 0)),
      this.sceneMgr.camera,
      `-${mitigated}`,
      'player-hit',
    );
    if (this.prog.hp <= 0) {
      this.resul.triggerDeath();
      this.hud.addToast('Resul düştü! Sanctuary Core’da yeniden diriliyor...', '#ef4444');
    }
  }

  private damageCore(dmg: number): void {
    if (this.gameOver || !this.world) return;
    const destroyed = this.world.damageCore(dmg);
    if (destroyed) {
      this.gameOver = true;
      this.audio.setBossMusic(false);
      this.hud.openGameOverModal(this.waves.currentWave, this.prog.kills, this.prog.level);
    }
  }

  private healCore(): void {
    if (!this.world) return;
    if (this.prog.materials.essence < 30) {
      this.hud.addToast('Sanctuary Core’u iyileştirmek için 30 Essence gerekli.', '#ef4444');
      return;
    }
    this.prog.materials.essence -= 30;
    this.world.healCore(450);
    this.audio.playLoot();
    this.hud.addToast('Sanctuary Core +450 HP iyileştirildi!', '#34d399');
  }

  private upgradeCore(): void {
    if (!this.world) return;
    if (this.prog.materials.essence < 80 || this.prog.materials.arcaneCrystal < 2) {
      this.hud.addToast('Yükseltme için 80 Essence ve 2 Kristal gerekli.', '#ef4444');
      return;
    }
    this.prog.materials.essence -= 80;
    this.prog.materials.arcaneCrystal -= 2;
    this.world.upgradeCore();
    this.audio.playLevelUp();
    this.hud.addToast(`Sanctuary Core Tier ${this.world.getCoreLevel()} seviyesine yükseltildi!`, '#38bdf8');
  }

  private forceNextWave(): void {
    if (this.waves.waveActive) {
      this.hud.addToast('Mevcut Wave hâlâ devam ediyor!', '#94a3b8');
      return;
    }
    const info = this.waves.startNextWave();
    this.handleWaveStarted(info);
  }

  private handleWaveStarted(info: ReturnType<WaveManager['startNextWave']>): void {
    if (info.isDragonRaid) {
      this.hud.showBossBanner(`WAVE ${info.wave}: EJDERHA BASKINI!`, 'Beş Kadim Ejderha Sanctuary Üzerine İniyor');
      this.audio.playDragonRoar();
    } else if (info.isBoss) {
      this.hud.showBossBanner(`WAVE ${info.wave}: BOSS KUŞATMASI`, 'Devasa Bir Lord Kaleye Yaklaşıyor');
      this.audio.playDragonRoar();
    } else if (info.isMiniBoss) {
      this.hud.showBossBanner(`WAVE ${info.wave}: ELİT KOMUTAN SALDIRISI`, 'Güçlü Bir Mini-Boss Sürüye Öncülük Ediyor');
    } else {
      this.hud.addToast(`Wave ${info.wave} başladı! Sanctuary Core’u savun!`, '#f59e0b');
    }

    if (info.wave > 1) {
      const completed = this.prog.recordWaveCleared(info.wave - 1);
      for (const qn of completed) {
        this.hud.addToast(`Görev Tamamlandı: ${qn}!`, '#4ade80');
      }
    }
  }

  private pickRoguelike(u: RoguelikeUpgrade): void {
    this.prog.applyRoguelikeChoice(u);
    this.hud.addToast(`Yükseliş Seçildi: ${u.title}`, '#fde047');
  }

  private buildStructure(type: StructureType): void {
    if (!this.structures) return;
    const def = STRUCTURE_DEFS.find((d) => d.type === type);
    if (!def) return;
    if (
      this.prog.materials.essence < def.essenceCost ||
      this.prog.materials.darkStone < def.stoneCost ||
      this.prog.materials.arcaneCrystal < def.crystalCost
    ) {
      this.hud.addToast('Yetersiz materyal!', '#ef4444');
      return;
    }
    this.prog.materials.essence -= def.essenceCost;
    this.prog.materials.darkStone -= def.stoneCost;
    this.prog.materials.arcaneCrystal -= def.crystalCost;

    this.structures.buildStructure(type);
    this.audio.playLevelUp();
    this.hud.addToast(`Sanctuary çevresine ${def.name} inşa edildi!`, '#38bdf8');
  }

  private upgradeStructure(id: string): void {
    if (!this.structures) return;
    const st = this.structures.structures.find((s) => s.id === id);
    if (!st) return;
    const cost = st.level * 50;
    if (this.prog.materials.essence < cost) {
      this.hud.addToast('Yetersiz Essence!', '#ef4444');
      return;
    }
    if (this.structures.upgradeStructure(id)) {
      this.prog.materials.essence -= cost;
      this.audio.playLevelUp();
      this.hud.addToast(`${st.def.name} Tier ${st.level}’e yükseltildi!`, '#fde047');
    }
  }

  private teleportToBiome(target: BiomeId | 'sanctuary'): void {
    if (!this.resul || !this.world) return;
    if (target === 'sanctuary') {
      this.resul.position.set(0, this.world.getHeightAt(0, 14), 14);
      this.hud.addToast('Sanctuary Kalesi’ne ışınlanıldı.', '#c084fc');
      return;
    }
    const biome = BIOMES.find((b) => b.id === target);
    if (!biome) return;
    const landing = this.world.getSafeBiomeLanding(biome);
    this.resul.position.copy(landing);
    // Face Resul toward biome center arena
    const center = this.world.getBiomeCenter(biome);
    this.resul.yaw = Math.atan2(center.x - landing.x, center.z - landing.z);
    this.resul.camYaw = this.resul.yaw;
    this.hud.addToast(`${biome.name} (${biome.trName}) bölgesine girildi!`, `#${biome.accentColor.toString(16).padStart(6, '0')}`);
  }

  private animate = (): void => {
    requestAnimationFrame(this.animate);
    const dt = Math.min(0.05, this.clock.getDelta());
    this.elapsed += dt;

    if (!this.ready || !this.world || !this.resul || !this.structures) {
      this.sceneMgr.camera.position.set(Math.sin(this.elapsed * 0.2) * 30, 15, Math.cos(this.elapsed * 0.2) * 30);
      this.sceneMgr.camera.lookAt(0, 5, 0);
      this.sceneMgr.render();
      return;
    }

    if (!this.hud.started) {
      this.world.update(this.elapsed);
      this.sceneMgr.camera.position.set(
        Math.sin(this.elapsed * 0.18) * 32,
        15,
        Math.cos(this.elapsed * 0.18) * 32,
      );
      this.sceneMgr.camera.lookAt(0, 5, 0);
      this.sceneMgr.update(dt, this.elapsed, this.resul.position);
      this.sceneMgr.render();
      return;
    }

    const paused = this.hud.activeModal === 'roguelike' || this.hud.activeModal === 'gameover';
    const stats = this.prog.getComputedStats();

    if (!paused) {
      this.prog.mana = Math.min(stats.maxMana, this.prog.mana + stats.manaRegen * dt);
      if (!this.resul.isDead) {
        this.prog.hp = Math.min(stats.maxHp, this.prog.hp + 1.5 * dt);
      }

      if (this.leftMouseHeld && this.hud.activeModal === 'none') {
        this.tryCastSpell('arcane_bolt');
      }

      const moveDir = this.hud.activeModal === 'none' ? this.computeMoveInputDir() : new THREE.Vector3();
      const sprintHeld = this.keys.has('ControlLeft') || this.keys.has('AltLeft');
      this.resul.update(
        dt,
        this.elapsed,
        moveDir,
        stats.moveSpeed,
        sprintHeld,
        (x, z) => this.world!.getHeightAt(x, z),
        () => {
          this.prog.hp = stats.maxHp;
          this.prog.mana = stats.maxMana;
        },
      );

      this.waves.update(
        dt,
        this.enemies,
        this.world,
        this.sceneMgr.scene,
        (info) => this.handleWaveStarted(info),
        (boss) => {
          this.hud.showBossBanner(boss.def.name, 'Sanctuary Core’a Yaklaşıyor!');
          this.audio.playDragonRoar();
        },
      );

      const corePos = new THREE.Vector3(0, 0, 0);
      const cb = this.getCombatCallbacks();
      let bossEngaged = false;

      for (let i = this.enemies.length - 1; i >= 0; i--) {
        const e = this.enemies[i];
        if (
          !e.isDead &&
          (e.def.tier === 'boss' || e.def.isDragon) &&
          (e.position.distanceTo(this.resul.position) < 55 || e.position.distanceTo(corePos) < 42)
        ) {
          bossEngaged = true;
        }

        const keep = e.update(
          dt,
          this.elapsed,
          this.resul.position,
          this.resul.isDead,
          corePos,
          (x, z) => this.world!.getHeightAt(x, z),
          {
            onDamagePlayer: (d) => this.damagePlayer(d),
            onDamageCore: (d) => this.damageCore(d),
            onSpawnProjectile: (spec) => this.spells.spawnEnemyProjectile(spec),
            onBossSpecial: (b) => this.spells.triggerBossAoE(b, cb, this.resul!.position),
            onBossTelegraph: (spec) => this.spells.spawnBossTelegraph(spec),
            onBurnTick: (target, bd) => {
              this.hud.spawnDamageNumber(
                target.position.clone().add(new THREE.Vector3(0, 2, 0)),
                this.sceneMgr.camera,
                `${bd}`,
                'normal',
              );
            },
          },
        );
        if (!keep) {
          e.dispose(this.sceneMgr.scene);
          this.enemies.splice(i, 1);
        }
      }

      this.audio.setBossMusic(bossEngaged);

      this.structures.update(dt, this.elapsed, this.enemies, this.resul.position, {
        onDamageEnemy: (e, d) => this.applyDamageToEnemy(e, d, false, 'arcane'),
        onHealCore: (amt) => this.world!.healCore(amt),
        onRestorePlayer: (hp, mana) => {
          this.prog.hp = Math.min(stats.maxHp, this.prog.hp + hp);
          this.prog.mana = Math.min(stats.maxMana, this.prog.mana + mana);
        },
      });

      this.spells.update(dt, this.elapsed, this.resul, this.enemies, stats, this.prog.synergies, cb);

      this.loot.update(dt, this.elapsed, this.resul.position, (item) => {
        this.prog.inventory.push(item);
        this.audio.playLoot();
        this.hud.addToast(`Ganimet: [${item.rarity}] ${item.name}`, item.colorHex);
      });

      const currentBiome = this.world.getBiomeAt(this.resul.position.x, this.resul.position.z);
      const biomeId = currentBiome?.id ?? 'sanctuary';
      if (biomeId !== this.lastBiomeId) {
        this.lastBiomeId = biomeId;
        this.hud.addToast(
          currentBiome ? `${currentBiome.name} (${currentBiome.trName}) bölgesine girildi` : 'Sanctuary Kalesi’ne dönüldü',
          currentBiome ? `#${currentBiome.accentColor.toString(16).padStart(6, '0')}` : '#c084fc',
        );
      }
      this.sceneMgr.setAtmosphereTint(
        currentBiome?.fogColor ?? 0x1b1530,
        currentBiome ? 0.40 : 0.36,
        currentBiome ? currentBiome.fogColor : 0x46254a,
      );
      this.audio.updateSpatialEnvironment(biomeId, Math.hypot(this.resul.position.x, this.resul.position.z));

      this.net.updateSync(dt, {
        position: {
          x: this.resul.position.x,
          y: this.resul.position.y,
          z: this.resul.position.z,
          yaw: this.resul.yaw,
        },
        animState: this.resul.animState,
        hp: this.prog.hp,
        maxHp: stats.maxHp,
        level: this.prog.level,
        wave: this.waves.currentWave,
        coreHp: this.world.getCoreHp(),
        coreMaxHp: this.world.getCoreMaxHp(),
      });
    }

    this.world.update(this.elapsed);
    this.resul.updateCamera(
      this.sceneMgr.camera,
      dt,
      (x, z) => this.world!.getHeightAt(x, z),
      this.world.cameraObstacles,
    );
    this.sceneMgr.update(dt, this.elapsed, this.resul.position);

    const biomeObj = this.world.getBiomeAt(this.resul.position.x, this.resul.position.z);
    const biomeLabel = biomeObj ? `${biomeObj.name} (${biomeObj.trName})` : 'Sanctuary Kalesi';

    this.hud.update(
      dt,
      this.prog,
      this.world.getCoreHp(),
      this.world.getCoreMaxHp(),
      this.world.getCoreLevel(),
      this.waves.currentWave,
      this.waves.waveActive,
      this.waves.intermissionTimer,
      biomeLabel,
      this.resul.position,
      this.resul.yaw,
      this.enemies,
      this.structures,
      (id) => this.spells.getCooldown(id),
      this.audio.isMuted(),
    );

    this.sceneMgr.render();
  };
}
