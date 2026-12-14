import { EquipSlot, GameItem, ItemModifier, PlayerStats, Rarity } from '../types/game';

export const RARITY_COLORS: Record<Rarity, string> = {
  Common: '#9ca3af',
  Uncommon: '#22c55e',
  Rare: '#3b82f6',
  Epic: '#a855f7',
  Legendary: '#f59e0b',
  Mythic: '#ef4444',
};

const RARITY_MULTIPLIER: Record<Rarity, number> = {
  Common: 1.0,
  Uncommon: 1.35,
  Rare: 1.8,
  Epic: 2.4,
  Legendary: 3.3,
  Mythic: 4.5,
};

const SLOT_BASE_NAMES: Record<EquipSlot, string[]> = {
  staff: ['Shadowspire Staff', 'Voidweaver Rod', 'Runebound Scepter', 'Abyssal Greatstaff', 'Soulfire Conduit'],
  armor: ['Nightveil Vestments', 'Obsidian Battleplate', 'Arcane Shroud', 'Runeforged Robes', 'Dreadwarden Cuirass'],
  ring: ['Signet of Twilight', 'Band of Echoes', 'Abyssal Loop', 'Ring of Frozen Stars', 'Infernal Seal'],
  necklace: ['Pendant of Sanctuary', 'Heartstone Amulet', 'Choker of Whispers', 'Dragonfang Torc', 'Voidcore Locket'],
  gloves: ['Grips of the Magus', 'Shadowweave Gauntlets', 'Runic Handwraps', 'Emberforged Grips', 'Frostborn Gloves'],
  cloak: ['Mantle of Darkness', 'Wraithwing Cloak', 'Astral Cape', 'Cinderveil Shroud', 'Voidwalker Mantle'],
  talisman: ['Sigil of Eternity', 'Bloodmoon Idol', 'Sanctuary Charm', 'Stormcaller Totem', 'Eye of Abyss'],
};

const PREFIXES: Record<Rarity, string[]> = {
  Common: ['Worn', 'Apprentice', 'Dusk'],
  Uncommon: ['Tempered', 'Mystic', 'Runed'],
  Rare: ['Arcane', 'Dread', 'Sovereign'],
  Epic: ['Abyssal', 'Dragonforged', 'Cataclysmic'],
  Legendary: ['Eternal', 'Godslayer', 'Archmage'],
  Mythic: ['Transcendent', 'Primordial', 'Celestial Doom'],
};

const SPECIAL_EFFECTS = [
  { id: 'arcane_split', description: 'Arcane Bolt splits into +2 extra bolts on cast' },
  { id: 'lightning_extra', description: 'Lightning Chain arcs to +2 additional targets' },
  { id: 'frost_ground', description: 'Frost Nova leaves chilling frost ground for 4s' },
  { id: 'crit_boom', description: 'Critical hits trigger a secondary Arcane shockwave' },
  { id: 'fire_linger', description: 'Fire spells scorch enemies for extra burn damage' },
];

const STAT_POOL: Array<{ stat: keyof PlayerStats; base: number }> = [
  { stat: 'spellDamage', base: 8 },
  { stat: 'maxHp', base: 35 },
  { stat: 'maxMana', base: 18 },
  { stat: 'manaRegen', base: 2.2 },
  { stat: 'critChance', base: 3 },
  { stat: 'critDamage', base: 12 },
  { stat: 'attackSpeed', base: 5 },
  { stat: 'cooldownReduction', base: 4 },
  { stat: 'aoeDamage', base: 8 },
  { stat: 'lifesteal', base: 2.5 },
  { stat: 'elementalDamage', base: 8 },
  { stat: 'bossDamage', base: 9 },
  { stat: 'armor', base: 6 },
];

let itemCounter = 1;

export function rollRarity(luckBonus = 0, forcedMin?: Rarity): Rarity {
  const order: Rarity[] = ['Common', 'Uncommon', 'Rare', 'Epic', 'Legendary', 'Mythic'];
  const minIdx = forcedMin ? order.indexOf(forcedMin) : 0;
  const r = Math.random() * 100 - luckBonus;
  let idx = 0;
  if (r < 2) idx = 5;
  else if (r < 9) idx = 4;
  else if (r < 24) idx = 3;
  else if (r < 48) idx = 2;
  else if (r < 76) idx = 1;
  else idx = 0;
  return order[Math.max(minIdx, idx)];
}

export function generateItem(level: number, forcedRarity?: Rarity, forcedSlot?: EquipSlot): GameItem {
  const slots: EquipSlot[] = ['staff', 'armor', 'ring', 'necklace', 'gloves', 'cloak', 'talisman'];
  const slot = forcedSlot ?? slots[Math.floor(Math.random() * slots.length)];
  const rarity = forcedRarity ?? rollRarity(level * 0.6);
  const mult = RARITY_MULTIPLIER[rarity] * (1 + (level - 1) * 0.16);

  const statCount =
    rarity === 'Common'
      ? 1
      : rarity === 'Uncommon'
      ? 2
      : rarity === 'Rare'
      ? 2
      : rarity === 'Epic'
      ? 3
      : rarity === 'Legendary'
      ? 4
      : 5;

  const chosenIndices = new Set<number>();
  if (slot === 'staff') chosenIndices.add(0);
  if (slot === 'armor') chosenIndices.add(1);
  while (chosenIndices.size < statCount) {
    chosenIndices.add(Math.floor(Math.random() * STAT_POOL.length));
  }

  const modifiers: ItemModifier[] = [];
  for (const idx of chosenIndices) {
    const entry = STAT_POOL[idx];
    const variance = 0.85 + Math.random() * 0.35;
    const val = Math.max(1, Math.round(entry.base * mult * variance));
    modifiers.push({ stat: entry.stat, value: val });
  }

  const prefixList = PREFIXES[rarity];
  const baseList = SLOT_BASE_NAMES[slot];
  const name = `${prefixList[Math.floor(Math.random() * prefixList.length)]} ${
    baseList[Math.floor(Math.random() * baseList.length)]
  }`;

  const specialEffect =
    rarity === 'Legendary' || rarity === 'Mythic'
      ? SPECIAL_EFFECTS[Math.floor(Math.random() * SPECIAL_EFFECTS.length)]
      : undefined;

  return {
    id: `item_${Date.now()}_${itemCounter++}`,
    name,
    slot,
    rarity,
    levelReq: Math.max(1, level - 1),
    colorHex: RARITY_COLORS[rarity],
    modifiers,
    specialEffect,
    isLegendarySkin: rarity === 'Legendary' || rarity === 'Mythic',
  };
}

export function createStarterItems(): Partial<Record<EquipSlot, GameItem>> {
  return {
    staff: {
      id: 'starter_staff',
      name: 'Initiate Dusk Staff',
      slot: 'staff',
      rarity: 'Uncommon',
      levelReq: 1,
      colorHex: RARITY_COLORS.Uncommon,
      modifiers: [
        { stat: 'spellDamage', value: 12 },
        { stat: 'manaRegen', value: 3 },
      ],
    },
    armor: {
      id: 'starter_armor',
      name: 'Void-Woven Dark Vestments',
      slot: 'armor',
      rarity: 'Uncommon',
      levelReq: 1,
      colorHex: RARITY_COLORS.Uncommon,
      modifiers: [
        { stat: 'maxHp', value: 50 },
        { stat: 'armor', value: 8 },
      ],
    },
    cloak: {
      id: 'starter_cloak',
      name: 'Shadowmage Cloak',
      slot: 'cloak',
      rarity: 'Common',
      levelReq: 1,
      colorHex: RARITY_COLORS.Common,
      modifiers: [{ stat: 'moveSpeed', value: 5 }],
    },
  };
}
