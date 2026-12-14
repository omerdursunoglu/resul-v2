import * as THREE from 'three';
import { GameItem } from '../types/game';

export interface LootDrop {
  id: string;
  item: GameItem;
  position: THREE.Vector3;
  group: THREE.Group;
  life: number;
}

export class LootSystem {
  public drops: LootDrop[] = [];
  private scene: THREE.Scene;

  constructor(scene: THREE.Scene) {
    this.scene = scene;
  }

  public spawnDrop(item: GameItem, pos: THREE.Vector3): void {
    const group = new THREE.Group();
    group.position.copy(pos);

    const color = new THREE.Color(item.colorHex);
    const orb = new THREE.Mesh(
      new THREE.OctahedronGeometry(0.45, 0),
      new THREE.MeshBasicMaterial({ color }),
    );
    orb.position.y = 0.85;
    group.add(orb);

    // Vertical rarity beacon beam
    const beamH = item.rarity === 'Mythic' || item.rarity === 'Legendary' ? 9.0 : 4.2;
    const beam = new THREE.Mesh(
      new THREE.CylinderGeometry(0.08, 0.25, beamH, 8, 1, true),
      new THREE.MeshBasicMaterial({
        color,
        transparent: true,
        opacity: 0.45,
        blending: THREE.AdditiveBlending,
        side: THREE.DoubleSide,
        depthWrite: false,
      }),
    );
    beam.position.y = beamH / 2;
    group.add(beam);

    this.scene.add(group);
    this.drops.push({
      id: item.id,
      item,
      position: pos.clone(),
      group,
      life: 60.0,
    });
  }

  public update(
    dt: number,
    elapsed: number,
    playerPos: THREE.Vector3,
    onCollect: (item: GameItem) => void,
  ): void {
    for (let i = this.drops.length - 1; i >= 0; i--) {
      const d = this.drops[i];
      d.life -= dt;
      d.group.children[0].rotation.y = elapsed * 2.5;
      d.group.children[0].position.y = 0.85 + Math.sin(elapsed * 4 + i) * 0.18;

      if (d.position.distanceTo(playerPos) < 3.5) {
        onCollect(d.item);
        this.scene.remove(d.group);
        this.drops.splice(i, 1);
        continue;
      }

      if (d.life <= 0) {
        this.scene.remove(d.group);
        this.drops.splice(i, 1);
      }
    }
  }

  public clear(): void {
    for (const d of this.drops) {
      this.scene.remove(d.group);
    }
    this.drops = [];
  }
}
