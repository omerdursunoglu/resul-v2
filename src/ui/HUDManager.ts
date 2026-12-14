import * as THREE from 'three';
import { BIOMES, STRUCTURE_DEFS } from '../data/enemies';
import { RARITY_COLORS } from '../data/items';
import { SPELLS } from '../data/spells';
import { GraphicsQuality } from '../engine/SceneManager';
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

export type ActiveModal =
  | 'none'
  | 'inventory'
  | 'skills'
  | 'quests'
  | 'build'
  | 'world'
  | 'settings'
  | 'roguelike'
  | 'gameover';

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
  onSetVolume: (vol: number) => void;
  onSetQuality: (q: GraphicsQuality) => void;
  onRestartGame: () => void;
  onUiClick?: () => void;
}

const SLOT_LABELS_TR: Record<EquipSlot, string> = {
  staff: 'Asa',
  armor: 'Zırh',
  cloak: 'Pelerin',
  gloves: 'Eldiven',
  ring: 'Yüzük',
  necklace: 'Kolye',
  talisman: 'Tılsım',
};

const RARITY_LABELS_TR: Record<string, string> = {
  Common: 'Sıradan',
  Uncommon: 'Nadir',
  Rare: 'Seyrek',
  Epic: 'Destansı',
  Legendary: 'Efsanevi',
  Mythic: 'Mitik',
};

const STAT_LABELS_TR: Record<string, string> = {
  spellDamage: 'Büyü Hasarı',
  maxHp: 'Maks. HP',
  maxMana: 'Maks. Mana',
  manaRegen: 'Mana Yenileme',
  critChance: 'Crit Şansı (%)',
  critDamage: 'Crit Hasarı (%)',
  attackSpeed: 'Atış Hızı (%)',
  moveSpeed: 'Hareket Hızı (%)',
  cooldownReduction: 'Cooldown Azaltma (%)',
  aoeDamage: 'AoE Hasarı (%)',
  lifesteal: 'Can Çalma (%)',
  elementalDamage: 'Element Hasarı (%)',
  bossDamage: 'Boss Hasarı (%)',
  armor: 'Zırh',
};

const HOTBAR_SHORT_NAMES: Record<SpellId, string> = {
  arcane_bolt: 'Arcane Ok',
  shadow_strike: 'Gölge',
  lightning_chain: 'Yıldırım',
  frost_nova: 'Buzul',
  flame_burst: 'Alev',
  meteor_rain: 'Meteor',
  black_hole: 'Kara Delik',
  dragons_wrath: 'Ejderha',
  apocalypse: 'Kıyamet',
  time_rift: 'Zaman',
  divine_annihilation: 'Yok Oluş',
};

function getSpellSvg(id: SpellId, color: string): string {
  switch (id) {
    case 'arcane_bolt':
      return `<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="${color}" stroke-width="2"><circle cx="12" cy="12" r="4" fill="${color}"/><path d="M12 2v4M12 18v4M2 12h4M18 12h4"/></svg>`;
    case 'shadow_strike':
      return `<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="${color}" stroke-width="2.2"><path d="M4 19C9 15 15 9 20 4c-2 6-5 11-11 15l-5 0z" fill="${color}" fill-opacity="0.45"/></svg>`;
    case 'lightning_chain':
      return `<svg viewBox="0 0 24 24" width="18" height="18" fill="${color}"><path d="M13 2L4 14h7l-1 8 10-12h-7l0-8z"/></svg>`;
    case 'frost_nova':
      return `<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="${color}" stroke-width="2"><path d="M12 2v20M2 12h20M5 5l14 14M19 5L5 19"/><circle cx="12" cy="12" r="3" fill="${color}"/></svg>`;
    case 'flame_burst':
      return `<svg viewBox="0 0 24 24" width="18" height="18" fill="${color}"><path d="M12 2c2 4 6 6 6 11a6 6 0 11-12 0c0-3 2-5 3-7 0 2 1 3 2 3 0-3 1-5 1-7z"/></svg>`;
    case 'meteor_rain':
      return `<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="${color}" stroke-width="2"><circle cx="9" cy="15" r="4.5" fill="${color}"/><path d="M12 12l8-8M14 6l4-4M18 10l4-4"/></svg>`;
    case 'black_hole':
      return `<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="${color}" stroke-width="2"><circle cx="12" cy="12" r="4" fill="#05020d" stroke="#c084fc"/><ellipse cx="12" cy="12" rx="9" ry="4" transform="rotate(-25 12 12)"/></svg>`;
    case 'dragons_wrath':
      return `<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="${color}" stroke-width="2"><path d="M3 16c4-1 7-4 9-10 3 2 6 2 9 0-1 6-5 11-11 12l-7-2z" fill="${color}" fill-opacity="0.5"/></svg>`;
    case 'apocalypse':
      return `<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="${color}" stroke-width="1.8"><circle cx="12" cy="12" r="9"/><polygon points="12,4 19,17 5,17" fill="${color}" fill-opacity="0.45"/></svg>`;
    case 'time_rift':
      return `<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="${color}" stroke-width="2"><circle cx="12" cy="12" r="8"/><path d="M12 7v5l3 3"/></svg>`;
    case 'divine_annihilation':
      return `<svg viewBox="0 0 24 24" width="18" height="18" fill="${color}"><path d="M12 1l2.8 7.2L22 11l-7.2 2.8L12 21l-2.8-7.2L2 11l7.2-2.8L12 1z"/></svg>`;
  }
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

  private minimapCtx: CanvasRenderingContext2D | null = null;
  private modalContainer: HTMLElement | null = null;
  private toastContainer: HTMLElement | null = null;
  private bannerContainer: HTMLElement | null = null;
  private lastProg: ProgressionSystem | null = null;
  private lastStructures: DefenseStructures | null = null;
  private currentQuality: GraphicsQuality = 'high';
  private currentVolume = 0.45;
  private assetsReady = false;

  constructor(actions: HUDActions) {
    this.hudLayer = document.getElementById('hud-layer')!;
    this.damageLayer = document.getElementById('damage-layer')!;
    this.actions = actions;
    this.renderTitleScreen();
  }

  public setLoadProgress(pct: number, ready: boolean): void {
    this.assetsReady = ready;
    const bar = document.getElementById('load-bar-fill');
    const txt = document.getElementById('load-bar-text');
    const btn = document.getElementById('btn-enter-world') as HTMLButtonElement | null;
    if (bar) {
      bar.style.transition = ready ? 'none' : 'width 0.12s ease';
      bar.style.width = `${ready ? 100 : pct}%`;
    }
    if (txt) {
      txt.textContent = ready ? '3D Modeller ve Dünya Hazır (%100)' : `3D Varlıklar Yükleniyor... %${pct}`;
    }
    if (btn) {
      btn.disabled = !ready;
      btn.textContent = ready ? 'SANCTUARY’YE GİRİŞ YAP' : 'YÜKLENİYOR...';
    }
  }

  public renderTitleScreen(): void {
    this.started = false;
    this.hudLayer.innerHTML = `
      <div class="title-screen">
        <h1 class="fantasy-title" lang="en">RESUL: RISE OF THE DARKNESS</h1>
        <div class="title-sub">3D KARANLIK FANTASTİK AKSİYON MMORPG</div>
        <p class="title-lore">
          Gölge Diyarları kadim mühürleri parçaladı. Kalenin karanlık büyücüsü <strong>RESUL</strong> olarak öne çık;
          <strong>Sanctuary Core</strong>’u dalga dalga gelen yaratıklara, dev <strong>Ancient Golden Dragon</strong>’a ve
          cehennem lordlarına karşı savun.
        </p>
        <div class="controls-grid">
          <div class="ctrl-chip"><strong>WASD / Oklar</strong><br/>Hareket &amp; Koşu</div>
          <div class="ctrl-chip"><strong>Sağ Tık Sürükle</strong><br/>Kamera Kontrolü</div>
          <div class="ctrl-chip"><strong>Sol Tık / 1–9, 0, R</strong><br/>11 Büyü Yeteneği</div>
          <div class="ctrl-chip"><strong>Shift</strong><br/>Dodge Taklası</div>
          <div class="ctrl-chip"><strong>Space</strong><br/>Zıplama</div>
          <div class="ctrl-chip"><strong>I / K / J / B / M / O</strong><br/>Envanter · Yetenek · Görev · Kale · Harita</div>
        </div>
        <div class="load-progress-wrap">
          <div class="load-progress-label" id="load-bar-text">3D Varlıklar Yükleniyor... %0</div>
          <div class="bar-track" style="height:8px;"><div id="load-bar-fill" class="bar-fill xp-fill" style="width:0%"></div></div>
        </div>
        <button id="btn-enter-world" class="btn-primary" ${this.assetsReady ? '' : 'disabled'}>
          ${this.assetsReady ? 'SANCTUARY’YE GİRİŞ YAP' : 'YÜKLENİYOR...'}
        </button>
      </div>
    `;
    document.getElementById('btn-enter-world')?.addEventListener('click', () => {
      if (!this.assetsReady) return;
      this.started = true;
      this.buildMainHUD();
      this.actions.onStartGame();
    });
  }

  public buildMainHUD(): void {
    this.hudLayer.innerHTML = `
      <!-- Sol Üst: Resul Portresi & Durum Paneli -->
      <div class="player-frame">
        <div class="player-head">
          <div class="portrait-ring" id="hud-portrait">
            <svg viewBox="0 0 40 40" width="32" height="32">
              <circle cx="20" cy="14" r="6" fill="#d8b49c"/>
              <path d="M12 13c0-5 16-5 16 0-2-3-14-3-16 0z" fill="#17141d"/>
              <path d="M14 17c1 5 11 5 12 0l-6 7-6-7z" fill="#1e1b2e"/>
              <circle cx="17.5" cy="13.5" r="1.3" fill="#67e8f9"/>
              <circle cx="22.5" cy="13.5" r="1.3" fill="#67e8f9"/>
              <path d="M8 34c1-7 5-10 12-10s11 3 12 10z" fill="#312e81"/>
              <path d="M16 25l4 5 4-5" stroke="#fbbf24" stroke-width="1.5" fill="none"/>
            </svg>
          </div>
          <div class="player-identity">
            <div class="fantasy-title" style="font-size:14px;font-weight:900;color:#fde047;">RESUL</div>
            <div id="hud-tier-title" style="font-size:10.5px;color:#c084fc;">Karanlık Büyücü Çırağı</div>
          </div>
          <div id="hud-level" class="lvl-pill">LVL 1</div>
        </div>

        <div class="stat-bar-row">
          <div class="bar-label"><span>HP</span><span id="hud-hp-txt">300 / 300</span></div>
          <div class="bar-track"><div id="hud-hp-fill" class="bar-fill hp-fill" style="width:100%"></div></div>
        </div>

        <div class="stat-bar-row">
          <div class="bar-label"><span>Mana</span><span id="hud-mana-txt">150 / 150</span></div>
          <div class="bar-track"><div id="hud-mana-fill" class="bar-fill mana-fill" style="width:100%"></div></div>
        </div>

        <div class="stat-bar-row">
          <div class="bar-label"><span>XP</span><span id="hud-xp-txt">0 / 120</span></div>
          <div class="bar-track" style="height:7px;"><div id="hud-xp-fill" class="bar-fill xp-fill" style="width:0%"></div></div>
        </div>

        <div class="materials-row" id="hud-materials">
          <span class="mat-chip" title="Essence">✨ 110</span>
          <span class="mat-chip" title="Kara Taş">🪨 8</span>
          <span class="mat-chip" title="Arcane Kristal">💎 4</span>
          <span class="mat-chip" title="Ejder Pulu">🐉 0</span>
        </div>
      </div>

      <!-- Üst Orta: Sanctuary Core & Bağlamsal Boss Barı -->
      <div class="top-hud">
        <div class="core-panel">
          <div class="core-header">
            <span class="fantasy-title" style="color:#7dd3fc;font-weight:700;" lang="en">SANCTUARY CORE (T<span id="hud-core-lvl">1</span>)</span>
            <span id="hud-wave-txt" class="wave-badge">WAVE 0 — HAZIR</span>
          </div>
          <div class="bar-track">
            <div id="hud-core-fill" class="bar-fill core-fill" style="width:100%"></div>
          </div>
          <div class="core-actions-row">
            <span id="hud-core-hp">2500 / 2500 HP · Düşman: 0</span>
            <div class="core-btn-group">
              <button class="btn-sm" id="btn-heal-core" title="30 Essence karşılığı iyileştir">İyileştir</button>
              <button class="btn-sm" id="btn-upg-core" title="80 Essence + 2 Kristal">Yükselt</button>
              <button class="btn-sm" id="btn-next-wave">Sonraki Wave</button>
            </div>
          </div>
        </div>

        <div id="hud-boss-wrap" class="boss-bar-wrap" style="display:none;">
          <div class="boss-title-row">
            <strong id="hud-boss-name" class="fantasy-title" lang="en">BOSS</strong>
            <span id="hud-boss-phase">Faz 1 · 2500 / 2500</span>
          </div>
          <div class="bar-track"><div id="hud-boss-fill" class="bar-fill boss-fill" style="width:100%"></div></div>
        </div>
      </div>

      <!-- Sağ Üst: Mini Harita & Menü Butonları -->
      <div class="minimap-wrap">
        <div class="minimap-box">
          <canvas id="minimap-canvas" width="144" height="144"></canvas>
          <div id="hud-biome-name" class="biome-tag">Sanctuary Kalesi</div>
        </div>
        <div class="quick-actions">
          <button class="btn-sm" id="btn-open-inv">Envanter (I)</button>
          <button class="btn-sm" id="btn-open-skills">Yetenekler (K)</button>
          <button class="btn-sm" id="btn-open-quests">Görevler (J)</button>
          <button class="btn-sm" id="btn-open-build">Kale (B)</button>
          <button class="btn-sm" id="btn-open-world">Harita (M)</button>
          <button class="btn-sm" id="btn-open-settings">Ayarlar (O)</button>
          <button class="btn-sm" id="btn-mute-audio" title="Sesi Aç/Kapat">🔊</button>
        </div>
      </div>

      <!-- Alt Orta: 11 Büyü Yetenek Çubuğu -->
      <div class="hotbar-wrap" id="hud-hotbar"></div>

      <!-- Sol Alt: Ganimet & Görev Bildirimleri -->
      <div class="toast-feed" id="hud-toasts"></div>

      <!-- Boss Sinematik Başlık -->
      <div id="hud-boss-banner" class="boss-banner" style="display:none;"></div>

      <!-- Modal Alanı -->
      <div id="hud-modal-mount"></div>
    `;

    const mm = document.getElementById('minimap-canvas') as HTMLCanvasElement | null;
    this.minimapCtx = mm ? mm.getContext('2d') : null;
    this.modalContainer = document.getElementById('hud-modal-mount');
    this.toastContainer = document.getElementById('hud-toasts');
    this.bannerContainer = document.getElementById('hud-boss-banner');

    const hotbar = document.getElementById('hud-hotbar')!;
    hotbar.innerHTML = SPELLS.map(
      (s) => `
      <div class="spell-slot ${s.isUltimate ? 'ultimate' : ''}" id="slot-${s.id}" title="${s.name} (${s.trName}) — Mana: ${s.manaCost} | ${s.description}">
        <div class="spell-top-meta">
          <span class="spell-key">${s.keyLabel}</span>
          <span class="spell-mana">${s.manaCost}</span>
        </div>
        <div class="spell-icon-box" style="background:radial-gradient(circle, ${s.color}33, rgba(10,8,22,0.9));box-shadow:0 0 8px ${s.color}44;">
          ${getSpellSvg(s.id, s.color)}
        </div>
        <div class="spell-name-mini">${HOTBAR_SHORT_NAMES[s.id]}</div>
        <div class="cd-overlay" id="cd-${s.id}" style="display:none;"></div>
      </div>
    `,
    ).join('');

    SPELLS.forEach((s) => {
      document.getElementById(`slot-${s.id}`)?.addEventListener('click', () => {
        this.actions.onCastSpell(s.id);
      });
    });

    const wire = (id: string, fn: () => void) => {
      document.getElementById(id)?.addEventListener('click', () => {
        this.actions.onUiClick?.();
        fn();
      });
    };

    wire('btn-heal-core', () => this.actions.onHealCore());
    wire('btn-upg-core', () => this.actions.onUpgradeCore());
    wire('btn-next-wave', () => this.actions.onStartNextWave());
    wire('btn-open-inv', () => this.toggleModal('inventory'));
    wire('btn-open-skills', () => this.toggleModal('skills'));
    wire('btn-open-quests', () => this.toggleModal('quests'));
    wire('btn-open-build', () => this.toggleModal('build'));
    wire('btn-open-world', () => this.toggleModal('world'));
    wire('btn-open-settings', () => this.toggleModal('settings'));
    wire('btn-mute-audio', () => this.actions.onToggleMute());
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
        <h2 lang="en">${this.bossBannerTitle}</h2>
        <div style="color:#fca5a5;font-size:13px;letter-spacing:0.12em;margin-top:4px;">${this.bossBannerSub}</div>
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
            <h2 class="fantasy-title" style="color:#fde047;font-size:23px;">LEVEL ATLADIN — YÜKSELİŞ SEÇİMİ</h2>
            <p style="font-size:13px;color:#cbd5e1;margin-top:4px;">Resul’u güçlendirmek için bir kadim lütuf seç</p>
          </div>
          <div class="modal-grid-3">
            ${choices
              .map(
                (c, idx) => `
              <div class="roguelike-card" id="rl-pick-${idx}">
                <div style="font-size:11px;font-weight:700;color:${
                  c.rarity === 'Legendary' ? '#f59e0b' : c.rarity === 'Rare' ? '#38bdf8' : '#9ca3af'
                };margin-bottom:6px;">${RARITY_LABELS_TR[c.rarity] ?? c.rarity} · ${c.category === 'synergy' ? 'Sinerji' : 'Özellik'}</div>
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
        this.actions.onUiClick?.();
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
          <h2 class="fantasy-title" style="color:#ef4444;font-size:26px;margin-bottom:10px;">SANCTUARY DÜŞTÜ</h2>
          <p style="color:#cbd5e1;font-size:14px;margin-bottom:18px;">
            Sanctuary Core <strong>${wave}. Wave</strong> sırasında parçalandı.<br/>
            Resul <strong>Level ${level}</strong> seviyesine ulaştı ve <strong>${kills}</strong> karanlık yaratık yok etti.
          </p>
          <button class="btn-primary" id="btn-retry-game">YENİDEN YÜKSEL</button>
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
              <h2 class="fantasy-title" style="color:#fde047;">RESUL — KARAKTER, EKİPMAN &amp; ENVANTER</h2>
              <button class="btn-sm" id="btn-close-modal">Kapat (Esc)</button>
            </div>
            <div class="modal-grid-2">
              <div class="card-box">
                <h3 class="fantasy-title" style="font-size:13px;color:#c084fc;margin-bottom:8px;">KUŞANILAN EKİPMAN</h3>
                ${slots
                  .map((slot) => {
                    const item = prog.equipped[slot];
                    return `
                    <div style="padding:6px 0;border-bottom:1px solid rgba(255,255,255,0.07);font-size:12px;">
                      <strong style="color:#94a3b8;">${SLOT_LABELS_TR[slot]}:</strong>
                      ${
                        item
                          ? `<span style="color:${item.colorHex};font-weight:700;">${item.name}</span>
                             <div style="font-size:11px;color:#cbd5e1;">${item.modifiers
                               .map((m) => `+${m.value} ${STAT_LABELS_TR[m.stat] ?? m.stat}`)
                               .join(', ')}${item.specialEffect ? ` · <span style="color:#fde047">${item.specialEffect.description}</span>` : ''}</div>`
                          : '<span style="color:#64748b;">Boş</span>'
                      }
                    </div>`;
                  })
                  .join('')}
                <h3 class="fantasy-title" style="font-size:13px;color:#c084fc;margin:12px 0 6px;">KARAKTER İSTATİSTİKLERİ</h3>
                <div class="stat-row"><span>Büyü Hasarı</span><strong>${Math.round(stats.spellDamage)}</strong></div>
                <div class="stat-row"><span>Crit Şansı / Hasarı</span><strong>${Math.round(stats.critChance)}% / ${Math.round(stats.critDamage)}%</strong></div>
                <div class="stat-row"><span>Element / AoE Hasarı</span><strong>+${Math.round(stats.elementalDamage)}% / +${Math.round(stats.aoeDamage)}%</strong></div>
                <div class="stat-row"><span>Boss Hasarı</span><strong>+${Math.round(stats.bossDamage)}%</strong></div>
                <div class="stat-row"><span>Can Çalma / Zırh</span><strong>${Math.round(stats.lifesteal)}% / ${Math.round(stats.armor)}</strong></div>
                <div class="stat-row"><span>Atış Hızı / Cooldown</span><strong>+${Math.round(stats.attackSpeed)}% / ${Math.round(stats.cooldownReduction)}%</strong></div>
              </div>

              <div class="card-box">
                <h3 class="fantasy-title" style="font-size:13px;color:#c084fc;margin-bottom:8px;">ENVANTER (${prog.inventory.length})</h3>
                ${
                  prog.inventory.length === 0
                    ? '<p style="font-size:12px;color:#64748b;">Nadir ekipmanlar düşürmek için düşmanları, ejderhaları ve Boss’ları alt et.</p>'
                    : prog.inventory
                        .map(
                          (item) => `
                    <div style="background:rgba(255,255,255,0.03);padding:8px;border-radius:6px;margin-bottom:8px;border-left:3px solid ${item.colorHex};">
                      <div style="display:flex;justify-content:space-between;align-items:center;">
                        <strong style="color:${item.colorHex};font-size:12px;">${item.name}</strong>
                        <span style="font-size:10px;color:#94a3b8;">${RARITY_LABELS_TR[item.rarity] ?? item.rarity} · ${SLOT_LABELS_TR[item.slot]}</span>
                      </div>
                      <div style="font-size:11px;color:#cbd5e1;margin:4px 0;">
                        ${item.modifiers.map((m) => `+${m.value} ${STAT_LABELS_TR[m.stat] ?? m.stat}`).join(' · ')}
                        ${item.specialEffect ? `<br/><span style="color:#fde047;">★ ${item.specialEffect.description}</span>` : ''}
                      </div>
                      <div style="display:flex;gap:6px;">
                        <button class="btn-sm eq-btn" data-id="${item.id}">Kuşan</button>
                        <button class="btn-sm sal-btn" data-id="${item.id}">Parçala (+Essence)</button>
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
                <h2 class="fantasy-title" style="color:#fde047;" lang="en">TALENT TREE — YETENEK AĞACI</h2>
                <div style="font-size:12px;color:#c084fc;">Kullanılabilir Skill Point: <strong>${prog.skillPoints}</strong></div>
              </div>
              <button class="btn-sm" id="btn-close-modal">Kapat (Esc)</button>
            </div>
            <div class="modal-grid-3">
              ${branches
                .map((br) => {
                  const nodes = prog.skillTree.filter((n) => n.branch === br);
                  return `
                  <div class="card-box">
                    <h3 class="fantasy-title" lang="en" style="text-align:center;color:${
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
                            ${n.currentRank >= n.maxRank ? 'MAKSİMUM' : 'Yükselt (1 SP)'}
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
    } else if (this.activeModal === 'quests') {
      this.modalContainer.innerHTML = `
        <div class="modal-backdrop">
          <div class="modal-panel" style="max-width:680px;">
            <div class="modal-header">
              <h2 class="fantasy-title" style="color:#fde047;">GÖREVLER</h2>
              <button class="btn-sm" id="btn-close-modal">Kapat (Esc)</button>
            </div>
            <div class="card-box">
              ${prog.quests
                .map(
                  (q) => `
                <div style="padding:10px 0;border-bottom:1px solid rgba(255,255,255,0.08);font-size:13px;">
                  <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:4px;">
                    <strong style="color:${q.completed ? '#4ade80' : '#fde047'};">${q.title}</strong>
                    <span style="font-weight:700;color:${q.completed ? '#4ade80' : '#cbd5e1'};">${q.current} / ${q.target} ${q.completed ? '✓ Tamamlandı' : ''}</span>
                  </div>
                  <div style="font-size:12px;color:#e2e8f0;margin-bottom:5px;">${q.description}</div>
                  <div class="bar-track" style="height:6px;margin-bottom:4px;">
                    <div class="bar-fill xp-fill" style="width:${Math.min(100, (q.current / q.target) * 100)}%"></div>
                  </div>
                  <div style="font-size:11px;color:#94a3b8;">Ödül: ${q.rewardText}</div>
                </div>
              `,
                )
                .join('')}
            </div>
          </div>
        </div>
      `;
    } else if (this.activeModal === 'build') {
      this.modalContainer.innerHTML = `
        <div class="modal-backdrop">
          <div class="modal-panel">
            <div class="modal-header">
              <div>
                <h2 class="fantasy-title" style="color:#fde047;">SANCTUARY KALE SAVUNMASI</h2>
                <div style="font-size:12px;color:#cbd5e1;">
                  Essence: <strong>${prog.materials.essence}</strong> · Kara Taş: <strong>${prog.materials.darkStone}</strong> · Kristal: <strong>${prog.materials.arcaneCrystal}</strong>
                </div>
              </div>
              <button class="btn-sm" id="btn-close-modal">Kapat (Esc)</button>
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
                      Bedel: ✨${sd.essenceCost} · 🪨${sd.stoneCost} · 💎${sd.crystalCost}
                    </div>
                    <button class="btn-sm bld-btn" data-type="${sd.type}" ${canAfford ? '' : 'disabled'}>Kule İnşa Et</button>
                  </div>
                `;
              }).join('')}
            </div>
            <div class="card-box">
              <h4 class="fantasy-title" style="font-size:13px;color:#c084fc;margin-bottom:8px;">AKTİF SAVUNMA YAPILARI (${structures.structures.length})</h4>
              ${
                structures.structures.length === 0
                  ? '<p style="font-size:12px;color:#64748b;">Henüz inşa edilmiş yapı yok.</p>'
                  : structures.structures
                      .map((st) => {
                        const upgCost = st.level * 50;
                        const canUpg = st.level < st.def.maxLevel && prog.materials.essence >= upgCost;
                        return `
                      <div style="display:flex;justify-content:space-between;align-items:center;padding:6px 0;border-bottom:1px solid rgba(255,255,255,0.06);font-size:12px;">
                        <span><strong>${st.def.name}</strong> (Tier ${st.level}/${st.def.maxLevel})</span>
                        <button class="btn-sm upg-st-btn" data-id="${st.id}" ${canUpg ? '' : 'disabled'}>
                          ${st.level >= st.def.maxLevel ? 'MAKSİMUM TIER' : `Yükselt (✨${upgCost})`}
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
              <h2 class="fantasy-title" style="color:#fde047;">DİYAR HARİTASI (WORLD MAP)</h2>
              <button class="btn-sm" id="btn-close-modal">Kapat (Esc)</button>
            </div>
            <div style="margin-bottom:14px;">
              <button class="btn-sm tp-btn" data-biome="sanctuary">Hızlı Seyahat: Sanctuary Core (Merkez Kale)</button>
            </div>
            <div class="modal-grid-3">
              ${BIOMES.map(
                (b) => `
                <div class="card-box" style="border-left:3px solid #${b.accentColor.toString(16).padStart(6, '0')};">
                  <h4 class="fantasy-title" style="font-size:13px;color:#fde047;">${b.name}</h4>
                  <div style="font-size:10.5px;color:#c084fc;margin-bottom:4px;">${b.trName}</div>
                  <p style="font-size:11px;color:#cbd5e1;margin-bottom:10px;line-height:1.45;">${b.description}</p>
                  <button class="btn-sm tp-btn" data-biome="${b.id}">Bölgeye Işınlan</button>
                </div>
              `,
              ).join('')}
            </div>
          </div>
        </div>
      `;

      document.querySelectorAll('.tp-btn').forEach((btn) =>
        btn.addEventListener('click', () => {
          this.actions.onUiClick?.();
          this.actions.onTeleportBiome((btn as HTMLElement).dataset.biome as BiomeId | 'sanctuary');
          this.activeModal = 'none';
          if (this.modalContainer) this.modalContainer.innerHTML = '';
        }),
      );
    } else if (this.activeModal === 'settings') {
      const qualities: { id: GraphicsQuality; label: string }[] = [
        { id: 'low', label: 'Low (Yüksek FPS)' },
        { id: 'medium', label: 'Medium (Dengeli)' },
        { id: 'high', label: 'High (Önerilen)' },
        { id: 'ultra', label: 'Ultra (Maksimum)' },
      ];
      this.modalContainer.innerHTML = `
        <div class="modal-backdrop">
          <div class="modal-panel" style="max-width:520px;">
            <div class="modal-header">
              <h2 class="fantasy-title" style="color:#fde047;">GRAFİK &amp; SES AYARLARI</h2>
              <button class="btn-sm" id="btn-close-modal">Kapat (Esc)</button>
            </div>
            <div class="card-box" style="margin-bottom:12px;">
              <h4 class="fantasy-title" style="font-size:13px;color:#c084fc;margin-bottom:8px;">GRAFİK KALİTESİ</h4>
              <div style="display:grid;grid-template-columns:1fr 1fr;gap:8px;">
                ${qualities
                  .map(
                    (q) => `
                  <button class="btn-sm q-btn ${this.currentQuality === q.id ? 'active-q' : ''}" data-q="${q.id}" style="padding:8px;">${q.label}</button>
                `,
                  )
                  .join('')}
              </div>
            </div>
            <div class="card-box">
              <h4 class="fantasy-title" style="font-size:13px;color:#c084fc;margin-bottom:8px;">SES DÜZEYİ</h4>
              <input id="rng-volume" type="range" min="0" max="100" value="${Math.round(this.currentVolume * 100)}" style="width:100%;pointer-events:auto;cursor:pointer;" />
            </div>
          </div>
        </div>
      `;

      document.querySelectorAll('.q-btn').forEach((btn) =>
        btn.addEventListener('click', () => {
          const q = (btn as HTMLElement).dataset.q as GraphicsQuality;
          this.currentQuality = q;
          this.actions.onSetQuality(q);
          this.renderActiveModal(prog, structures);
        }),
      );
      document.getElementById('rng-volume')?.addEventListener('input', (e) => {
        const val = Number((e.target as HTMLInputElement).value) / 100;
        this.currentVolume = val;
        this.actions.onSetVolume(val);
      });
    }

    document.getElementById('btn-close-modal')?.addEventListener('click', () => {
      this.actions.onUiClick?.();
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
        ? 'Tanrıkıran Başbüyücü'
        : prog.level >= 5
          ? 'Rün Büyücüsü Üstadı'
          : 'Karanlık Büyücü Çırağı';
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
        <span class="mat-chip" title="Essence">✨ ${prog.materials.essence}</span>
        <span class="mat-chip" title="Kara Taş">🪨 ${prog.materials.darkStone}</span>
        <span class="mat-chip" title="Arcane Kristal">💎 ${prog.materials.arcaneCrystal}</span>
        <span class="mat-chip" title="Ejder Pulu">🐉 ${prog.materials.dragonScale}</span>
      `;
    }

    const aliveRaiders = enemies.filter((e) => !e.isDead && e.isWaveRaider).length;
    setTxt('hud-core-lvl', `${coreLevel}`);
    setW('hud-core-fill', (coreHp / coreMaxHp) * 100);
    setTxt('hud-core-hp', `${Math.ceil(coreHp)} / ${coreMaxHp} HP · Düşman: ${aliveRaiders} · Leş: ${prog.kills}`);
    setTxt(
      'hud-wave-txt',
      waveActive
        ? `WAVE ${wave} — SALDIRI ALTINDA`
        : `WAVE ${wave} TEMİZ · SONRAKİ: ${Math.ceil(intermissionTimer)}sn`,
    );

    setTxt('hud-biome-name', biomeLabel);

    const muteBtn = document.getElementById('btn-mute-audio');
    if (muteBtn) muteBtn.textContent = isMuted ? '🔇' : '🔊';

    // Contextual Boss HP Bar: only show Boss/Dragon currently near Resul (<55m) or attacking Core (<42m)
    const activeBoss = enemies.find((e) => {
      if (e.isDead) return false;
      if (e.def.tier !== 'boss' && e.def.tier !== 'miniboss' && !e.def.isDragon) return false;
      return e.position.distanceTo(playerPos) < 55 || Math.hypot(e.position.x, e.position.z) < 42;
    });
    const bossWrap = document.getElementById('hud-boss-wrap');
    if (bossWrap) {
      if (activeBoss) {
        bossWrap.style.display = 'block';
        setTxt('hud-boss-name', activeBoss.def.name);
        const phaseLabel =
          activeBoss.def.isDragon
            ? activeBoss.bossPhase === 1
              ? 'Faz 1 (Hava)'
              : activeBoss.bossPhase === 2
                ? 'Faz 2 (Yer)'
                : 'Faz 3 (Altın Öfke)'
            : `Faz ${activeBoss.bossPhase}`;
        setTxt('hud-boss-phase', `${phaseLabel} · ${Math.ceil(activeBoss.hp)} / ${activeBoss.maxHp}`);
        setW('hud-boss-fill', (activeBoss.hp / activeBoss.maxHp) * 100);
      } else {
        bossWrap.style.display = 'none';
      }
    }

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

    this.drawMinimap(playerPos, playerYaw, enemies, structures);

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
    const scale = 0.4;

    ctx.clearRect(0, 0, w, w);
    ctx.fillStyle = '#0e0b1c';
    ctx.beginPath();
    ctx.arc(cx, cy, cx - 1, 0, Math.PI * 2);
    ctx.fill();

    for (const b of BIOMES) {
      const rad = (b.angleDeg * Math.PI) / 180;
      const bx = cx + Math.cos(rad) * b.distance * scale;
      const by = cy + Math.sin(rad) * b.distance * scale;
      ctx.fillStyle = `#${b.accentColor.toString(16).padStart(6, '0')}44`;
      ctx.beginPath();
      ctx.arc(bx, by, 14, 0, Math.PI * 2);
      ctx.fill();
    }

    ctx.strokeStyle = 'rgba(168, 85, 247, 0.65)';
    ctx.lineWidth = 1.3;
    ctx.beginPath();
    ctx.arc(cx, cy, 34 * scale, 0, Math.PI * 2);
    ctx.stroke();

    ctx.fillStyle = '#38bdf8';
    ctx.beginPath();
    ctx.arc(cx, cy, 3.6, 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = '#facc15';
    for (const st of structures.structures) {
      ctx.fillRect(cx + st.position.x * scale - 1.5, cy + st.position.z * scale - 1.5, 3, 3);
    }

    for (const e of enemies) {
      if (e.isDead) continue;
      const ex = cx + e.position.x * scale;
      const ey = cy + e.position.z * scale;
      if (Math.hypot(ex - cx, ey - cy) > cx - 3) continue;
      const isBoss = e.def.tier === 'boss' || e.def.isDragon;
      ctx.fillStyle = isBoss ? '#f97316' : e.isWaveRaider ? '#ef4444' : '#94a3b8';
      ctx.beginPath();
      ctx.arc(ex, ey, isBoss ? 3.5 : 1.9, 0, Math.PI * 2);
      ctx.fill();
    }

    const px = cx + playerPos.x * scale;
    const py = cy + playerPos.z * scale;
    ctx.fillStyle = '#fde047';
    ctx.beginPath();
    ctx.arc(px, py, 3.4, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = '#fde047';
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.moveTo(px, py);
    ctx.lineTo(px + Math.sin(playerYaw) * 8, py + Math.cos(playerYaw) * 8);
    ctx.stroke();
  }
}
