export type BiomeId =
  | 'sanctuary'
  | 'forgotten_forest'
  | 'dragon_valley'
  | 'frozen_mountains'
  | 'infernal_lands'
  | 'ancient_ruins'
  | 'shadow_realm';

export type Rarity = 'Common' | 'Uncommon' | 'Rare' | 'Epic' | 'Legendary' | 'Mythic';

export type EquipSlot =
  | 'staff'
  | 'armor'
  | 'ring'
  | 'necklace'
  | 'gloves'
  | 'cloak'
  | 'talisman';

export type SkillTreeBranch = 'ARCANE' | 'ELEMENTAL' | 'SHADOW';

export type SpellId =
  | 'arcane_bolt'
  | 'shadow_strike'
  | 'lightning_chain'
  | 'frost_nova'
  | 'flame_burst'
  | 'meteor_rain'
  | 'black_hole'
  | 'dragons_wrath'
  | 'apocalypse'
  | 'time_rift'
  | 'divine_annihilation';

export interface PlayerStats {
  spellDamage: number;
  critChance: number;
  critDamage: number;
  maxHp: number;
  maxMana: number;
  manaRegen: number;
  attackSpeed: number;
  moveSpeed: number;
  cooldownReduction: number;
  aoeDamage: number;
  lifesteal: number;
  elementalDamage: number;
  bossDamage: number;
  armor: number;
}

export interface SpellDefinition {
  id: SpellId;
  name: string;
  trName: string;
  keyLabel: string;
  manaCost: number;
  cooldown: number;
  damageMultiplier: number;
  element: 'arcane' | 'shadow' | 'lightning' | 'frost' | 'fire' | 'divine' | 'chrono';
  unlockLevel: number;
  color: string;
  description: string;
  isUltimate?: boolean;
  isHeavy?: boolean;
}

export interface ItemModifier {
  stat: keyof PlayerStats;
  value: number;
  isPercent?: boolean;
}

export interface ItemSpecialEffect {
  id: string;
  description: string;
}

export interface GameItem {
  id: string;
  name: string;
  slot: EquipSlot;
  rarity: Rarity;
  levelReq: number;
  colorHex: string;
  modifiers: ItemModifier[];
  specialEffect?: ItemSpecialEffect;
  isLegendarySkin?: boolean;
}

export interface SkillNode {
  id: string;
  branch: SkillTreeBranch;
  name: string;
  tier: number;
  maxRank: number;
  currentRank: number;
  description: string;
  statBonuses: ItemModifier[];
  prereqId?: string;
}

export interface RoguelikeUpgrade {
  id: string;
  title: string;
  rarity: 'Common' | 'Rare' | 'Legendary';
  category: 'stat' | 'synergy';
  description: string;
  synergyKey?: string;
  statBonuses?: ItemModifier[];
}

export interface ActiveSynergies {
  lightningBounces: number;
  meteorScale: number;
  frostShatter: boolean;
  fireBurn: boolean;
  critExplosion: boolean;
  blackHoleDrain: boolean;
  arcaneBoltSplit: number;
  chillingFrostGround: boolean;
}

export type EnemyTier = 'normal' | 'elite' | 'miniboss' | 'boss' | 'dragon';

export type EnemyArchetype =
  | 'goblin'
  | 'skeleton'
  | 'dark_wolf'
  | 'giant_spider'
  | 'orc'
  | 'venom_fiend'
  | 'shadow_assassin'
  | 'stone_golem'
  | 'dark_knight'
  | 'fire_demon'
  | 'frost_giant'
  | 'vampire_lord'
  | 'brood_queen'
  | 'ancient_dragon'
  | 'shadow_king'
  | 'infernal_titan'
  | 'frost_warlord'
  | 'abyssal_behemoth'
  | 'fire_dragon'
  | 'frost_dragon'
  | 'shadow_dragon'
  | 'golden_dragon'
  | 'void_dragon';

export interface EnemyDefinition {
  archetype: EnemyArchetype;
  name: string;
  tier: EnemyTier;
  baseHp: number;
  baseDamage: number;
  speed: number;
  scale: number;
  attackRange: number;
  attackCooldown: number;
  xpReward: number;
  essenceReward: number;
  primaryColor: number;
  accentColor: number;
  biome?: BiomeId;
  isDragon?: boolean;
  isRanged?: boolean;
}

export type StructureType =
  | 'defense_tower'
  | 'magic_barrier'
  | 'archer_tower'
  | 'mana_crystal'
  | 'auto_sentinel'
  | 'healing_shrine';

export interface StructureDefinition {
  type: StructureType;
  name: string;
  description: string;
  essenceCost: number;
  stoneCost: number;
  crystalCost: number;
  maxLevel: number;
  range: number;
  basePower: number;
  color: number;
}

export interface MaterialsBag {
  essence: number;
  darkStone: number;
  arcaneCrystal: number;
  dragonScale: number;
}

export interface QuestProgress {
  id: string;
  title: string;
  description: string;
  target: number;
  current: number;
  completed: boolean;
  rewardText: string;
}

export interface MultiplayerSnapshot {
  tick: number;
  timestamp: number;
  playerId: string;
  position: { x: number; y: number; z: number; yaw: number };
  animState: string;
  hp: number;
  maxHp: number;
  level: number;
  wave: number;
  coreHp: number;
  coreMaxHp: number;
}
