import { createStarterItems } from '../data/items';
import { createInitialSkillTree, ROGUELIKE_POOL } from '../data/skills';
import {
  ActiveSynergies,
  EquipSlot,
  GameItem,
  ItemModifier,
  MaterialsBag,
  PlayerStats,
  QuestProgress,
  RoguelikeUpgrade,
  SkillNode,
} from '../types/game';

export class ProgressionSystem {
  public level = 1;
  public xp = 0;
  public xpToNext = 120;
  public skillPoints = 1;
  public kills = 0;
  public bossesKilled = 0;
  public dragonsKilled = 0;

  public hp = 350;
  public mana = 150;

  public equipped: Partial<Record<EquipSlot, GameItem>> = createStarterItems();
  public inventory: GameItem[] = [];
  public skillTree: SkillNode[] = createInitialSkillTree();
  public chosenRoguelikes: RoguelikeUpgrade[] = [];

  public synergies: ActiveSynergies = {
    lightningBounces: 0,
    meteorScale: 1.0,
    frostShatter: false,
    fireBurn: false,
    critExplosion: false,
    blackHoleDrain: false,
    arcaneBoltSplit: 0,
    chillingFrostGround: false,
  };

  public materials: MaterialsBag = {
    essence: 110,
    darkStone: 8,
    arcaneCrystal: 4,
    dragonScale: 0,
  };

  public quests: QuestProgress[] = [
    {
      id: 'q_defend_3',
      title: 'Sanctuary Kalesi Savunması',
      description: 'Sanctuary Core’u koruyarak 3 Wave hayatta kal.',
      target: 3,
      current: 0,
      completed: false,
      rewardText: '+150 Essence & +2 Arcane Kristal',
    },
    {
      id: 'q_slay_25',
      title: 'Karanlık Sürünün Kâbusu',
      description: '25 karanlık yaratığı alt et.',
      target: 25,
      current: 0,
      completed: false,
      rewardText: '+120 Essence & +4 Kara Taş',
    },
    {
      id: 'q_dragon_1',
      title: 'Ejderha Avcısı Yemini',
      description: 'Ejderha Vadisi’nde veya Baskın sırasında bir Ejderha katlet.',
      target: 1,
      current: 0,
      completed: false,
      rewardText: '+3 Ejder Pulu & +250 Essence',
    },
    {
      id: 'q_boss_1',
      title: 'Hükümdarın Düşüşü',
      description: 'Herhangi bir Dünya Boss’unu yen.',
      target: 1,
      current: 0,
      completed: false,
      rewardText: '+2 Skill Point & +300 Essence',
    },
  ];

  public getComputedStats(): PlayerStats {
    const stats: PlayerStats = {
      spellDamage: 28 + (this.level - 1) * 5,
      critChance: 10,
      critDamage: 165,
      maxHp: 300 + (this.level - 1) * 35,
      maxMana: 150 + (this.level - 1) * 18,
      manaRegen: 10 + (this.level - 1) * 1.1,
      attackSpeed: 0,
      moveSpeed: 0,
      cooldownReduction: 0,
      aoeDamage: 0,
      lifesteal: 0,
      elementalDamage: 0,
      bossDamage: 0,
      armor: 5 + (this.level - 1) * 2,
    };

    const applyMod = (m: ItemModifier, mult = 1) => {
      stats[m.stat] += m.value * mult;
    };

    // Equipped gear
    Object.values(this.equipped).forEach((item) => {
      if (!item) return;
      item.modifiers.forEach((m) => applyMod(m));
    });

    // Skill tree ranks
    for (const node of this.skillTree) {
      if (node.currentRank > 0) {
        node.statBonuses.forEach((m) => applyMod(m, node.currentRank));
      }
    }

    // Roguelike stat bonuses
    for (const rl of this.chosenRoguelikes) {
      rl.statBonuses?.forEach((m) => applyMod(m));
    }

    // Special item effects into synergies dynamically
    this.recomputeSynergies();

    return stats;
  }

  private recomputeSynergies(): void {
    const base: ActiveSynergies = {
      lightningBounces: 0,
      meteorScale: 1.0,
      frostShatter: false,
      fireBurn: false,
      critExplosion: false,
      blackHoleDrain: false,
      arcaneBoltSplit: 0,
      chillingFrostGround: false,
    };

    for (const rl of this.chosenRoguelikes) {
      if (rl.synergyKey === 'lightningBounces') base.lightningBounces += 3;
      else if (rl.synergyKey === 'meteorScale') base.meteorScale = 2.0;
      else if (rl.synergyKey === 'frostShatter') base.frostShatter = true;
      else if (rl.synergyKey === 'fireBurn') base.fireBurn = true;
      else if (rl.synergyKey === 'critExplosion') base.critExplosion = true;
      else if (rl.synergyKey === 'blackHoleDrain') base.blackHoleDrain = true;
      else if (rl.synergyKey === 'arcaneBoltSplit') base.arcaneBoltSplit += 2;
    }

    Object.values(this.equipped).forEach((item) => {
      if (!item?.specialEffect) return;
      const eid = item.specialEffect.id;
      if (eid === 'arcane_split') base.arcaneBoltSplit += 2;
      else if (eid === 'lightning_extra') base.lightningBounces += 2;
      else if (eid === 'frost_ground') base.chillingFrostGround = true;
      else if (eid === 'crit_boom') base.critExplosion = true;
      else if (eid === 'fire_linger') base.fireBurn = true;
    });

    this.synergies = base;
  }

  public addXp(amount: number): boolean {
    this.xp += amount;
    if (this.xp >= this.xpToNext) {
      this.xp -= this.xpToNext;
      this.level += 1;
      this.skillPoints += 1;
      this.xpToNext = Math.round(this.xpToNext * 1.32 + 45);
      const st = this.getComputedStats();
      this.hp = st.maxHp;
      this.mana = st.maxMana;
      return true;
    }
    return false;
  }

  public rollRoguelikeChoices(): RoguelikeUpgrade[] {
    const pool = [...ROGUELIKE_POOL];
    const picked: RoguelikeUpgrade[] = [];
    while (picked.length < 3 && pool.length > 0) {
      const idx = Math.floor(Math.random() * pool.length);
      picked.push(pool.splice(idx, 1)[0]);
    }
    return picked;
  }

  public applyRoguelikeChoice(upgrade: RoguelikeUpgrade): void {
    this.chosenRoguelikes.push(upgrade);
    const st = this.getComputedStats();
    this.hp = Math.min(st.maxHp, this.hp + 30);
    this.mana = Math.min(st.maxMana, this.mana + 20);
  }

  public upgradeSkillNode(nodeId: string): boolean {
    if (this.skillPoints <= 0) return false;
    const node = this.skillTree.find((n) => n.id === nodeId);
    if (!node || node.currentRank >= node.maxRank) return false;
    if (node.prereqId) {
      const pre = this.skillTree.find((n) => n.id === node.prereqId);
      if (!pre || pre.currentRank <= 0) return false;
    }
    node.currentRank += 1;
    this.skillPoints -= 1;
    return true;
  }

  public equipItem(itemId: string): boolean {
    const idx = this.inventory.findIndex((i) => i.id === itemId);
    if (idx === -1) return false;
    const item = this.inventory[idx];
    const prev = this.equipped[item.slot];
    this.equipped[item.slot] = item;
    this.inventory.splice(idx, 1);
    if (prev) this.inventory.push(prev);
    return true;
  }

  public salvageItem(itemId: string): boolean {
    const idx = this.inventory.findIndex((i) => i.id === itemId);
    if (idx === -1) return false;
    const item = this.inventory[idx];
    const essenceGain =
      item.rarity === 'Mythic'
        ? 85
        : item.rarity === 'Legendary'
        ? 55
        : item.rarity === 'Epic'
        ? 30
        : item.rarity === 'Rare'
        ? 18
        : 10;
    this.materials.essence += essenceGain;
    this.inventory.splice(idx, 1);
    return true;
  }

  public recordKill(isBoss: boolean, isDragon: boolean): string[] {
    this.kills += 1;
    if (isBoss) this.bossesKilled += 1;
    if (isDragon) this.dragonsKilled += 1;

    const completedNames: string[] = [];
    for (const q of this.quests) {
      if (q.completed) continue;
      if (q.id === 'q_slay_25') q.current = Math.min(q.target, this.kills);
      if (q.id === 'q_dragon_1' && isDragon) q.current = Math.min(q.target, q.current + 1);
      if (q.id === 'q_boss_1' && isBoss) q.current = Math.min(q.target, q.current + 1);

      if (q.current >= q.target) {
        q.completed = true;
        completedNames.push(q.title);
        this.grantQuestReward(q.id);
      }
    }
    return completedNames;
  }

  public recordWaveCleared(waveNum: number): string[] {
    const completedNames: string[] = [];
    const q = this.quests.find((x) => x.id === 'q_defend_3');
    if (q && !q.completed) {
      q.current = Math.min(q.target, waveNum);
      if (q.current >= q.target) {
        q.completed = true;
        completedNames.push(q.title);
        this.grantQuestReward(q.id);
      }
    }
    return completedNames;
  }

  private grantQuestReward(qid: string): void {
    if (qid === 'q_defend_3') {
      this.materials.essence += 150;
      this.materials.arcaneCrystal += 2;
    } else if (qid === 'q_slay_25') {
      this.materials.essence += 120;
      this.materials.darkStone += 4;
    } else if (qid === 'q_dragon_1') {
      this.materials.dragonScale += 3;
      this.materials.essence += 250;
    } else if (qid === 'q_boss_1') {
      this.skillPoints += 2;
      this.materials.essence += 300;
    }
  }
}
