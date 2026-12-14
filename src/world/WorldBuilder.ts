import * as THREE from 'three';
import { BIOMES, BiomeConfig } from '../data/enemies';
import { BiomeId } from '../types/game';

export interface BiomePortal {
  biome: BiomeConfig;
  position: THREE.Vector3;
  ringMesh: THREE.Mesh;
}

export class WorldBuilder {
  public readonly worldGroup = new THREE.Group();
  public readonly coreGroup = new THREE.Group();
  public readonly portals: BiomePortal[] = [];

  private coreCrystal!: THREE.Mesh;
  private coreInnerCrystal!: THREE.Mesh;
  private coreRings: THREE.Mesh[] = [];
  private coreLight!: THREE.PointLight;
  private coreBeam!: THREE.Mesh;
  private coreCracks!: THREE.Mesh;
  private lavaShaderMats: THREE.ShaderMaterial[] = [];
  private floatingRunes: THREE.Object3D[] = [];
  private torchLights: THREE.PointLight[] = [];

  private coreMaxHp = 2500;
  private coreHp = 2500;
  private coreLevel = 1;

  constructor(scene: THREE.Scene) {
    scene.add(this.worldGroup);
    this.buildTerrain();
    this.buildSanctuaryFortress();
    this.buildSanctuaryCore();
    this.buildAllBiomes();
  }

  public getHeightAt(x: number, z: number): number {
    const dist = Math.hypot(x, z);
    if (dist < 36) return 0; // Flat Sanctuary courtyard
    const blend = Math.min(1, (dist - 36) / 28);
    const n1 = Math.sin(x * 0.035) * Math.cos(z * 0.035) * 2.4;
    const n2 = Math.sin(x * 0.08 + 1.3) * Math.sin(z * 0.07 - 0.5) * 0.95;
    // Slight ridge near outer boundary
    const rim = dist > 165 ? (dist - 165) * 0.35 : 0;
    return (n1 + n2 + rim) * blend;
  }

  public getBiomeAt(x: number, z: number): BiomeConfig | null {
    const dist = Math.hypot(x, z);
    if (dist < 40) return null;
    let angle = Math.atan2(z, x) * (180 / Math.PI);
    if (angle < 0) angle += 360;

    let closest = BIOMES[0];
    let minDiff = 999;
    for (const b of BIOMES) {
      let diff = Math.abs(angle - b.angleDeg);
      if (diff > 180) diff = 360 - diff;
      if (diff < minDiff) {
        minDiff = diff;
        closest = b;
      }
    }
    return closest;
  }

  public getBiomeIdAt(x: number, z: number): BiomeId {
    return this.getBiomeAt(x, z)?.id ?? 'sanctuary';
  }

  public getBiomeCenter(biome: BiomeConfig): THREE.Vector3 {
    const rad = (biome.angleDeg * Math.PI) / 180;
    const x = Math.cos(rad) * biome.distance;
    const z = Math.sin(rad) * biome.distance;
    return new THREE.Vector3(x, this.getHeightAt(x, z), z);
  }

  private buildTerrain(): void {
    const size = 400;
    const segs = 140;
    const geo = new THREE.PlaneGeometry(size, size, segs, segs);
    geo.rotateX(-Math.PI / 2);

    const pos = geo.attributes.position as THREE.BufferAttribute;
    const colors = new Float32Array(pos.count * 3);
    const cSanctuary = new THREE.Color(0x1f1d2b);
    const cTemp = new THREE.Color();

    for (let i = 0; i < pos.count; i++) {
      const x = pos.getX(i);
      const z = pos.getZ(i);
      const y = this.getHeightAt(x, z);
      pos.setY(i, y);

      const dist = Math.hypot(x, z);
      const biome = this.getBiomeAt(x, z);
      if (!biome) {
        cTemp.copy(cSanctuary);
        // Subtle ring pattern in courtyard
        if (dist > 30 || (dist > 11 && dist < 13)) {
          cTemp.lerp(new THREE.Color(0x4c1d95), 0.35);
        }
      } else {
        const blend = Math.min(1, (dist - 40) / 28);
        cTemp.copy(cSanctuary).lerp(new THREE.Color(biome.groundColor), blend);
        // Add subtle organic variation
        const noise = (Math.sin(x * 0.17) * Math.cos(z * 0.19) + 1) * 0.04;
        cTemp.offsetHSL(0, 0, noise - 0.02);
      }

      colors[i * 3] = cTemp.r;
      colors[i * 3 + 1] = cTemp.g;
      colors[i * 3 + 2] = cTemp.b;
    }

    geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
    geo.computeVertexNormals();

    const mat = new THREE.MeshStandardMaterial({
      vertexColors: true,
      roughness: 0.9,
      metalness: 0.08,
    });
    const terrain = new THREE.Mesh(geo, mat);
    terrain.receiveShadow = true;
    this.worldGroup.add(terrain);
  }

  private buildSanctuaryFortress(): void {
    const stoneMat = new THREE.MeshStandardMaterial({
      color: 0x262436,
      roughness: 0.85,
      metalness: 0.15,
    });
    const darkTrimMat = new THREE.MeshStandardMaterial({
      color: 0x161322,
      roughness: 0.7,
      metalness: 0.3,
    });
    const runeMat = new THREE.MeshStandardMaterial({
      color: 0x9333ea,
      emissive: 0x7e22ce,
      emissiveIntensity: 1.6,
      roughness: 0.3,
    });

    // Paved Sanctuary Plaza Circle
    const plazaGeo = new THREE.CylinderGeometry(34, 34.5, 0.22, 48);
    const plaza = new THREE.Mesh(plazaGeo, stoneMat);
    plaza.position.y = 0.02;
    plaza.receiveShadow = true;
    this.worldGroup.add(plaza);

    // Glowing Arcane Runic Ring around the plaza
    const ringGeo = new THREE.RingGeometry(11.4, 12.1, 64);
    ringGeo.rotateX(-Math.PI / 2);
    const ring = new THREE.Mesh(ringGeo, runeMat);
    ring.position.y = 0.15;
    this.worldGroup.add(ring);

    // 6 Curved Wall Segments with 6 Gateways facing the 6 Biomes
    const wallRadius = 33.5;
    const totalSegments = 36;
    for (let i = 0; i < totalSegments; i++) {
      const deg = (i / totalSegments) * 360;
      // Leave 16-degree wide gates at multiples of 60 deg
      const mod60 = ((deg % 60) + 60) % 60;
      const isGate = mod60 < 9 || mod60 > 51;

      const rad = (deg * Math.PI) / 180;
      const wx = Math.cos(rad) * wallRadius;
      const wz = Math.sin(rad) * wallRadius;

      if (isGate) {
        // Gate pillar on edges
        if (Math.abs(mod60 - 9) < 3 || Math.abs(mod60 - 51) < 3) {
          const pillar = new THREE.Mesh(new THREE.BoxGeometry(2.6, 8.2, 2.6), darkTrimMat);
          pillar.position.set(wx, 4.1, wz);
          pillar.castShadow = true;
          pillar.receiveShadow = true;
          this.worldGroup.add(pillar);

          // Brazier fire crystal on gate pillar
          const flame = new THREE.Mesh(
            new THREE.OctahedronGeometry(0.65, 0),
            new THREE.MeshStandardMaterial({
              color: 0xa855f7,
              emissive: 0x9333ea,
              emissiveIntensity: 2.5,
            }),
          );
          flame.position.set(wx, 8.9, wz);
          this.worldGroup.add(flame);
          this.floatingRunes.push(flame);
        }
        continue;
      }

      const wall = new THREE.Mesh(new THREE.BoxGeometry(2.4, 5.4, 5.9), stoneMat);
      wall.position.set(wx, 2.7, wz);
      wall.rotation.y = -rad;
      wall.castShadow = true;
      wall.receiveShadow = true;
      this.worldGroup.add(wall);

      // Battlement merlon
      if (i % 2 === 0) {
        const merlon = new THREE.Mesh(new THREE.BoxGeometry(2.6, 1.3, 2.2), darkTrimMat);
        merlon.position.set(wx, 6.0, wz);
        merlon.rotation.y = -rad;
        merlon.castShadow = true;
        this.worldGroup.add(merlon);
      }
    }

    // 6 Major Sanctuary Bastion Towers between the gates
    for (let i = 0; i < 6; i++) {
      const deg = i * 60 + 30;
      const rad = (deg * Math.PI) / 180;
      const tx = Math.cos(rad) * 34.5;
      const tz = Math.sin(rad) * 34.5;

      const tower = new THREE.Mesh(new THREE.CylinderGeometry(2.6, 3.2, 12, 8), darkTrimMat);
      tower.position.set(tx, 6, tz);
      tower.castShadow = true;
      tower.receiveShadow = true;
      this.worldGroup.add(tower);

      const roof = new THREE.Mesh(new THREE.ConeGeometry(3.4, 4.2, 8), stoneMat);
      roof.position.set(tx, 14.1, tz);
      roof.castShadow = true;
      this.worldGroup.add(roof);

      const beacon = new THREE.Mesh(new THREE.OctahedronGeometry(0.85, 0), runeMat);
      beacon.position.set(tx, 17, tz);
      this.worldGroup.add(beacon);
      this.floatingRunes.push(beacon);

      if (i % 2 === 0) {
        const tl = new THREE.PointLight(0xa855f7, 8, 28);
        tl.position.set(tx, 12, tz);
        this.worldGroup.add(tl);
        this.torchLights.push(tl);
      }
    }
  }

  private buildSanctuaryCore(): void {
    this.coreGroup.position.set(0, 0, 0);
    this.worldGroup.add(this.coreGroup);

    // Ornate Pedestal
    const pedMat = new THREE.MeshStandardMaterial({
      color: 0x1e1b2e,
      roughness: 0.5,
      metalness: 0.45,
    });
    const base1 = new THREE.Mesh(new THREE.CylinderGeometry(4.2, 5.2, 1.0, 8), pedMat);
    base1.position.y = 0.5;
    base1.receiveShadow = true;
    base1.castShadow = true;
    this.coreGroup.add(base1);

    const base2 = new THREE.Mesh(new THREE.CylinderGeometry(2.6, 3.6, 1.2, 8), pedMat);
    base2.position.y = 1.6;
    base2.receiveShadow = true;
    base2.castShadow = true;
    this.coreGroup.add(base2);

    // Giant Sanctuary Core Crystal
    const crystalGeo = new THREE.OctahedronGeometry(2.3, 1);
    crystalGeo.scale(0.85, 1.85, 0.85);
    const crystalMat = new THREE.MeshStandardMaterial({
      color: 0x38bdf8,
      emissive: 0x7c3aed,
      emissiveIntensity: 2.0,
      roughness: 0.15,
      metalness: 0.2,
      transparent: true,
      opacity: 0.92,
    });
    this.coreCrystal = new THREE.Mesh(crystalGeo, crystalMat);
    this.coreCrystal.position.y = 6.2;
    this.coreCrystal.castShadow = true;
    this.coreGroup.add(this.coreCrystal);

    // Inner bright heart shard
    const innerGeo = new THREE.OctahedronGeometry(1.15, 0);
    innerGeo.scale(0.8, 1.8, 0.8);
    const innerMat = new THREE.MeshBasicMaterial({ color: 0xe0f2fe });
    this.coreInnerCrystal = new THREE.Mesh(innerGeo, innerMat);
    this.coreInnerCrystal.position.y = 6.2;
    this.coreGroup.add(this.coreInnerCrystal);

    // Damage Crack Overlay Shell (scales opacity as Core takes damage)
    const crackMat = new THREE.MeshBasicMaterial({
      color: 0xef4444,
      wireframe: true,
      transparent: true,
      opacity: 0,
    });
    this.coreCracks = new THREE.Mesh(crystalGeo.clone(), crackMat);
    this.coreCracks.scale.setScalar(1.04);
    this.coreCracks.position.y = 6.2;
    this.coreGroup.add(this.coreCracks);

    // 3 Orbiting Arcane Rune Rings
    for (let i = 0; i < 3; i++) {
      const rGeo = new THREE.TorusGeometry(3.4 + i * 0.95, 0.08, 8, 48);
      const rMat = new THREE.MeshStandardMaterial({
        color: i === 1 ? 0x38bdf8 : 0xc084fc,
        emissive: i === 1 ? 0x0284c7 : 0x9333ea,
        emissiveIntensity: 2.0,
      });
      const ring = new THREE.Mesh(rGeo, rMat);
      ring.position.y = 6.2;
      ring.rotation.x = Math.PI / 3 + i * 0.5;
      ring.rotation.y = i * 0.8;
      this.coreGroup.add(ring);
      this.coreRings.push(ring);
    }

    // Sky Energy Pillar
    const beamGeo = new THREE.CylinderGeometry(0.55, 1.5, 42, 16, 1, true);
    const beamMat = new THREE.MeshBasicMaterial({
      color: 0xa855f7,
      transparent: true,
      opacity: 0.22,
      side: THREE.DoubleSide,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    this.coreBeam = new THREE.Mesh(beamGeo, beamMat);
    this.coreBeam.position.y = 25;
    this.coreGroup.add(this.coreBeam);

    this.coreLight = new THREE.PointLight(0x8b5cf6, 26, 48);
    this.coreLight.position.set(0, 7, 0);
    this.coreGroup.add(this.coreLight);
  }

  private buildAllBiomes(): void {
    for (const biome of BIOMES) {
      const center = this.getBiomeCenter(biome);
      const rad = (biome.angleDeg * Math.PI) / 180;

      // Waystone Portal near the outer rim of Sanctuary gate & inside the biome
      const portalPos = new THREE.Vector3(
        Math.cos(rad) * (biome.distance - 22),
        this.getHeightAt(Math.cos(rad) * (biome.distance - 22), Math.sin(rad) * (biome.distance - 22)),
        Math.sin(rad) * (biome.distance - 22),
      );
      this.createBiomePortal(biome, portalPos);

      // Populate distinctive biome scenery
      switch (biome.id) {
        case 'forgotten_forest':
          this.populateForgottenForest(center);
          break;
        case 'dragon_valley':
          this.populateDragonValley(center);
          break;
        case 'frozen_mountains':
          this.populateFrozenMountains(center);
          break;
        case 'infernal_lands':
          this.populateInfernalLands(center);
          break;
        case 'ancient_ruins':
          this.populateAncientRuins(center);
          break;
        case 'shadow_realm':
          this.populateShadowRealm(center);
          break;
      }
    }
  }

  private createBiomePortal(biome: BiomeConfig, pos: THREE.Vector3): void {
    const group = new THREE.Group();
    group.position.copy(pos);

    const frameMat = new THREE.MeshStandardMaterial({
      color: 0x1f1c2c,
      roughness: 0.6,
      metalness: 0.4,
    });
    const frame = new THREE.Mesh(new THREE.TorusGeometry(2.6, 0.32, 8, 24), frameMat);
    frame.position.y = 2.8;
    frame.castShadow = true;
    group.add(frame);

    const ringMat = new THREE.MeshBasicMaterial({
      color: biome.accentColor,
      transparent: true,
      opacity: 0.55,
      side: THREE.DoubleSide,
      blending: THREE.AdditiveBlending,
    });
    const portalDisc = new THREE.Mesh(new THREE.CircleGeometry(2.3, 24), ringMat);
    portalDisc.position.y = 2.8;
    group.add(portalDisc);

    group.lookAt(0, pos.y + 2.8, 0);
    this.worldGroup.add(group);
    this.portals.push({ biome, position: pos, ringMesh: portalDisc });
  }

  private populateForgottenForest(center: THREE.Vector3): void {
    const trunkMat = new THREE.MeshStandardMaterial({ color: 0x261c17, roughness: 0.95 });
    const leafMat = new THREE.MeshStandardMaterial({ color: 0x102e20, roughness: 0.88 });
    const mushMat = new THREE.MeshStandardMaterial({
      color: 0x34d399,
      emissive: 0x10b981,
      emissiveIntensity: 1.8,
    });

    for (let i = 0; i < 38; i++) {
      const a = Math.random() * Math.PI * 2;
      const r = 15 + Math.random() * 42;
      const x = center.x + Math.cos(a) * r;
      const z = center.z + Math.sin(a) * r;
      const y = this.getHeightAt(x, z);

      const tree = new THREE.Group();
      tree.position.set(x, y, z);

      const h = 6 + Math.random() * 6;
      const trunk = new THREE.Mesh(new THREE.CylinderGeometry(0.35, 0.75, h, 7), trunkMat);
      trunk.position.y = h / 2;
      trunk.rotation.z = (Math.random() - 0.5) * 0.14;
      trunk.castShadow = true;
      tree.add(trunk);

      const crown = new THREE.Mesh(new THREE.DodecahedronGeometry(2.6 + Math.random() * 1.4, 1), leafMat);
      crown.position.y = h + 1.0;
      crown.scale.set(1.2, 0.85, 1.2);
      crown.castShadow = true;
      tree.add(crown);

      if (i % 3 === 0) {
        const mush = new THREE.Mesh(new THREE.ConeGeometry(0.45, 0.5, 6), mushMat);
        mush.position.set(1.1, 0.35, 0.5);
        tree.add(mush);
      }

      this.worldGroup.add(tree);
    }
  }

  private populateDragonValley(center: THREE.Vector3): void {
    const rockMat = new THREE.MeshStandardMaterial({ color: 0x1c1719, roughness: 0.82, metalness: 0.2 });
    const boneMat = new THREE.MeshStandardMaterial({ color: 0xd6cfc2, roughness: 0.7 });

    for (let i = 0; i < 24; i++) {
      const a = Math.random() * Math.PI * 2;
      const r = 16 + Math.random() * 42;
      const x = center.x + Math.cos(a) * r;
      const z = center.z + Math.sin(a) * r;
      const y = this.getHeightAt(x, z);

      const h = 5 + Math.random() * 11;
      const spire = new THREE.Mesh(new THREE.ConeGeometry(2.2 + Math.random() * 1.5, h, 5), rockMat);
      spire.position.set(x, y + h / 2 - 0.5, z);
      spire.rotation.set((Math.random() - 0.5) * 0.3, Math.random() * Math.PI, (Math.random() - 0.5) * 0.3);
      spire.castShadow = true;
      spire.receiveShadow = true;
      this.worldGroup.add(spire);
    }

    // Giant Dragon Ribcage landmark
    for (let r = 0; r < 6; r++) {
      const rib = new THREE.Mesh(new THREE.TorusGeometry(4.2, 0.28, 6, 16, Math.PI * 1.15), boneMat);
      rib.position.set(center.x + r * 2.2 - 5, center.y + 0.3, center.z);
      rib.rotation.y = Math.PI / 2;
      rib.rotation.z = -0.2;
      rib.castShadow = true;
      this.worldGroup.add(rib);
    }
  }

  private populateFrozenMountains(center: THREE.Vector3): void {
    const iceMat = new THREE.MeshStandardMaterial({
      color: 0xbae6fd,
      emissive: 0x0369a1,
      emissiveIntensity: 0.45,
      roughness: 0.2,
      metalness: 0.3,
      transparent: true,
      opacity: 0.88,
    });
    const peakMat = new THREE.MeshStandardMaterial({ color: 0x475569, roughness: 0.9 });

    for (let i = 0; i < 28; i++) {
      const a = Math.random() * Math.PI * 2;
      const r = 15 + Math.random() * 42;
      const x = center.x + Math.cos(a) * r;
      const z = center.z + Math.sin(a) * r;
      const y = this.getHeightAt(x, z);

      const isCrystal = i % 2 === 0;
      const h = 4 + Math.random() * 10;
      const mesh = new THREE.Mesh(
        new THREE.ConeGeometry(isCrystal ? 1.4 : 3.2, h, isCrystal ? 6 : 5),
        isCrystal ? iceMat : peakMat,
      );
      mesh.position.set(x, y + h / 2 - 0.4, z);
      mesh.castShadow = true;
      this.worldGroup.add(mesh);
    }
  }

  private populateInfernalLands(center: THREE.Vector3): void {
    const basaltMat = new THREE.MeshStandardMaterial({ color: 0x1c1211, roughness: 0.88 });
    const lavaMat = new THREE.ShaderMaterial({
      uniforms: { uTime: { value: 0 } },
      vertexShader: `
        varying vec2 vUv;
        void main() {
          vUv = uv;
          gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
        }
      `,
      fragmentShader: `
        uniform float uTime;
        varying vec2 vUv;
        void main() {
          float p1 = sin(vUv.x * 10.0 + uTime * 1.4) * cos(vUv.y * 10.0 - uTime * 1.1);
          float p2 = sin((vUv.x + vUv.y) * 16.0 - uTime * 2.0);
          float heat = smoothstep(-0.4, 0.8, p1 * 0.5 + p2 * 0.5);
          vec3 darkCrust = vec3(0.28, 0.04, 0.02);
          vec3 magma = vec3(1.0, 0.35, 0.04);
          vec3 bright = vec3(1.0, 0.85, 0.25);
          vec3 col = mix(darkCrust, magma, heat);
          col = mix(col, bright, smoothstep(0.65, 1.0, heat));
          gl_FragColor = vec4(col, 1.0);
        }
      `,
    });
    this.lavaShaderMats.push(lavaMat);

    // Molten Lava Pools
    for (let p = 0; p < 3; p++) {
      const px = center.x + (p - 1) * 18;
      const pz = center.z + (p % 2 === 0 ? 10 : -12);
      const py = this.getHeightAt(px, pz) + 0.12;
      const pool = new THREE.Mesh(new THREE.CircleGeometry(10 + p * 2, 24), lavaMat);
      pool.rotation.x = -Math.PI / 2;
      pool.position.set(px, py, pz);
      this.worldGroup.add(pool);
    }

    // Scorched Basalt Spires
    for (let i = 0; i < 20; i++) {
      const a = Math.random() * Math.PI * 2;
      const r = 14 + Math.random() * 40;
      const x = center.x + Math.cos(a) * r;
      const z = center.z + Math.sin(a) * r;
      const y = this.getHeightAt(x, z);
      const h = 4 + Math.random() * 8;
      const col = new THREE.Mesh(new THREE.CylinderGeometry(0.9, 1.6, h, 6), basaltMat);
      col.position.set(x, y + h / 2 - 0.3, z);
      col.castShadow = true;
      this.worldGroup.add(col);
    }
  }

  private populateAncientRuins(center: THREE.Vector3): void {
    const marbleMat = new THREE.MeshStandardMaterial({ color: 0x4b4c63, roughness: 0.72, metalness: 0.15 });
    const runeMat = new THREE.MeshStandardMaterial({
      color: 0x818cf8,
      emissive: 0x4f46e5,
      emissiveIntensity: 1.8,
    });

    // Broken Temple Circle of Pillars
    for (let i = 0; i < 12; i++) {
      const a = (i / 12) * Math.PI * 2;
      const r = 18;
      const x = center.x + Math.cos(a) * r;
      const z = center.z + Math.sin(a) * r;
      const y = this.getHeightAt(x, z);
      const h = 4.5 + (i % 3) * 2.5;

      const pillar = new THREE.Mesh(new THREE.CylinderGeometry(0.85, 1.0, h, 10), marbleMat);
      pillar.position.set(x, y + h / 2, z);
      pillar.castShadow = true;
      pillar.receiveShadow = true;
      this.worldGroup.add(pillar);

      if (i % 2 === 0) {
        const floatStone = new THREE.Mesh(new THREE.OctahedronGeometry(0.7, 0), runeMat);
        floatStone.position.set(x, y + h + 1.6, z);
        this.worldGroup.add(floatStone);
        this.floatingRunes.push(floatStone);
      }
    }
  }

  private populateShadowRealm(center: THREE.Vector3): void {
    const voidMat = new THREE.MeshStandardMaterial({ color: 0x10081f, roughness: 0.5, metalness: 0.5 });
    const riftMat = new THREE.MeshStandardMaterial({
      color: 0xc084fc,
      emissive: 0x9333ea,
      emissiveIntensity: 2.2,
    });

    for (let i = 0; i < 24; i++) {
      const a = Math.random() * Math.PI * 2;
      const r = 16 + Math.random() * 40;
      const x = center.x + Math.cos(a) * r;
      const z = center.z + Math.sin(a) * r;
      const y = this.getHeightAt(x, z);

      const h = 5 + Math.random() * 9;
      const monolith = new THREE.Mesh(new THREE.BoxGeometry(1.5, h, 1.5), voidMat);
      monolith.position.set(x, y + h / 2, z);
      monolith.rotation.y = Math.random() * Math.PI;
      monolith.rotation.z = (Math.random() - 0.5) * 0.25;
      monolith.castShadow = true;
      this.worldGroup.add(monolith);

      if (i % 3 === 0) {
        const shard = new THREE.Mesh(new THREE.OctahedronGeometry(0.8, 0), riftMat);
        shard.position.set(x, y + h + 1.8, z);
        this.worldGroup.add(shard);
        this.floatingRunes.push(shard);
      }
    }
  }

  // Sanctuary Core state methods
  public getCoreHp(): number {
    return this.coreHp;
  }

  public getCoreMaxHp(): number {
    return this.coreMaxHp;
  }

  public getCoreLevel(): number {
    return this.coreLevel;
  }

  public damageCore(amount: number): boolean {
    this.coreHp = Math.max(0, this.coreHp - amount);
    this.refreshCoreVisuals();
    return this.coreHp <= 0;
  }

  public healCore(amount: number): void {
    this.coreHp = Math.min(this.coreMaxHp, this.coreHp + amount);
    this.refreshCoreVisuals();
  }

  public upgradeCore(): void {
    this.coreLevel += 1;
    this.coreMaxHp += 750;
    this.coreHp = Math.min(this.coreMaxHp, this.coreHp + 750);
    this.coreCrystal.scale.multiplyScalar(1.06);
    this.refreshCoreVisuals();
  }

  public resetCore(): void {
    this.coreLevel = 1;
    this.coreMaxHp = 2500;
    this.coreHp = 2500;
    this.coreCrystal.scale.set(1, 1, 1);
    this.refreshCoreVisuals();
  }

  private refreshCoreVisuals(): void {
    const ratio = this.coreHp / this.coreMaxHp;
    const mat = this.coreCrystal.material as THREE.MeshStandardMaterial;
    const crackMat = this.coreCracks.material as THREE.MeshBasicMaterial;

    if (ratio > 0.55) {
      mat.color.setHex(0x38bdf8);
      mat.emissive.setHex(0x7c3aed);
      this.coreLight.color.setHex(0x8b5cf6);
      crackMat.opacity = 0;
    } else if (ratio > 0.25) {
      mat.color.setHex(0xf59e0b);
      mat.emissive.setHex(0xb45309);
      this.coreLight.color.setHex(0xf59e0b);
      crackMat.opacity = 0.35;
    } else {
      mat.color.setHex(0xef4444);
      mat.emissive.setHex(0x991b1b);
      this.coreLight.color.setHex(0xef4444);
      crackMat.opacity = 0.75;
    }
  }

  public update(elapsed: number): void {
    const ratio = this.coreHp / this.coreMaxHp;
    const bob = Math.sin(elapsed * 2.0) * 0.35;
    this.coreCrystal.position.y = 6.2 + bob;
    this.coreCrystal.rotation.y = elapsed * 0.6;
    this.coreInnerCrystal.position.y = 6.2 + bob;
    this.coreInnerCrystal.rotation.y = -elapsed * 1.1;
    this.coreCracks.position.y = 6.2 + bob;
    this.coreCracks.rotation.y = elapsed * 0.6;

    this.coreRings.forEach((ring, i) => {
      ring.position.y = 6.2 + bob;
      ring.rotation.x += 0.012 * (i % 2 === 0 ? 1 : -1);
      ring.rotation.y += 0.015 * (i + 1) * 0.5;
    });

    this.coreBeam.rotation.y = elapsed * 0.5;
    this.coreLight.intensity = (ratio < 0.3 ? 16 + Math.sin(elapsed * 12) * 8 : 26) + Math.sin(elapsed * 3) * 3;

    for (const m of this.lavaShaderMats) {
      m.uniforms.uTime.value = elapsed;
    }

    for (let i = 0; i < this.floatingRunes.length; i++) {
      const r = this.floatingRunes[i];
      r.rotation.y = elapsed * 1.4 + i;
      r.position.y += Math.sin(elapsed * 2.5 + i) * 0.004;
    }

    for (let i = 0; i < this.torchLights.length; i++) {
      this.torchLights[i].intensity = 8 + Math.sin(elapsed * 9 + i * 2) * 1.8;
    }

    for (const p of this.portals) {
      p.ringMesh.rotation.z = elapsed * 0.8;
    }
  }
}
