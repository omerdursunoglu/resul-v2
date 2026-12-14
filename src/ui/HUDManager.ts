import * as THREE from 'three';
import { BIOMES, STRUCTURE_DEFS } from '../data/enemies';
import { RARITY_COLORS } from '../data/items';
import { SPELLS } from '../data/spells';
import { EnemyEntity } from '../entities/EnemyEntity';
import { DefenseStructures } from '../systems/DefenseStructures';
import { ProgressionSystem } from '../systems/ProgressionSystem';
import {
  BiomeId,
  EquipSlot,
  RoguelikeUpgrade,
  SkillTreeBranch,
  SpellId,
  StructureType,
} from '../types/game';

export type ActiveModal = 'none' | 'inventory' | 'skills' | 'build' | 'world' | 'roguelike' | 'gameover';

export interface HUDActions {
  onStartGame: () => void;
  onCastSpell: (id: SpellId) => void;
  onStartNextWave: () => void;
  onHealCore: () => void;
  onUpgradeCore: () => void;
  onEquipItem: (itemId: string) => void;
  onSalvageItem: (itemId: string) => void;
  onUpgradeSkill: (nodeId: string) => void;
  onPickRoguelike: (upgrade: RoguelikeUpgrade) => void;
  onBuildStructure: (type: StructureType) => void;
  onUpgradeStructure: (id: string) => void;
  onTeleportBiome: (biomeId: BiomeId | 'sanctuary') => void;
  onToggleMute: () => void;
  onRestartGame: () => void;
}

export class HUDManager {
  private hudLayer: HTMLElement;
  private damageLayer: HTMLElement;
  private actions: HUDActions;

  public started = false;
  public activeModal: ActiveModal = 'none';
  public roguelikeChoices: RoguelikeUpgrade[] = [];

  private toasts: { text: string; color: string; ttl: number }[] = [];
  private bossBannerTimer = 0;
  private bossBannerTitle = '';
  private bossBannerSub = '';

  // Cached DOM references for fast per-frame updates
  private minimapCtx: CanvasRenderingContext2D | null = null;
  private modalContainer: HTMLElement | null = null;
  private toastContainer: HTMLElement | null = null;
  private bannerContainer: HTMLElement | null = null;
  private lastProg: ProgressionSystem | null = null;
  private lastStructures: DefenseStructures | null = null;

  constructor(actions: HUDActions) {
    this.hudLayer = document.getElementById('hud-layer')!;
    this.damageLayer = document.getElementById('damage-layer')!;
    this.actions = actions;
    this.renderTitleScreen();
  }

  public renderTitleScreen(): void {
    this.started = false;
    this.hudLayer.innerHTML = `
      <div class="title-screen">
        <h1 class="fantasy-title">RESUL: RISE OF THE DARKNESS</h1>
        <div class="title-sub">AAA 3D Dark Fantasy Action MMORPG</div>
        <p class="title-lore">
          The Shadow Realms have shattered the seals of Sanctuary. Step forth as <strong>RESUL</strong>,
          Arcane Warlock of the Citadel. Defend the <strong>Sanctuary Core</strong> against relentless waves,
          towering Dragons, and Abyssal Bosses — or venture into the six cursed realms to forge legendary power.
        </p>
        <div class="controls-grid">
          <div class="ctrl-chip"><strong>WASD / Arrows</strong><br/>Move Resul</div>
          <div class="ctrl-chip"><strong>Right Drag / Mouse</strong><br/>Orbit Camera</div>
          <div class="ctrl-chip"><strong>LMB / 1–9, 0, R</strong><br/>Cast 11 Spells</div>
          <div class="ctrl-chip"><strong>Shift</strong> Dodge Roll</div>
          <div class="ctrl-chip"><strong>Space</strong> Jump</div>
          <div class="ctrl-chip"><strong>I / K / B / M</strong><br/>Gear · Skills · Build · Map</div>
        </div>
        <button id="btn-enter-world" class="btn-primary">ENTER SANCTUARY</button>
      </div>
    `;
    document.getElementById('btn-enter-world')?.addEventListener('click', () => {
      this.started = true;
      this.buildMainHUD();
      this.actions.onStartGame();
    });
  }

  public buildMainHUD(): void {
    this.hudLayer.innerHTML = `
      <!-- Top Left: Resul Frame -->
      <div class="player-frame">
        <div class="player-head">
          <div>
            <div class="fantasy-title" style="font-size:15px;font-weight:900;color:#fde047;">RESUL</div>
            <div id="hud-tier-title" style="font-size:10px;color:#c084fc;">Dark Mage Initiate</div>
          </div>
          <div id="hud-level" class="lvl-pill">LVL 1</div>
        </div>

        <div class="stat-bar-row">
          <div class="bar-label"><span>Health</span><span id="hud-hp-txt">300 / 300</span></div>
          <div class="bar-track"><div id="hud-hp-fill" class="bar-fill hp-fill" style="width:100%"></div></div>
        </div>

        <div class="stat-bar-row">
          <div class="bar-label"><span>Mana</span><span id="hud-mana-txt">150 / 150</span></div>
          <div class="bar-track"><div id="hud-mana-fill" class="bar-fill mana-fill" style="width:100%"></div></div>
        </div>

        <div class="stat-bar-row">
          <div class="bar-label"><span>Experience</span><span id="hud-xp-txt">0 / 120</span></div>
          <div class="bar-track" style="height:8px;"><div id="hud-xp-fill" class="bar-fill xp-fill" style="width:0%"></div></div>
        </div>

        <div class="materials-row" id="hud-materials">
          <span>✨ 110</span>
          <span>🪨 8</span>
          <span>💎 4</span>
          <span>🐉 0</span>
        </div>
      </div>

      <!-- Top Center: Sanctuary Core & Boss Bar -->
      <div class="top-hud">
        <div class="core-panel">
          <div class="core-header">
            <span class="fantasy-title" style="color:#7dd3fc;font-weight:700;">SANCTUARY CORE (T<span id="hud-core-lvl">1</span>)</span>
            <span id="hud-wave-txt" class="wave-badge">WAVE 0 — PREPARING</span>
          </div>
          <div class="bar-track">
            <div id="hud-core-fill" class="bar-fill core-fill" style="width:100%"></div>
          </div>
          <div style="display:flex;justify-content:space-between;align-items:center;margin-top:6px;font-size:11px;">
            <span id="hud-core-hp">2500 / 2500 HP · Kills: 0</span>
            <div style="display:flex;gap:5px;">
              <button class="btn-sm" id="btn-heal-core" title="30 Essence">Heal Core</button>
              <button class="btn-sm" id="btn-upg-core" title="80 Essence + 2 Crystals">Upgrade</button>
              <button class="btn-sm" id="btn-next-wave">Next Wave</button>
            </div>
          </div>
        </div>

        <div id="hud-boss-wrap" class="boss-bar-wrap" style="display:none;">
          <div class="boss-title-row">
            <strong id="hud-boss-name" class="fantasy-title">BOSS</strong>
            <span id="hud-boss-phase">Phase 1 · 2500 / 2500</span>
          </div>
          <div class="bar-track"><div id="hud-boss-fill" class="bar-fill boss-fill" style="width:100%"></div></div>
        </div>
      </div>

      <!-- Top Right: Minimap & Menu Buttons -->
      <div class="minimap-wrap">
        <div class="minimap-box">
          <canvas id="minimap-canvas" width="144" height="144"></canvas>
          <div id="hud-biome-name" class="biome-tag">Sanctuary Citadel</div>
        </div>
        <div class="quick-actions">
          <button class="btn-sm" id="btn-open-inv">Gear (I)</button>
          <button class="btn-sm" id="btn-open-skills">Skills (K)</button>
          <button class="btn-sm" id="btn-open-build">Fortress (B)</button>
          <button class="btn-sm" id="btn-open-world">Realms (M)</button>
          <button class="btn-sm" id="btn-mute-audio">🔊</button>
        </div>
      </div>

      <!-- Bottom Center: 11 Spells Hotbar -->
      <div class="hotbar-wrap" id="hud-hotbar"></div>

      <!-- Bottom Left: Loot & Quest Toasts -->
      <div class="toast-feed" id="hud-toasts"></div>

      <!-- Boss Cinematic Banner -->
      <div id="hud-boss-banner" class="boss-banner" style="display:none;"></div>

      <!-- Modal Mount -->
      <div id="hud-modal-mount"></div>
    `;

    const mm = document.getElementById('minimap-canvas') as HTMLCanvasElement | null;
    this.minimapCtx = mm ? mm.getContext('2d') : null;
    this.modalContainer = document.getElementById('hud-modal-mount');
    this.toastContainer = document.getElementById('hud-toasts');
    this.bannerContainer = document.getElementById('hud-boss-banner');

    // Render 11 spell slots
    const hotbar = document.getElementById('hud-hotbar')!;
    hotbar.innerHTML = SPELLS.map(
      (s) => `
      <div class="spell-slot ${s.isUltimate ? 'ultimate' : ''}" id="slot-${s.id}" title="${s.name} (${s.trName}): ${s.description}">
        <span class="spell-key">${s.keyLabel}</span>
        <div class="spell-orb" style="background:radial-gradient(circle, #fff, ${s.color});box-shadow:0 0 10px ${s.color};"></div>
        <div class="spell-name-mini">${s.name}</div>
        <span class="spell-mana">${s.manaCost}</span>
        <div class="cd-overlay" id="cd-${s.id}" style="display:none;"></div>
      </div>
    `,
    ).join('');

    SPELLS.forEach((s) => {
      document.getElementById(`slot-${s.id}`)?.addEventListener('click', () => {
        this.actions.onCastSpell(s.id);
      });
    });

    document.getElementById('btn-heal-core')?.addEventListener('click', () => this.actions.onHealCore());
    document.getElementById('btn-upg-core')?.addEventListener('click', () => this.actions.onUpgradeCore());
    document.getElementById('btn-next-wave')?.addEventListener('click', () => this.actions.onStartNextWave());
    document.getElementById('btn-open-inv')?.addEventListener('click', () => this.toggleModal('inventory'));
    document.getElementById('btn-open-skills')?.addEventListener('click', () => this.toggleModal('skills'));
    document.getElementById('btn-open-build')?.addEventListener('click', () => this.toggleModal('build'));
    document.getElementById('btn-open-world')?.addEventListener('click', () => this.toggleModal('world'));
    document.getElementById('btn-mute-audio')?.addEventListener('click', () => this.actions.onToggleMute());
  }

  public addToast(text: string, color = '#a855f7'): void {
    this.toasts.unshift({ text, color, ttl: 4.5 });
    if (this.toasts.length > 5) this.toasts.pop();
    this.renderToasts();
  }

  public showBossBanner(title: string, sub: string): void {
    this.bossBannerTitle = title;
    this.bossBannerSub = sub;
    this.bossBannerTimer = 4.0;
    if (this.bannerContainer) {
      this.bannerContainer.style.display = 'block';
      this.bannerContainer.innerHTML = `
        <h2>${this.bossBannerTitle}</h2>
        <div style="color:#fca5a5;font-size:13px;letter-spacing:0.15em;margin-top:4px;">${this.bossBannerSub}</div>
      `;
    }
  }

  public spawnDamageNumber(
    worldPos: THREE.Vector3,
    camera: THREE.PerspectiveCamera,
    text: string,
    kind: 'normal' | 'crit' | 'heal' | 'player-hit' = 'normal',
  ): void {
    const v = worldPos.clone().project(camera);
    if (v.z > 1) return;
    const x = (v.x * 0.5 + 0.5) * window.innerWidth;
    const y = (-v.y * 0.5 + 0.5) * window.innerHeight;
    const el = document.createElement('div');
    el.className = `dmg-num ${kind}`;
    el.style.left = `${x + (Math.random() - 0.5) * 24}px`;
    el.style.top = `${y - 14}px`;
    el.textContent = text;
    this.damageLayer.appendChild(el);
    window.setTimeout(() => el.remove(), 860);
  }

  public toggleModal(
    modal: ActiveModal,
    prog?: ProgressionSystem,
    structures?: DefenseStructures,
  ): void {
    if (this.activeModal === 'roguelike' || this.activeModal === 'gameover') return;
    this.activeModal = this.activeModal === modal ? 'none' : modal;
    const p = prog ?? this.lastProg;
    const s = structures ?? this.lastStructures;
    if (p && s && this.activeModal !== 'none') {
      this.renderActiveModal(p, s);
    } else if (this.modalContainer && this.activeModal === 'none') {
      this.modalContainer.innerHTML = '';
    }
  }

  public openRoguelikeModal(choices: RoguelikeUpgrade[]): void {
    this.roguelikeChoices = choices;
    this.activeModal = 'roguelike';
    if (!this.modalContainer) return;

    this.modalContainer.innerHTML = `
      <div class="modal-backdrop">
        <div class="modal-panel" style="max-width:820px;">
          <div style="text-align:center;margin-bottom:16px;">
            <h2 class="fantasy-title" style="color:#fde047;font-size:24px;">LEVEL UP — CHOOSE YOUR ASCENSION</h2>
            <p style="font-size:13px;color:#cbd5e1;margin-top:4px;">Select one arcane blessing to empower Resul</p>
          </div>
          <div class="modal-grid-3">
            ${choices
              .map(
                (c, idx) => `
              <div class="roguelike-card" id="rl-pick-${idx}">
                <div style="font-size:11px;font-weight:700;color:${
                  c.rarity === 'Legendary' ? '#f59e0b' : c.rarity === 'Rare' ? '#38bdf8' : '#9ca3af'
                };text-transform:uppercase;margin-bottom:6px;">${c.rarity} · ${c.category === 'synergy' ? 'Synergy' : 'Attribute'}</div>
                <h3 class="fantasy-title" style="font-size:16px;color:#fef08a;margin-bottom:8px;">${c.title}</h3>
                <p style="font-size:13px;color:#e2e8f0;line-height:1.5;">${c.description}</p>
              </div>
            `,
              )
              .join('')}
          </div>
        </div>
      </div>
    `;

    choices.forEach((c, idx) => {
      document.getElementById(`rl-pick-${idx}`)?.addEventListener('click', () => {
        this.activeModal = 'none';
        if (this.modalContainer) this.modalContainer.innerHTML = '';
        this.actions.onPickRoguelike(c);
      });
    });
  }

  public openGameOverModal(wave: number, kills: number, level: number): void {
    this.activeModal = 'gameover';
    if (!this.modalContainer) return;
    this.modalContainer.innerHTML = `
      <div class="modal-backdrop">
        <div class="modal-panel" style="max-width:480px;text-align:center;">
          <h2 class="fantasy-title" style="color:#ef4444;font-size:28px;margin-bottom:10px;">SANCTUARY HAS FALLEN</h2>
          <p style="color:#cbd5e1;font-size:14px;margin-bottom:18px;">
            The Sanctuary Core shattered on <strong>Wave ${wave}</strong>.<br/>
            Resul reached <strong>Level ${level}</strong> and vanquished <strong>${kills}</strong> creatures of darkness.
          </p>
          <button class="btn-primary" id="btn-retry-game">RISE AGAIN</button>
        </div>
      </div>
    `;
    document.getElementById('btn-retry-game')?.addEventListener('click', () => {
      this.activeModal = 'none';
      if (this.modalContainer) this.modalContainer.innerHTML = '';
      this.actions.onRestartGame();
    });
  }

  public renderActiveModal(prog: ProgressionSystem, structures: DefenseStructures): void {
    if (!this.modalContainer) return;
    if (this.activeModal === 'none') {
      this.modalContainer.innerHTML = '';
      return;
    }
    if (this.activeModal === 'roguelike' || this.activeModal === 'gameover') return;

    const stats = prog.getComputedStats();

    if (this.activeModal === 'inventory') {
      const slots: EquipSlot[] = ['staff', 'armor', 'cloak', 'gloves', 'ring', 'necklace', 'talisman'];
      this.modalContainer.innerHTML = `
        <div class="modal-backdrop">
          <div class="modal-panel">
            <div class="modal-header">
              <h2 class="fantasy-title" style="color:#fde047;">RESUL — EQUIPMENT & ATTRIBUTES</h2>
              <button class="btn-sm" id="btn-close-modal">Close (Esc)</button>
            </div>
            <div class="modal-grid-2">
              <div class="card-box">
                <h3 class="fantasy-title" style="font-size:13px;color:#c084fc;margin-bottom:8px;">EQUIPPED GEAR</h3>
                ${slots
                  .map((slot) => {
                    const item = prog.equipped[slot];
                    return `
                    <div style="padding:6px 0;border-bottom:1px solid rgba(255,255,255,0.07);font-size:12px;">
                      <strong style="text-transform:uppercase;color:#94a3b8;">${slot}:</strong>
                      ${
                        item
                          ? `<span style="color:${item.colorHex};font-weight:700;">${item.name}</span>
                             <div style="font-size:11px;color:#cbd5e1;">${item.modifiers
                               .map((m) => `+${m.value} ${m.stat}`)
                               .join(', ')}${item.specialEffect ? ` · <span style="color:#fde047">${item.specialEffect.description}</span>` : ''}</div>`
                          : '<span style="color:#64748b;">Empty</span>'
                      }
                    </div>`;
                  })
                  .join('')}
                <h3 class="fantasy-title" style="font-size:13px;color:#c084fc;margin:12px 0 6px;">CHARACTER STATS</h3>
                <div class="stat-row"><span>Spell Damage</span><strong>${Math.round(stats.spellDamage)}</strong></div>
                <div class="stat-row"><span>Crit Chance / Dmg</span><strong>${Math.round(stats.critChance)}% / ${Math.round(stats.critDamage)}%</strong></div>
                <div class="stat-row"><span>Elemental / AoE</span><strong>+${Math.round(stats.elementalDamage)}% / +${Math.round(stats.aoeDamage)}%</strong></div>
                <div class="stat-row"><span>Boss Damage</span><strong>+${Math.round(stats.bossDamage)}%</strong></div>
                <div class="stat-row"><span>Lifesteal / Armor</span><strong>${Math.round(stats.lifesteal)}% / ${Math.round(stats.armor)}</strong></div>
                <div class="stat-row"><span>Cast Speed / CDR</span><strong>+${Math.round(stats.attackSpeed)}% / ${Math.round(stats.cooldownReduction)}%</strong></div>
              </div>

              <div class="card-box">
                <h3 class="fantasy-title" style="font-size:13px;color:#c084fc;margin-bottom:8px;">INVENTORY (${prog.inventory.length})</h3>
                ${
                  prog.inventory.length === 0
                    ? '<p style="font-size:12px;color:#64748b;">Defeat enemies, dragons, and bosses to find rare gear.</p>'
                    : prog.inventory
                        .map(
                          (item) => `
                    <div style="background:rgba(255,255,255,0.03);padding:8px;border-radius:6px;margin-bottom:8px;border-left:3px solid ${item.colorHex};">
                      <div style="display:flex;justify-content:space-between;align-items:center;">
                        <strong style="color:${item.colorHex};font-size:12px;">${item.name}</strong>
                        <span style="font-size:10px;color:#94a3b8;text-transform:uppercase;">${item.rarity} ${item.slot}</span>
                      </div>
                      <div style="font-size:11px;color:#cbd5e1;margin:4px 0;">
                        ${item.modifiers.map((m) => `+${m.value} ${m.stat}`).join(' · ')}
                        ${item.specialEffect ? `<br/><span style="color:#fde047;">★ ${item.specialEffect.description}</span>` : ''}
                      </div>
                      <div style="display:flex;gap:6px;">
                        <button class="btn-sm eq-btn" data-id="${item.id}">Equip</button>
                        <button class="btn-sm sal-btn" data-id="${item.id}">Salvage</button>
                      </div>
                    </div>
                  `,
                        )
                        .join('')
                }
              </div>
            </div>
          </div>
        </div>
      `;

      document.querySelectorAll('.eq-btn').forEach((btn) =>
        btn.addEventListener('click', () => {
          this.actions.onEquipItem((btn as HTMLElement).dataset.id!);
          this.renderActiveModal(prog, structures);
        }),
      );
      document.querySelectorAll('.sal-btn').forEach((btn) =>
        btn.addEventListener('click', () => {
          this.actions.onSalvageItem((btn as HTMLElement).dataset.id!);
          this.renderActiveModal(prog, structures);
        }),
      );
    } else if (this.activeModal === 'skills') {
      const branches: SkillTreeBranch[] = ['ARCANE', 'ELEMENTAL', 'SHADOW'];
      this.modalContainer.innerHTML = `
        <div class="modal-backdrop">
          <div class="modal-panel">
            <div class="modal-header">
              <div>
                <h2 class="fantasy-title" style="color:#fde047;">SKILL TREES</h2>
                <div style="font-size:12px;color:#c084fc;">Available Skill Points: <strong>${prog.skillPoints}</strong></div>
              </div>
              <button class="btn-sm" id="btn-close-modal">Close (Esc)</button>
            </div>
            <div class="modal-grid-3">
              ${branches
                .map((br) => {
                  const nodes = prog.skillTree.filter((n) => n.branch === br);
                  return `
                  <div class="card-box">
                    <h3 class="fantasy-title" style="text-align:center;color:${
                      br === 'ARCANE' ? '#c084fc' : br === 'ELEMENTAL' ? '#fb923c' : '#f43f5e'
                    };margin-bottom:10px;">${br}</h3>
                    ${nodes
                      .map((n) => {
                        const pre = n.prereqId ? prog.skillTree.find((x) => x.id === n.prereqId) : null;
                        const unlocked = !pre || pre.currentRank > 0;
                        const canBuy = unlocked && prog.skillPoints > 0 && n.currentRank < n.maxRank;
                        return `
                        <div style="background:rgba(255,255,255,0.04);padding:8px;border-radius:6px;margin-bottom:8px;opacity:${unlocked ? 1 : 0.45};">
                          <div style="display:flex;justify-content:space-between;font-size:12px;font-weight:700;">
                            <span>${n.name}</span>
                            <span style="color:#fde047;">${n.currentRank}/${n.maxRank}</span>
                          </div>
                          <p style="font-size:11px;color:#cbd5e1;margin:4px 0 6px;">${n.description}</p>
                          <button class="btn-sm sk-btn" data-id="${n.id}" ${canBuy ? '' : 'disabled'}>
                            ${n.currentRank >= n.maxRank ? 'MAXED' : 'Upgrade (1 SP)'}
                          </button>
                        </div>
                      `;
                      })
                      .join('')}
                  </div>
                `;
                })
                .join('')}
            </div>
          </div>
        </div>
      `;

      document.querySelectorAll('.sk-btn').forEach((btn) =>
        btn.addEventListener('click', () => {
          this.actions.onUpgradeSkill((btn as HTMLElement).dataset.id!);
          this.renderActiveModal(prog, structures);
        }),
      );
    } else if (this.activeModal === 'build') {
      this.modalContainer.innerHTML = `
        <div class="modal-backdrop">
          <div class="modal-panel">
            <div class="modal-header">
              <div>
                <h2 class="fantasy-title" style="color:#fde047;">SANCTUARY FORTRESS CONSTRUCTION</h2>
                <div style="font-size:12px;color:#cbd5e1;">
                  Essence: <strong>${prog.materials.essence}</strong> · Dark Stone: <strong>${prog.materials.darkStone}</strong> · Crystals: <strong>${prog.materials.arcaneCrystal}</strong>
                </div>
              </div>
              <button class="btn-sm" id="btn-close-modal">Close (Esc)</button>
            </div>
            <div class="modal-grid-3" style="margin-bottom:14px;">
              ${STRUCTURE_DEFS.map((sd) => {
                const canAfford =
                  prog.materials.essence >= sd.essenceCost &&
                  prog.materials.darkStone >= sd.stoneCost &&
                  prog.materials.arcaneCrystal >= sd.crystalCost;
                return `
                  <div class="card-box">
                    <h4 class="fantasy-title" style="font-size:13px;color:#fde047;">${sd.name}</h4>
                    <p style="font-size:11px;color:#cbd5e1;margin:6px 0;">${sd.description}</p>
                    <div style="font-size:11px;color:#94a3b8;margin-bottom:8px;">
                      Cost: ✨${sd.essenceCost} · 🪨${sd.stoneCost} · 💎${sd.crystalCost}
                    </div>
                    <button class="btn-sm bld-btn" data-type="${sd.type}" ${canAfford ? '' : 'disabled'}>Build Tower</button>
                  </div>
                `;
              }).join('')}
            </div>
            <div class="card-box">
              <h4 class="fantasy-title" style="font-size:13px;color:#c084fc;margin-bottom:8px;">ACTIVE STRUCTURES (${structures.structures.length})</h4>
              ${
                structures.structures.length === 0
                  ? '<p style="font-size:12px;color:#64748b;">No structures built yet.</p>'
                  : structures.structures
                      .map((st) => {
                        const upgCost = st.level * 50;
                        const canUpg = st.level < st.def.maxLevel && prog.materials.essence >= upgCost;
                        return `
                      <div style="display:flex;justify-content:space-between;align-items:center;padding:6px 0;border-bottom:1px solid rgba(255,255,255,0.06);font-size:12px;">
                        <span><strong>${st.def.name}</strong> (Tier ${st.level}/${st.def.maxLevel})</span>
                        <button class="btn-sm upg-st-btn" data-id="${st.id}" ${canUpg ? '' : 'disabled'}>
                          ${st.level >= st.def.maxLevel ? 'MAX TIER' : `Upgrade (✨${upgCost})`}
                        </button>
                      </div>`;
                      })
                      .join('')
              }
            </div>
          </div>
        </div>
      `;

      document.querySelectorAll('.bld-btn').forEach((btn) =>
        btn.addEventListener('click', () => {
          this.actions.onBuildStructure((btn as HTMLElement).dataset.type as StructureType);
          this.renderActiveModal(prog, structures);
        }),
      );
      document.querySelectorAll('.upg-st-btn').forEach((btn) =>
        btn.addEventListener('click', () => {
          this.actions.onUpgradeStructure((btn as HTMLElement).dataset.id!);
          this.renderActiveModal(prog, structures);
        }),
      );
    } else if (this.activeModal === 'world') {
      this.modalContainer.innerHTML = `
        <div class="modal-backdrop">
          <div class="modal-panel">
            <div class="modal-header">
              <h2 class="fantasy-title" style="color:#fde047;">WORLD REALMS & QUESTS</h2>
              <button class="btn-sm" id="btn-close-modal">Close (Esc)</button>
            </div>
            <div style="margin-bottom:14px;">
              <button class="btn-sm tp-btn" data-biome="sanctuary">Fast Travel: Sanctuary Core (Center)</button>
            </div>
            <div class="modal-grid-3" style="margin-bottom:16px;">
              ${BIOMES.map(
                (b) => `
                <div class="card-box">
                  <h4 class="fantasy-title" style="font-size:13px;color:#fde047;">${b.name}</h4>
                  <div style="font-size:10px;color:#c084fc;margin-bottom:4px;">${b.trName}</div>
                  <p style="font-size:11px;color:#cbd5e1;margin-bottom:8px;">${b.description}</p>
                  <button class="btn-sm tp-btn" data-biome="${b.id}">Teleport to Region</button>
                </div>
              `,
              ).join('')}
            </div>
            <div class="card-box">
              <h4 class="fantasy-title" style="font-size:13px;color:#c084fc;margin-bottom:8px;">ACTIVE QUESTS</h4>
              ${prog.quests
                .map(
                  (q) => `
                <div style="padding:6px 0;border-bottom:1px solid rgba(255,255,255,0.06);font-size:12px;">
                  <div style="display:flex;justify-content:space-between;">
                    <strong style="color:${q.completed ? '#4ade80' : '#f8fafc'};">${q.title}</strong>
                    <span>${q.current}/${q.target} ${q.completed ? '✓' : ''}</span>
                  </div>
                  <div style="font-size:11px;color:#94a3b8;">${q.description} · Reward: ${q.rewardText}</div>
                </div>
              `,
                )
                .join('')}
            </div>
          </div>
        </div>
      `;

      document.querySelectorAll('.tp-btn').forEach((btn) =>
        btn.addEventListener('click', () => {
          this.actions.onTeleportBiome((btn as HTMLElement).dataset.biome as BiomeId | 'sanctuary');
          this.activeModal = 'none';
          if (this.modalContainer) this.modalContainer.innerHTML = '';
        }),
      );
    }

    document.getElementById('btn-close-modal')?.addEventListener('click', () => {
      this.activeModal = 'none';
      if (this.modalContainer) this.modalContainer.innerHTML = '';
    });
  }

  public update(
    dt: number,
    prog: ProgressionSystem,
    coreHp: number,
    coreMaxHp: number,
    coreLevel: number,
    wave: number,
    waveActive: boolean,
    intermissionTimer: number,
    biomeLabel: string,
    playerPos: THREE.Vector3,
    playerYaw: number,
    enemies: EnemyEntity[],
    structures: DefenseStructures,
    getCooldown: (id: SpellId) => number,
    isMuted: boolean,
  ): void {
    if (!this.started) return;
    this.lastProg = prog;
    this.lastStructures = structures;

    const stats = prog.getComputedStats();

    // Update top-left player bars
    const setTxt = (id: string, val: string) => {
      const el = document.getElementById(id);
      if (el) el.textContent = val;
    };
    const setW = (id: string, pct: number) => {
      const el = document.getElementById(id);
      if (el) el.style.width = `${Math.max(0, Math.min(100, pct))}%`;
    };

    const tierTitle =
      prog.level >= 10
        ? 'Godslayer Archmage'
        : prog.level >= 5
        ? 'Runemagus Ascendant'
        : 'Dark Mage Initiate';
    setTxt('hud-tier-title', tierTitle);
    setTxt('hud-level', `LVL ${prog.level}`);
    setTxt('hud-hp-txt', `${Math.ceil(prog.hp)} / ${Math.round(stats.maxHp)}`);
    setW('hud-hp-fill', (prog.hp / stats.maxHp) * 100);
    setTxt('hud-mana-txt', `${Math.floor(prog.mana)} / ${Math.round(stats.maxMana)}`);
    setW('hud-mana-fill', (prog.mana / stats.maxMana) * 100);
    setTxt('hud-xp-txt', `${prog.xp} / ${prog.xpToNext}`);
    setW('hud-xp-fill', (prog.xp / prog.xpToNext) * 100);

    const matEl = document.getElementById('hud-materials');
    if (matEl) {
      matEl.innerHTML = `
        <span>✨ ${prog.materials.essence}</span>
        <span>🪨 ${prog.materials.darkStone}</span>
        <span>💎 ${prog.materials.arcaneCrystal}</span>
        <span>🐉 ${prog.materials.dragonScale}</span>
      `;
    }

    // Core & Wave HUD
    setTxt('hud-core-lvl', `${coreLevel}`);
    setW('hud-core-fill', (coreHp / coreMaxHp) * 100);
    setTxt('hud-core-hp', `${Math.ceil(coreHp)} / ${coreMaxHp} HP · Kills: ${prog.kills}`);
    setTxt(
      'hud-wave-txt',
      waveActive
        ? `WAVE ${wave} — UNDER SIEGE`
        : `WAVE ${wave} CLEARED · NEXT IN ${Math.ceil(intermissionTimer)}s`,
    );

    setTxt('hud-biome-name', biomeLabel);

    const muteBtn = document.getElementById('btn-mute-audio');
    if (muteBtn) muteBtn.textContent = isMuted ? '🔇' : '🔊';

    // Boss HP Bar
    const activeBoss = enemies.find(
      (e) => !e.isDead && (e.def.tier === 'boss' || e.def.tier === 'miniboss' || e.def.isDragon),
    );
    const bossWrap = document.getElementById('hud-boss-wrap');
    if (bossWrap) {
      if (activeBoss) {
        bossWrap.style.display = 'block';
        setTxt('hud-boss-name', activeBoss.def.name);
        setTxt(
          'hud-boss-phase',
          `Phase ${activeBoss.bossPhase} · ${Math.ceil(activeBoss.hp)} / ${activeBoss.maxHp}`,
        );
        setW('hud-boss-fill', (activeBoss.hp / activeBoss.maxHp) * 100);
      } else {
        bossWrap.style.display = 'none';
      }
    }

    // Hotbar Cooldowns & Locks
    for (const s of SPELLS) {
      const slot = document.getElementById(`slot-${s.id}`);
      const cdEl = document.getElementById(`cd-${s.id}`);
      if (slot) {
        slot.classList.toggle('locked', prog.level < s.unlockLevel);
      }
      if (cdEl) {
        const cd = getCooldown(s.id);
        if (cd > 0.05) {
          cdEl.style.display = 'flex';
          cdEl.textContent = cd.toFixed(1);
        } else {
          cdEl.style.display = 'none';
        }
      }
    }

    // Minimap Rendering
    this.drawMinimap(playerPos, playerYaw, enemies, structures);

    // Toasts TTL
    if (this.toasts.length > 0) {
      let dirty = false;
      for (let i = this.toasts.length - 1; i >= 0; i--) {
        this.toasts[i].ttl -= dt;
        if (this.toasts[i].ttl <= 0) {
          this.toasts.splice(i, 1);
          dirty = true;
        }
      }
      if (dirty) this.renderToasts();
    }

    // Boss Banner TTL
    if (this.bossBannerTimer > 0) {
      this.bossBannerTimer -= dt;
      if (this.bossBannerTimer <= 0 && this.bannerContainer) {
        this.bannerContainer.style.display = 'none';
      }
    }
  }

  private renderToasts(): void {
    if (!this.toastContainer) return;
    this.toastContainer.innerHTML = this.toasts
      .map(
        (t) =>
          `<div class="toast-item" style="border-left-color:${t.color};color:${
            t.color === RARITY_COLORS.Legendary || t.color === RARITY_COLORS.Mythic ? t.color : '#f3efe6'
          };">${t.text}</div>`,
      )
      .join('');
  }

  private drawMinimap(
    playerPos: THREE.Vector3,
    playerYaw: number,
    enemies: EnemyEntity[],
    structures: DefenseStructures,
  ): void {
    const ctx = this.minimapCtx;
    if (!ctx) return;
    const w = 144;
    const cx = w / 2;
    const cy = w / 2;
    const scale = 0.4; // maps ~175m world radius into 70px radius

    ctx.clearRect(0, 0, w, w);
    ctx.fillStyle = '#090714';
    ctx.beginPath();
    ctx.arc(cx, cy, cx - 1, 0, Math.PI * 2);
    ctx.fill();

    // Biome Sectors
    for (const b of BIOMES) {
      const rad = (b.angleDeg * Math.PI) / 180;
      const bx = cx + Math.cos(rad) * b.distance * scale;
      const by = cy + Math.sin(rad) * b.distance * scale;
      ctx.fillStyle = `#${b.accentColor.toString(16).padStart(6, '0')}44`;
      ctx.beginPath();
      ctx.arc(bx, by, 14, 0, Math.PI * 2);
      ctx.fill();
    }

    // Sanctuary ring & Core
    ctx.strokeStyle = 'rgba(168, 85, 247, 0.55)';
    ctx.lineWidth = 1.2;
    ctx.beginPath();
    ctx.arc(cx, cy, 34 * scale, 0, Math.PI * 2);
    ctx.stroke();

    ctx.fillStyle = '#38bdf8';
    ctx.beginPath();
    ctx.arc(cx, cy, 3.5, 0, Math.PI * 2);
    ctx.fill();

    // Defense structures
    ctx.fillStyle = '#facc15';
    for (const st of structures.structures) {
      ctx.fillRect(cx + st.position.x * scale - 1.5, cy + st.position.z * scale - 1.5, 3, 3);
    }

    // Enemies
    for (const e of enemies) {
      if (e.isDead) continue;
      const ex = cx + e.position.x * scale;
      const ey = cy + e.position.z * scale;
      if (Math.hypot(ex - cx, ey - cy) > cx - 3) continue;
      const isBoss = e.def.tier === 'boss' || e.def.isDragon;
      ctx.fillStyle = isBoss ? '#f97316' : e.isWaveRaider ? '#ef4444' : '#94a3b8';
      ctx.beginPath();
      ctx.arc(ex, ey, isBoss ? 3.4 : 1.8, 0, Math.PI * 2);
      ctx.fill();
    }

    // Resul Marker
    const px = cx + playerPos.x * scale;
    const py = cy + playerPos.z * scale;
    ctx.fillStyle = '#fde047';
    ctx.beginPath();
    ctx.arc(px, py, 3.2, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = '#fde047';
    ctx.beginPath();
    ctx.moveTo(px, py);
    ctx.lineTo(px + Math.sin(playerYaw) * 7, py + Math.cos(playerYaw) * 7);
    ctx.stroke();
  }
}
