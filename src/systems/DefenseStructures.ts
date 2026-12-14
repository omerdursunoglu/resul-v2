import * as THREE from 'three';
import { STRUCTURE_DEFS } from '../data/enemies';
import { EnemyEntity } from '../entities/EnemyEntity';
import { StructureDefinition, StructureType } from '../types/game';

export interface PlacedStructure {
  id: string;
  def: StructureDefinition;
  level: number;
  position: THREE.Vector3;
  group: THREE.Group;
  crystalMesh: THREE.Mesh;
  cooldownTimer: number;
}

export class DefenseStructures {
  public structures: PlacedStructure[] = [];
  private beams: { line: THREE.Line; life: number }[] = [];
  private scene: THREE.Scene;
  private nextId = 1;

  // Pre-defined tactical ring slots around Sanctuary plaza
  private readonly slotPositions: THREE.Vector3[] = [];

  constructor(scene: THREE.Scene) {
    this.scene = scene;
    for (let i = 0; i < 12; i++) {
      const angle = (i / 12) * Math.PI * 2 + 0.26;
      const r = i % 2 === 0 ? 18.5 : 25.0;
      this.slotPositions.push(new THREE.Vector3(Math.cos(angle) * r, 0, Math.sin(angle) * r));
    }
  }

  public getNextOpenSlot(): THREE.Vector3 | null {
    for (const slot of this.slotPositions) {
      const occupied = this.structures.some((s) => s.position.distanceTo(slot) < 3.0);
      if (!occupied) return slot.clone();
    }
    // Fallback extra ring
    const extraAngle = Math.random() * Math.PI * 2;
    return new THREE.Vector3(Math.cos(extraAngle) * 21, 0, Math.sin(extraAngle) * 21);
  }

  public buildStructure(type: StructureType, pos?: THREE.Vector3): PlacedStructure | null {
    const def = STRUCTURE_DEFS.find((d) => d.type === type);
    if (!def) return null;
    const targetPos = pos ?? this.getNextOpenSlot();
    if (!targetPos) return null;

    const group = new THREE.Group();
    group.position.copy(targetPos);

    const crystalMesh = this.buildMeshForStructure(group, def, 1);
    this.scene.add(group);

    const placed: PlacedStructure = {
      id: `struct_${this.nextId++}`,
      def,
      level: 1,
      position: targetPos.clone(),
      group,
      crystalMesh,
      cooldownTimer: 0,
    };
    this.structures.push(placed);
    return placed;
  }

  public upgradeStructure(id: string): boolean {
    const st = this.structures.find((s) => s.id === id);
    if (!st || st.level >= st.def.maxLevel) return false;
    st.level += 1;

    // Rebuild visual at higher tier
    while (st.group.children.length > 0) {
      st.group.remove(st.group.children[0]);
    }
    st.crystalMesh = this.buildMeshForStructure(st.group, st.def, st.level);
    return true;
  }

  private buildMeshForStructure(
    group: THREE.Group,
    def: StructureDefinition,
    level: number,
  ): THREE.Mesh {
    const stoneMat = new THREE.MeshStandardMaterial({
      color: level === 3 ? 0x2e1f47 : level === 2 ? 0x262338 : 0x1e1c29,
      roughness: 0.65,
      metalness: 0.35,
    });
    const glowMat = new THREE.MeshStandardMaterial({
      color: def.color,
      emissive: def.color,
      emissiveIntensity: 1.5 + level * 0.6,
      roughness: 0.2,
    });

    const base = new THREE.Mesh(
      new THREE.CylinderGeometry(1.3 + level * 0.15, 1.65 + level * 0.15, 0.8, 8),
      stoneMat,
    );
    base.position.y = 0.4;
    base.castShadow = true;
    base.receiveShadow = true;
    group.add(base);

    const height = def.type === 'magic_barrier' ? 2.4 : 3.2 + level * 0.9;
    const shaft = new THREE.Mesh(
      new THREE.CylinderGeometry(0.55, 0.95, height, 6),
      stoneMat,
    );
    shaft.position.y = 0.8 + height / 2;
    shaft.castShadow = true;
    group.add(shaft);

    const crystal = new THREE.Mesh(
      new THREE.OctahedronGeometry(0.65 + level * 0.16, 0),
      glowMat,
    );
    crystal.position.y = 0.8 + height + 0.9;
    group.add(crystal);

    if (level >= 2) {
      const ring = new THREE.Mesh(
        new THREE.TorusGeometry(1.1 + level * 0.25, 0.08, 6, 24),
        glowMat,
      );
      ring.rotation.x = Math.PI / 2;
      ring.position.y = 0.8 + height + 0.9;
      group.add(ring);
    }

    if (def.type === 'magic_barrier') {
      const dome = new THREE.Mesh(
        new THREE.SphereGeometry(def.range, 16, 12, 0, Math.PI * 2, 0, Math.PI / 2),
        new THREE.MeshBasicMaterial({
          color: def.color,
          transparent: true,
          opacity: 0.09,
          wireframe: true,
        }),
      );
      group.add(dome);
    }

    return crystal;
  }

  public update(
    dt: number,
    elapsed: number,
    enemies: EnemyEntity[],
    playerPos: THREE.Vector3,
    callbacks: {
      onDamageEnemy: (enemy: EnemyEntity, dmg: number) => void;
      onHealCore: (amount: number) => void;
      onRestorePlayer: (hp: number, mana: number) => void;
    },
  ): void {
    for (const st of this.structures) {
      st.crystalMesh.rotation.y = elapsed * (1.2 + st.level * 0.4);
      st.cooldownTimer -= dt;
      const power = st.def.basePower * (1 + (st.level - 1) * 0.65);

      if (st.cooldownTimer <= 0) {
        if (st.def.type === 'healing_shrine') {
          st.cooldownTimer = 1.5;
          callbacks.onHealCore(power);
          if (playerPos.distanceTo(st.position) <= st.def.range) {
            callbacks.onRestorePlayer(power * 1.4, 0);
          }
        } else if (st.def.type === 'mana_crystal') {
          st.cooldownTimer = 1.0;
          if (playerPos.distanceTo(st.position) <= st.def.range) {
            callbacks.onRestorePlayer(0, power * 1.5);
          }
        } else if (st.def.type === 'magic_barrier') {
          st.cooldownTimer = 0.8;
          for (const e of enemies) {
            if (!e.isDead && e.position.distanceTo(st.position) <= st.def.range) {
              e.applySlow(1.2, false);
              callbacks.onDamageEnemy(e, Math.round(power));
            }
          }
        } else {
          // Offensive towers: defense_tower, archer_tower, auto_sentinel
          const targets = enemies
            .filter((e) => !e.isDead && e.position.distanceTo(st.position) <= st.def.range)
            .sort((a, b) => a.position.distanceTo(st.position) - b.position.distanceTo(st.position));

          if (targets.length > 0) {
            st.cooldownTimer = st.def.type === 'archer_tower' ? 0.55 : st.def.type === 'auto_sentinel' ? 0.9 : 1.05;
            const maxShots = st.def.type === 'auto_sentinel' ? Math.min(3, targets.length) : 1;
            const origin = st.crystalMesh.getWorldPosition(new THREE.Vector3());

            for (let i = 0; i < maxShots; i++) {
              const target = targets[i];
              const dest = target.position.clone().add(new THREE.Vector3(0, 1.4, 0));
              this.spawnBeam(origin, dest, st.def.color);
              callbacks.onDamageEnemy(target, Math.round(power));
            }
          }
        }
      }
    }

    for (let i = this.beams.length - 1; i >= 0; i--) {
      const b = this.beams[i];
      b.life -= dt;
      (b.line.material as THREE.LineBasicMaterial).opacity = Math.max(0, b.life / 0.16);
      if (b.life <= 0) {
        this.scene.remove(b.line);
        this.beams.splice(i, 1);
      }
    }
  }

  private spawnBeam(from: THREE.Vector3, to: THREE.Vector3, color: number): void {
    const geo = new THREE.BufferGeometry().setFromPoints([from, to]);
    const mat = new THREE.LineBasicMaterial({ color, transparent: true, opacity: 1 });
    const line = new THREE.Line(geo, mat);
    this.scene.add(line);
    this.beams.push({ line, life: 0.16 });
  }

  public clear(): void {
    for (const st of this.structures) {
      this.scene.remove(st.group);
    }
    this.structures = [];
  }
}
