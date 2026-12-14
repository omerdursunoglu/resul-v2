import * as THREE from 'three';
import { BIOMES, BiomeConfig } from '../data/enemies';
import { AssetManager, EnvKey } from '../engine/AssetManager';
import { ProceduralPBR } from '../engine/ProceduralPBR';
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
  public readonly cameraObstacles: THREE.Object3D[] = [];

  private coreCrystal!: THREE.Mesh;
  private coreInnerCrystal!: THREE.Mesh;
  private coreRings: THREE.Mesh[] = [];
  private coreLight!: THREE.PointLight;
  private coreBeam!: THREE.Mesh;
  private coreCracks!: THREE.Mesh;
  private coreShieldDome!: THREE.Mesh;
  private lavaShaderMats: THREE.ShaderMaterial[] = [];
  private floatingRunes: THREE.Object3D[] = [];
  private torchLights: THREE.PointLight[] = [];
  private emberStreams: { points: THREE.Points; origin: THREE.Vector3 }[] = [];

  private coreMaxHp = 2500;
  private coreHp = 2500;
  private coreLevel = 1;

  constructor(scene: THREE.Scene) {
    scene.add(this.worldGroup);
    this.buildTerrain();
    this.buildHorizonMountains();
    this.buildSanctuaryFortress();
    this.buildSanctuaryCore();
    this.buildAllBiomes();
  }

  public getHeightAt(x: number, z: number): number {
    const dist = Math.hypot(x, z);
    if (dist < 10.5) return 0.75; // Raised Sanctuary Core Dais
    if (dist < 36) return 0.0; // Flat Sanctuary Courtyard

    const blend = Math.min(1, (dist - 36) / 26);

    // Multi-octave organic terrain height
    const n1 = Math.sin(x * 0.032) * Math.cos(z * 0.032) * 2.6;
    const n2 = Math.sin(x * 0.075 + 1.3) * Math.sin(z * 0.068 - 0.5) * 1.15;
    const n3 = Math.cos((x + z) * 0.14) * 0.35;

    // Infernal Lands volcanic caldera depression + elevated ridges around (-120, 0)
    const infDx = x + 120;
    const infDz = z;
    const infDist = Math.hypot(infDx, infDz);
    let infernalDelta = 0;
    if (infDist < 62) {
      // Depressed central magma channel + elevated outer rim & safe combat plateau
      const caldera = Math.exp(-(infDist * infDist) / (2 * 24 * 24)) * -1.45;
      const rim = Math.exp(-Math.pow(infDist - 42, 2) / (2 * 10 * 10)) * 3.4;
      // Flatten central boss battle ridge slightly around (-115, 16)
      const arenaDist = Math.hypot(x + 112, z - 16);
      const arenaFlatten = Math.exp(-(arenaDist * arenaDist) / (2 * 14 * 14)) * 1.4;
      infernalDelta = caldera + rim + arenaFlatten;
    }

    // Dragon Valley canyon ridges around (60 deg, 120) -> (60, 103.9)
    const dvDist = Math.hypot(x - 60, z - 104);
    const dvDelta = dvDist < 55 ? Math.exp(-Math.pow(dvDist - 35, 2) / (2 * 11 * 11)) * 3.8 : 0;

    // Frozen Mountains peaks around (120 deg, 120) -> (-60, 103.9)
    const fmDist = Math.hypot(x + 60, z - 104);
    const fmDelta = fmDist < 58 ? Math.exp(-(fmDist * fmDist) / (2 * 28 * 28)) * 2.6 : 0;

    // Outer world boundary mountain slope
    const outerRim = dist > 168 ? (dist - 168) * 0.45 : 0;

    return (n1 + n2 + n3 + infernalDelta + dvDelta + fmDelta + outerRim) * blend;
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

  /** Safe elevated landing platform near the biome portal, away from lava and boss spawns. */
  public getSafeBiomeLanding(biome: BiomeConfig): THREE.Vector3 {
    const rad = (biome.angleDeg * Math.PI) / 180;
    const dist = biome.distance - 28;
    const x = Math.cos(rad) * dist;
    const z = Math.sin(rad) * dist;
    return new THREE.Vector3(x, this.getHeightAt(x, z) + 0.15, z);
  }

  private placeEnvGLB(
    key: EnvKey,
    pos: THREE.Vector3,
    scale: number | [number, number, number],
    rotY = 0,
    isObstacle = false,
    tintHex?: number,
  ): THREE.Object3D | null {
    const obj = AssetManager.cloneEnvModel(key);
    if (!obj) return null;
    obj.position.copy(pos);
    if (typeof scale === 'number') obj.scale.setScalar(scale);
    else obj.scale.set(scale[0], scale[1], scale[2]);
    obj.rotation.y = rotY;
    if (tintHex !== undefined) {
      const tint = new THREE.Color(tintHex);
      obj.traverse((ch) => {
        if ((ch as THREE.Mesh).isMesh) {
          const m = ch as THREE.Mesh;
          if (Array.isArray(m.material)) {
            m.material = m.material.map((sub) => {
              const c = sub.clone() as THREE.MeshStandardMaterial;
              if (c.color) c.color.lerp(tint, 0.55);
              return c;
            });
          } else if (m.material) {
            const c = m.material.clone() as THREE.MeshStandardMaterial;
            if (c.color) c.color.lerp(tint, 0.55);
            m.material = c;
          }
        }
      });
    }
    this.worldGroup.add(obj);
    if (isObstacle) this.cameraObstacles.push(obj);
    return obj;
  }

  private buildTerrain(): void {
    const size = 430;
    const segs = 168;
    const geo = new THREE.PlaneGeometry(size, size, segs, segs);
    geo.rotateX(-Math.PI / 2);

    const pos = geo.attributes.position as THREE.BufferAttribute;
    const colors = new Float32Array(pos.count * 3);
    const cSanctuary = new THREE.Color(0x4b4768); // rich lit slate stone, never black!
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
        if (dist > 30 || (dist > 10.5 && dist < 13.5)) {
          cTemp.lerp(new THREE.Color(0x6d52a8), 0.32);
        }
      } else {
        const blend = Math.min(1, (dist - 40) / 26);
        cTemp.copy(cSanctuary).lerp(new THREE.Color(biome.groundColor), blend);

        // Height-based rock/ash/frost shading so elevation reads clearly!
        if (y > 2.2) {
          cTemp.lerp(new THREE.Color(biome.id === 'frozen_mountains' ? 0xdbeafe : 0x6b5c58), Math.min(0.45, (y - 2.0) * 0.12));
        } else if (y < -0.4 && biome.id === 'infernal_lands') {
          cTemp.lerp(new THREE.Color(0x992b14), 0.45);
        }

        // Cobblestone road trails leading from Sanctuary gates into each biome!
        const rad = (biome.angleDeg * Math.PI) / 180;
        const dirX = Math.cos(rad);
        const dirZ = Math.sin(rad);
        const perp = Math.abs(-dirZ * x + dirX * z);
        const along = dirX * x + dirZ * z;
        if (along > 32 && along < biome.distance - 14 && perp < 3.8) {
          const roadMix = 1 - perp / 3.8;
          cTemp.lerp(new THREE.Color(0x645c7a), roadMix * 0.55);
        }

        const noise = (Math.sin(x * 0.16) * Math.cos(z * 0.18) + 1) * 0.04;
        cTemp.offsetHSL(0, 0, noise - 0.02);
      }

      colors[i * 3] = cTemp.r;
      colors[i * 3 + 1] = cTemp.g;
      colors[i * 3 + 2] = cTemp.b;
    }

    geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
    geo.computeVertexNormals();

    const pbr = ProceduralPBR.getTerrainDetailSet(32);
    const mat = new THREE.MeshStandardMaterial({
      vertexColors: true,
      map: pbr.map,
      normalMap: pbr.normalMap,
      normalScale: new THREE.Vector2(0.85, 0.85),
      roughnessMap: pbr.roughnessMap,
      roughness: 0.88,
      metalness: 0.06,
    });
    const terrain = new THREE.Mesh(geo, mat);
    terrain.receiveShadow = true;
    this.worldGroup.add(terrain);
  }

  private buildHorizonMountains(): void {
    const mMat = new THREE.MeshStandardMaterial({
      color: 0x2c2444,
      roughness: 0.92,
      metalness: 0.05,
    });
    const count = 42;
    for (let i = 0; i < count; i++) {
      const a = (i / count) * Math.PI * 2 + (Math.random() - 0.5) * 0.08;
      const r = 212 + (i % 3) * 14;
      const h = 28 + (i % 5) * 11 + Math.random() * 14;
      const w = 22 + (i % 4) * 6;
      const geo = new THREE.ConeGeometry(w, h, 5 + (i % 3));
      const pos = geo.attributes.position as THREE.BufferAttribute;
      for (let v = 0; v < pos.count; v++) {
        pos.setX(v, pos.getX(v) + Math.sin(v * 2.1 + i) * 1.4);
        pos.setZ(v, pos.getZ(v) + Math.cos(v * 1.7 + i) * 1.4);
      }
      geo.computeVertexNormals();
      const peak = new THREE.Mesh(geo, mMat);
      peak.position.set(Math.cos(a) * r, h * 0.42 - 2, Math.sin(a) * r);
      peak.rotation.y = Math.random() * Math.PI;
      this.worldGroup.add(peak);
    }
  }

  private buildSanctuaryFortress(): void {
    const stonePBR = ProceduralPBR.getSanctuaryStoneSet(10);
    const stoneMat = new THREE.MeshStandardMaterial({
      color: 0x625c82,
      map: stonePBR.map,
      normalMap: stonePBR.normalMap,
      normalScale: new THREE.Vector2(0.9, 0.9),
      roughnessMap: stonePBR.roughnessMap,
      roughness: 0.78,
      metalness: 0.14,
    });
    const darkTrimMat = new THREE.MeshStandardMaterial({
      color: 0x3b3556,
      roughness: 0.55,
      metalness: 0.42,
    });
    const goldTrimMat = new THREE.MeshStandardMaterial({
      color: 0xd4a853,
      roughness: 0.32,
      metalness: 0.78,
    });
    const runeMat = new THREE.MeshStandardMaterial({
      color: 0x38bdf8,
      emissive: 0x6366f1,
      emissiveIntensity: 1.5,
      roughness: 0.25,
    });

    // Paved Sanctuary Plaza Circle with textured stone
    const plaza = new THREE.Mesh(new THREE.CylinderGeometry(34.5, 35.2, 0.28, 64), stoneMat);
    plaza.position.y = 0.04;
    plaza.receiveShadow = true;
    this.worldGroup.add(plaza);

    // Glowing Arcane Runic Ring around the Dais
    const ringGeo = new THREE.RingGeometry(11.4, 12.2, 72);
    ringGeo.rotateX(-Math.PI / 2);
    const ring = new THREE.Mesh(ringGeo, runeMat);
    ring.position.y = 0.2;
    this.worldGroup.add(ring);

    // Outer Gold Trim Ring
    const outerRingGeo = new THREE.RingGeometry(28.6, 29.1, 72);
    outerRingGeo.rotateX(-Math.PI / 2);
    const outerRing = new THREE.Mesh(outerRingGeo, goldTrimMat);
    outerRing.position.y = 0.2;
    this.worldGroup.add(outerRing);

    // 6 Gateway Arches + Banners + Torches + Curved Bastion Walls
    const wallRadius = 33.8;
    const totalSegments = 36;
    for (let i = 0; i < totalSegments; i++) {
      const deg = (i / totalSegments) * 360;
      const mod60 = ((deg % 60) + 60) % 60;
      const isGate = mod60 < 9 || mod60 > 51;
      const rad = (deg * Math.PI) / 180;
      const wx = Math.cos(rad) * wallRadius;
      const wz = Math.sin(rad) * wallRadius;

      if (isGate) {
        if (mod60 < 1) {
          // Place grand GLB Archway facing outward at each of the 6 biome gateways
          this.placeEnvGLB('arch', new THREE.Vector3(wx, 0.15, wz), 2.3, -rad + Math.PI / 2, true, 0x7a74a8);
          this.placeEnvGLB('torch', new THREE.Vector3(Math.cos(rad + 0.1) * 32.5, 0.2, Math.sin(rad + 0.1) * 32.5), 1.4, -rad, false);
          this.placeEnvGLB('torch', new THREE.Vector3(Math.cos(rad - 0.1) * 32.5, 0.2, Math.sin(rad - 0.1) * 32.5), 1.4, -rad, false);
        }
        continue;
      }

      const wall = new THREE.Mesh(new THREE.BoxGeometry(2.2, 5.2, 5.9), stoneMat);
      wall.position.set(wx, 2.6, wz);
      wall.rotation.y = -rad;
      wall.castShadow = true;
      wall.receiveShadow = true;
      this.worldGroup.add(wall);
      this.cameraObstacles.push(wall);

      if (i % 2 === 0) {
        const merlon = new THREE.Mesh(new THREE.BoxGeometry(2.4, 1.2, 2.2), darkTrimMat);
        merlon.position.set(wx, 5.8, wz);
        merlon.rotation.y = -rad;
        merlon.castShadow = true;
        this.worldGroup.add(merlon);
      }
    }

    // 6 Sanctuary Bastion Towers with warm golden brazier lights + banners + columns
    for (let i = 0; i < 6; i++) {
      const deg = i * 60 + 30;
      const rad = (deg * Math.PI) / 180;
      const tx = Math.cos(rad) * 34.5;
      const tz = Math.sin(rad) * 34.5;

      const tower = new THREE.Mesh(new THREE.CylinderGeometry(2.6, 3.3, 12.5, 10), darkTrimMat);
      tower.position.set(tx, 6.25, tz);
      tower.castShadow = true;
      tower.receiveShadow = true;
      this.worldGroup.add(tower);
      this.cameraObstacles.push(tower);

      const roof = new THREE.Mesh(new THREE.ConeGeometry(3.5, 4.4, 10), goldTrimMat);
      roof.position.set(tx, 14.6, tz);
      roof.castShadow = true;
      this.worldGroup.add(roof);

      const beacon = new THREE.Mesh(new THREE.OctahedronGeometry(0.85, 0), runeMat);
      beacon.position.set(tx, 17.6, tz);
      this.worldGroup.add(beacon);
      this.floatingRunes.push(beacon);

      // Inner courtyard decorative columns & banners
      const colPos = new THREE.Vector3(Math.cos(rad) * 21.5, 0.15, Math.sin(rad) * 21.5);
      this.placeEnvGLB('column', colPos, 1.65, -rad, true, 0x8078b0);
      this.placeEnvGLB('banner', new THREE.Vector3(Math.cos(rad) * 20.0, 0.15, Math.sin(rad) * 20.0), 1.55, -rad + Math.PI / 2, false);

      const tl = new THREE.PointLight(i % 2 === 0 ? 0xfbbf24 : 0x38bdf8, 12, 34);
      tl.position.set(tx, 11.5, tz);
      this.worldGroup.add(tl);
      this.torchLights.push(tl);
    }

    // Dais stairs facing front (+Z) & back (-Z)
    this.placeEnvGLB('stairs', new THREE.Vector3(0, 0.15, 10.6), 1.45, Math.PI, false, 0x827aa8);
    this.placeEnvGLB('stairs', new THREE.Vector3(0, 0.15, -10.6), 1.45, 0, false, 0x827aa8);
  }

  private buildSanctuaryCore(): void {
    this.coreGroup.position.set(0, 0, 0);
    this.worldGroup.add(this.coreGroup);

    const pedMat = new THREE.MeshStandardMaterial({
      color: 0x453f66,
      roughness: 0.45,
      metalness: 0.55,
    });
    const goldMat = new THREE.MeshStandardMaterial({
      color: 0xfbbf24,
      roughness: 0.25,
      metalness: 0.85,
    });

    const dais = new THREE.Mesh(new THREE.CylinderGeometry(10.2, 11.0, 0.75, 24), pedMat);
    dais.position.y = 0.375;
    dais.receiveShadow = true;
    dais.castShadow = true;
    this.coreGroup.add(dais);

    const base1 = new THREE.Mesh(new THREE.CylinderGeometry(4.2, 5.2, 1.0, 8), pedMat);
    base1.position.y = 1.25;
    base1.receiveShadow = true;
    base1.castShadow = true;
    this.coreGroup.add(base1);

    const base2 = new THREE.Mesh(new THREE.CylinderGeometry(2.6, 3.6, 1.2, 8), goldMat);
    base2.position.y = 2.35;
    base2.receiveShadow = true;
    base2.castShadow = true;
    this.coreGroup.add(base2);

    const crystalGeo = new THREE.OctahedronGeometry(2.4, 1);
    crystalGeo.scale(0.85, 1.9, 0.85);
    const crystalMat = new THREE.MeshStandardMaterial({
      color: 0x38bdf8,
      emissive: 0x0ea5e9,
      emissiveIntensity: 1.8,
      roughness: 0.12,
      metalness: 0.25,
      transparent: true,
      opacity: 0.94,
    });
    this.coreCrystal = new THREE.Mesh(crystalGeo, crystalMat);
    this.coreCrystal.position.y = 7.0;
    this.coreCrystal.castShadow = true;
    this.coreGroup.add(this.coreCrystal);

    const innerGeo = new THREE.OctahedronGeometry(1.15, 0);
    innerGeo.scale(0.8, 1.8, 0.8);
    this.coreInnerCrystal = new THREE.Mesh(innerGeo, new THREE.MeshBasicMaterial({ color: 0xfef9c3 }));
    this.coreInnerCrystal.position.y = 7.0;
    this.coreGroup.add(this.coreInnerCrystal);

    const crackMat = new THREE.MeshBasicMaterial({
      color: 0xef4444,
      wireframe: true,
      transparent: true,
      opacity: 0,
    });
    this.coreCracks = new THREE.Mesh(crystalGeo.clone(), crackMat);
    this.coreCracks.scale.setScalar(1.04);
    this.coreCracks.position.y = 7.0;
    this.coreGroup.add(this.coreCracks);

    for (let i = 0; i < 3; i++) {
      const rGeo = new THREE.TorusGeometry(3.5 + i * 0.95, 0.085, 8, 48);
      const rMat = new THREE.MeshStandardMaterial({
        color: i === 1 ? 0xfbbf24 : 0x38bdf8,
        emissive: i === 1 ? 0xd97706 : 0x0284c7,
        emissiveIntensity: 1.6,
        metalness: 0.7,
        roughness: 0.2,
      });
      const ring = new THREE.Mesh(rGeo, rMat);
      ring.position.y = 7.0;
      ring.rotation.x = Math.PI / 3 + i * 0.5;
      ring.rotation.y = i * 0.8;
      this.coreGroup.add(ring);
      this.coreRings.push(ring);
    }

    // Translucent Protective Sanctuary Shield Dome (smooth energy shell, no wireframe)
    this.coreShieldDome = new THREE.Mesh(
      new THREE.SphereGeometry(12.2, 32, 20, 0, Math.PI * 2, 0, Math.PI * 0.48),
      new THREE.MeshBasicMaterial({
        color: 0x38bdf8,
        transparent: true,
        opacity: 0.05,
        side: THREE.DoubleSide,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      }),
    );
    this.coreShieldDome.position.y = 0.2;
    this.coreGroup.add(this.coreShieldDome);

    const beamGeo = new THREE.CylinderGeometry(0.55, 1.45, 44, 16, 1, true);
    const beamMat = new THREE.MeshBasicMaterial({
      color: 0x38bdf8,
      transparent: true,
      opacity: 0.2,
      side: THREE.DoubleSide,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    this.coreBeam = new THREE.Mesh(beamGeo, beamMat);
    this.coreBeam.position.y = 26;
    this.coreGroup.add(this.coreBeam);

    this.coreLight = new THREE.PointLight(0x60a5fa, 34, 56);
    this.coreLight.position.set(0, 7.5, 0);
    this.coreGroup.add(this.coreLight);
  }

  private buildAllBiomes(): void {
    for (const biome of BIOMES) {
      const center = this.getBiomeCenter(biome);
      const portalPos = this.getSafeBiomeLanding(biome);
      // Offset portal 12.5m to the side so it frames the vista cleanly without obstructing camera view
      const rad = (biome.angleDeg * Math.PI) / 180;
      const sideOffset = new THREE.Vector3(-Math.sin(rad) * 12.5, 0, Math.cos(rad) * 12.5);
      const pPos = portalPos.clone().add(sideOffset);
      pPos.y = this.getHeightAt(pPos.x, pPos.z);
      this.createBiomePortal(biome, pPos);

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
          this.populateInfernalLands(center, portalPos);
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
      color: 0x3b3556,
      roughness: 0.5,
      metalness: 0.55,
    });
    const frame = new THREE.Mesh(new THREE.TorusGeometry(1.85, 0.24, 10, 28), frameMat);
    frame.position.y = 2.15;
    frame.castShadow = true;
    group.add(frame);

    const ringMat = new THREE.MeshBasicMaterial({
      color: biome.accentColor,
      transparent: true,
      opacity: 0.36,
      side: THREE.DoubleSide,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    const portalDisc = new THREE.Mesh(new THREE.CircleGeometry(1.62, 24), ringMat);
    portalDisc.position.y = 2.15;
    group.add(portalDisc);

    group.lookAt(0, pos.y + 2.15, 0);
    this.worldGroup.add(group);
    this.cameraObstacles.push(frame);
    this.portals.push({ biome, position: pos, ringMesh: portalDisc });
  }

  private populateForgottenForest(center: THREE.Vector3): void {
    const mushMat = new THREE.MeshStandardMaterial({
      color: 0x34d399,
      emissive: 0x10b981,
      emissiveIntensity: 1.6,
    });

    for (let i = 0; i < 36; i++) {
      const a = Math.random() * Math.PI * 2;
      const r = 14 + Math.random() * 42;
      const x = center.x + Math.cos(a) * r;
      const z = center.z + Math.sin(a) * r;
      const y = this.getHeightAt(x, z);

      const treeKey: EnvKey = i % 3 === 0 ? 'dead_tree' : 'pine_tree';
      const s = 1.6 + Math.random() * 1.4;
      this.placeEnvGLB(treeKey, new THREE.Vector3(x, y - 0.2, z), s, Math.random() * Math.PI * 2, i % 4 === 0, 0x265c42);

      if (i % 5 === 0) {
        this.placeEnvGLB('rock_3', new THREE.Vector3(x + 2, y, z - 1), 1.4 + Math.random(), Math.random() * Math.PI, false, 0x3c5244);
        const mush = new THREE.Mesh(new THREE.ConeGeometry(0.45, 0.55, 6), mushMat);
        mush.position.set(x + 1.1, y + 0.3, z + 0.6);
        this.worldGroup.add(mush);
      }
    }
  }

  private populateDragonValley(center: THREE.Vector3): void {
    const boneMat = new THREE.MeshStandardMaterial({ color: 0xa69882, roughness: 0.84, metalness: 0.05 });

    for (let i = 0; i < 24; i++) {
      const a = Math.random() * Math.PI * 2;
      const r = 16 + Math.random() * 44;
      const x = center.x + Math.cos(a) * r;
      const z = center.z + Math.sin(a) * r;
      const y = this.getHeightAt(x, z);
      const rk: EnvKey = i % 3 === 0 ? 'rock_1' : i % 3 === 1 ? 'rock_3' : 'rock_5';
      this.placeEnvGLB(rk, new THREE.Vector3(x, y - 0.3, z), [2.5 + Math.random() * 2, 3.2 + Math.random() * 4, 2.5 + Math.random() * 2], Math.random() * Math.PI, i % 3 === 0, 0x524038);
    }

    // Giant Ancient Dragon Ribcage Landmark anchored into volcanic rock
    for (let r = 0; r < 6; r++) {
      const rx = center.x + r * 2.4 - 6;
      const ry = this.getHeightAt(rx, center.z);
      const rib = new THREE.Mesh(new THREE.TorusGeometry(4.4, 0.32, 8, 18, Math.PI * 1.15), boneMat);
      rib.position.set(rx, ry - 0.15, center.z);
      rib.rotation.y = Math.PI / 2;
      rib.rotation.z = -0.22;
      rib.castShadow = true;
      this.worldGroup.add(rib);
    }
    this.placeEnvGLB('skull', new THREE.Vector3(center.x + 8.5, center.y + 0.3, center.z), 3.4, Math.PI / 2, true, 0xa69882);
  }

  private populateFrozenMountains(center: THREE.Vector3): void {
    for (let i = 0; i < 32; i++) {
      const a = Math.random() * Math.PI * 2;
      const r = 14 + Math.random() * 44;
      const x = center.x + Math.cos(a) * r;
      const z = center.z + Math.sin(a) * r;
      const y = this.getHeightAt(x, z);

      if (i % 3 === 0) {
        this.placeEnvGLB('crystal', new THREE.Vector3(x, y - 0.1, z), 1.8 + Math.random() * 1.5, Math.random() * Math.PI, false, 0x7dd3fc);
      } else if (i % 3 === 1) {
        this.placeEnvGLB('pine_snow', new THREE.Vector3(x, y - 0.2, z), 1.7 + Math.random() * 1.2, Math.random() * Math.PI, false);
      } else {
        this.placeEnvGLB('rock_snow', new THREE.Vector3(x, y - 0.2, z), 2.2 + Math.random() * 2.2, Math.random() * Math.PI, true);
      }
    }
  }

  private populateInfernalLands(center: THREE.Vector3, safeLanding: THREE.Vector3): void {
    // Rich multi-layered volcanic magma shader (cooling crust plates + glowing thermal cracks)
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
          vec2 uv = vUv * 4.5;
          float p1 = sin(uv.x * 3.1 + uTime * 0.9) * cos(uv.y * 3.1 - uTime * 0.7);
          float p2 = sin((uv.x + uv.y) * 5.2 - uTime * 1.3) * 0.5;
          float p3 = cos((uv.x * 7.5 - uv.y * 6.0) + uTime * 0.5) * 0.35;
          float heat = smoothstep(-0.35, 0.75, p1 * 0.5 + p2 + p3);
          float edgeFade = smoothstep(0.5, 0.36, length(vUv - 0.5));
          vec3 crust = vec3(0.16, 0.06, 0.05);
          vec3 lavaRed = vec3(0.95, 0.24, 0.03);
          vec3 lavaGold = vec3(1.0, 0.76, 0.20);
          vec3 col = mix(crust, lavaRed, heat);
          col = mix(col, lavaGold, smoothstep(0.66, 0.98, heat));
          col *= (0.45 + 0.55 * edgeFade);
          gl_FragColor = vec4(col, 1.0);
        }
      `,
    });
    this.lavaShaderMats.push(lavaMat);

    // Sunken Volcanic Magma River & Caldera Pools (kept clear of safeLanding & Dragon Battle Arena!)
    const poolCoords: [number, number, number][] = [
      [center.x - 16, center.z - 18, 14],
      [center.x + 12, center.z - 22, 11],
      [center.x - 24, center.z + 18, 12],
    ];
    for (const [px, pz, rad] of poolCoords) {
      const py = this.getHeightAt(px, pz) + 0.22;
      const pool = new THREE.Mesh(new THREE.CircleGeometry(rad, 32), lavaMat);
      pool.rotation.x = -Math.PI / 2;
      pool.position.set(px, py, pz);
      this.worldGroup.add(pool);

      // Warm volcanic point light above lava pool to light nearby cliffs and monsters!
      const vLight = new THREE.PointLight(0xff5e1a, 24, 42);
      vLight.position.set(px, py + 4.5, pz);
      this.worldGroup.add(vLight);

      // Rising volcanic embers above lava
      this.spawnEmberStream(new THREE.Vector3(px, py + 0.5, pz));
    }

    // Flat Carved Volcanic Stone Dais UNDER safeLanding (never blocks camera!) + flanking braziers
    const daisSlab = new THREE.Mesh(
      new THREE.CylinderGeometry(4.2, 4.9, 0.36, 14),
      new THREE.MeshStandardMaterial({ color: 0x4e352e, roughness: 0.8, metalness: 0.15 }),
    );
    daisSlab.position.set(safeLanding.x, safeLanding.y - 0.14, safeLanding.z);
    daisSlab.receiveShadow = true;
    this.worldGroup.add(daisSlab);

    const ringGlow = new THREE.Mesh(
      new THREE.RingGeometry(3.4, 3.8, 28),
      new THREE.MeshBasicMaterial({ color: 0xf97316, side: THREE.DoubleSide, transparent: true, opacity: 0.6 }),
    );
    ringGlow.rotation.x = -Math.PI / 2;
    ringGlow.position.set(safeLanding.x, safeLanding.y + 0.06, safeLanding.z);
    this.worldGroup.add(ringGlow);

    this.placeEnvGLB('torch', new THREE.Vector3(safeLanding.x + 1.5, safeLanding.y, safeLanding.z + 4.4), 1.35, 0, false);
    this.placeEnvGLB('torch', new THREE.Vector3(safeLanding.x + 1.5, safeLanding.y, safeLanding.z - 4.4), 1.35, 0, false);

    // Distant Infernal Ruined Citadel Archways, Broken Pillars & Skulls framing the Battle Arena
    const arenaCenter = new THREE.Vector3(center.x + 8, this.getHeightAt(center.x + 8, center.z + 16), center.z + 16);
    this.placeEnvGLB('arch', new THREE.Vector3(arenaCenter.x - 22, arenaCenter.y, arenaCenter.z), 2.8, Math.PI / 2, true, 0x4a312c);
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * Math.PI * 2;
      const rx = arenaCenter.x + Math.cos(a) * 24;
      const rz = arenaCenter.z + Math.sin(a) * 24;
      const ry = this.getHeightAt(rx, rz);
      this.placeEnvGLB(i % 2 === 0 ? 'column_broken' : 'torch', new THREE.Vector3(rx, ry, rz), i % 2 === 0 ? 1.85 : 1.5, a, i % 2 === 0, 0x5a3e38);
    }

    // Volcanic Basalt Crags, Jagged Cliffs & Scorched Dead Trees around the Caldera Rim
    for (let i = 0; i < 28; i++) {
      const a = (i / 28) * Math.PI * 2 + Math.random() * 0.18;
      const r = 24 + Math.random() * 34;
      const x = center.x + Math.cos(a) * r;
      const z = center.z + Math.sin(a) * r;
      if (Math.hypot(x - safeLanding.x, z - safeLanding.z) < 9) continue;
      const y = this.getHeightAt(x, z);
      const rk: EnvKey = i % 3 === 0 ? 'rock_1' : i % 3 === 1 ? 'rock_3' : 'rock_5';
      this.placeEnvGLB(
        rk,
        new THREE.Vector3(x, y - 0.35, z),
        [2.2 + Math.random() * 2.2, 2.8 + Math.random() * 4.5, 2.2 + Math.random() * 2.2],
        Math.random() * Math.PI * 2,
        i % 3 === 0,
        0x4f3632,
      );
      if (i % 5 === 0) {
        this.placeEnvGLB('dead_tree', new THREE.Vector3(x + 2.5, y - 0.2, z - 2.0), 1.6 + Math.random() * 0.8, Math.random() * Math.PI, false, 0x3b2a26);
      }
      if (i % 7 === 0) {
        this.placeEnvGLB('skull', new THREE.Vector3(x - 1.5, y + 0.15, z + 1.5), 1.8, Math.random() * Math.PI, false, 0xd6c7b2);
      }
    }
  }

  private spawnEmberStream(origin: THREE.Vector3): void {
    const count = 48;
    const pos = new Float32Array(count * 3);
    for (let i = 0; i < count; i++) {
      pos[i * 3] = origin.x + (Math.random() - 0.5) * 14;
      pos[i * 3 + 1] = origin.y + Math.random() * 14;
      pos[i * 3 + 2] = origin.z + (Math.random() - 0.5) * 14;
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    const mat = new THREE.PointsMaterial({
      color: 0xff8a30,
      size: 0.42,
      transparent: true,
      opacity: 0.78,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    const points = new THREE.Points(geo, mat);
    this.worldGroup.add(points);
    this.emberStreams.push({ points, origin });
  }

  private populateAncientRuins(center: THREE.Vector3): void {
    const runeMat = new THREE.MeshStandardMaterial({
      color: 0x818cf8,
      emissive: 0x6366f1,
      emissiveIntensity: 1.8,
    });

    for (let i = 0; i < 12; i++) {
      const a = (i / 12) * Math.PI * 2;
      const r = 19;
      const x = center.x + Math.cos(a) * r;
      const z = center.z + Math.sin(a) * r;
      const y = this.getHeightAt(x, z);

      this.placeEnvGLB(i % 2 === 0 ? 'column' : 'column_broken', new THREE.Vector3(x, y, z), 1.9, a, true, 0x717596);
      if (i % 3 === 0) {
        const floatStone = new THREE.Mesh(new THREE.OctahedronGeometry(0.75, 0), runeMat);
        floatStone.position.set(x, y + 6.8, z);
        this.worldGroup.add(floatStone);
        this.floatingRunes.push(floatStone);
      }
    }
    this.placeEnvGLB('arch', new THREE.Vector3(center.x, center.y, center.z - 22), 2.5, 0, true, 0x717596);
    this.placeEnvGLB('pedestal', new THREE.Vector3(center.x, center.y, center.z), 1.6, 0, false, 0x717596);
  }

  private populateShadowRealm(center: THREE.Vector3): void {
    const riftMat = new THREE.MeshStandardMaterial({
      color: 0xd8b4fe,
      emissive: 0x9333ea,
      emissiveIntensity: 2.0,
    });

    for (let i = 0; i < 24; i++) {
      const a = Math.random() * Math.PI * 2;
      const r = 14 + Math.random() * 42;
      const x = center.x + Math.cos(a) * r;
      const z = center.z + Math.sin(a) * r;
      const y = this.getHeightAt(x, z);

      this.placeEnvGLB(i % 2 === 0 ? 'crystal' : 'column_broken', new THREE.Vector3(x, y, z), 1.7 + Math.random() * 1.2, Math.random() * Math.PI, i % 4 === 0, 0x7e22ce);
      if (i % 4 === 0) {
        const shard = new THREE.Mesh(new THREE.OctahedronGeometry(0.85, 0), riftMat);
        shard.position.set(x, y + 5.8, z);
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
      mat.emissive.setHex(0x0ea5e9);
      this.coreLight.color.setHex(0x60a5fa);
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
    this.coreCrystal.position.y = 7.0 + bob;
    this.coreCrystal.rotation.y = elapsed * 0.6;
    this.coreInnerCrystal.position.y = 7.0 + bob;
    this.coreInnerCrystal.rotation.y = -elapsed * 1.1;
    this.coreCracks.position.y = 7.0 + bob;
    this.coreCracks.rotation.y = elapsed * 0.6;

    this.coreRings.forEach((ring, i) => {
      ring.position.y = 7.0 + bob;
      ring.rotation.x += 0.012 * (i % 2 === 0 ? 1 : -1);
      ring.rotation.y += 0.015 * (i + 1) * 0.5;
    });

    this.coreShieldDome.rotation.y = elapsed * 0.06;
    this.coreBeam.rotation.y = elapsed * 0.5;
    this.coreLight.intensity = (ratio < 0.3 ? 20 + Math.sin(elapsed * 12) * 10 : 34) + Math.sin(elapsed * 3) * 4;

    for (const m of this.lavaShaderMats) {
      m.uniforms.uTime.value = elapsed;
    }

    for (let i = 0; i < this.floatingRunes.length; i++) {
      const r = this.floatingRunes[i];
      r.rotation.y = elapsed * 1.4 + i;
      r.position.y += Math.sin(elapsed * 2.5 + i) * 0.004;
    }

    for (let i = 0; i < this.torchLights.length; i++) {
      this.torchLights[i].intensity = 12 + Math.sin(elapsed * 9 + i * 2) * 2.2;
    }

    for (const p of this.portals) {
      p.ringMesh.rotation.z = elapsed * 0.8;
    }

    // Drift Infernal Lands volcanic embers upward
    for (const stream of this.emberStreams) {
      const attr = stream.points.geometry.attributes.position as THREE.BufferAttribute;
      const arr = attr.array as Float32Array;
      for (let i = 0; i < arr.length; i += 3) {
        arr[i + 1] += 0.045;
        arr[i] += Math.sin(elapsed * 2 + i) * 0.012;
        if (arr[i + 1] > stream.origin.y + 15) {
          arr[i + 1] = stream.origin.y;
          arr[i] = stream.origin.x + (Math.random() - 0.5) * 14;
          arr[i + 2] = stream.origin.z + (Math.random() - 0.5) * 14;
        }
      }
      attr.needsUpdate = true;
    }
  }
}
