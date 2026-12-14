import * as THREE from 'three';
import { EquipSlot, GameItem } from '../types/game';

export type ResulAnimState =
  | 'idle'
  | 'walk'
  | 'run'
  | 'jump'
  | 'dodge'
  | 'attack'
  | 'cast'
  | 'heavy_cast'
  | 'hit'
  | 'dead'
  | 'respawn';

export class ResulCharacter {
  public readonly root = new THREE.Group();
  public readonly position = new THREE.Vector3(0, 0, 14);
  public readonly velocity = new THREE.Vector3();

  // Third-person Camera state
  public camYaw = 0; // radians around Y
  public camPitch = 0.42;
  public camDistance = 12.5;
  private smoothCamPos = new THREE.Vector3(0, 8, 26);
  private smoothLookAt = new THREE.Vector3(0, 2.2, 14);

  // Articulated anatomical hierarchy
  private bodyPivot = new THREE.Group();
  private torso = new THREE.Group();
  private headGroup = new THREE.Group();
  private leftArm = new THREE.Group();
  private leftForearm = new THREE.Group();
  private rightArm = new THREE.Group();
  private rightForearm = new THREE.Group();
  private leftLeg = new THREE.Group();
  private leftShin = new THREE.Group();
  private rightLeg = new THREE.Group();
  private rightShin = new THREE.Group();
  private cloakMesh!: THREE.Mesh;
  private staffGroup = new THREE.Group();
  private staffCrystal!: THREE.Mesh;
  private leftHandAura!: THREE.Mesh;
  private rightHandAura!: THREE.Mesh;
  private tierCrown!: THREE.Mesh;
  private tierShoulders: THREE.Mesh[] = [];
  private respawnBeam!: THREE.Mesh;

  // Materials for live visual evolution & gear appearance
  private armorMat!: THREE.MeshStandardMaterial;
  private trimMat!: THREE.MeshStandardMaterial;
  private cloakMat!: THREE.MeshStandardMaterial;
  private staffCrystalMat!: THREE.MeshStandardMaterial;
  private handAuraMat!: THREE.MeshBasicMaterial;
  private eyeMat!: THREE.MeshBasicMaterial;

  // Movement & animation state
  public yaw = Math.PI; // Facing -Z / outward initially or toward Core
  public onGround = true;
  public animState: ResulAnimState = 'idle';
  private animTimer = 0;
  private dodgeTimer = 0;
  private dodgeCooldown = 0;
  private dodgeDir = new THREE.Vector3();
  private actionLockTimer = 0;
  private hitFlashTimer = 0;
  public invulnerableTimer = 0;
  public isDead = false;
  private respawnTimer = 0;
  public levitateHeight = 0;

  constructor(scene: THREE.Scene) {
    this.buildCharacterMesh();
    this.root.position.copy(this.position);
    scene.add(this.root);
  }

  private buildCharacterMesh(): void {
    const skinMat = new THREE.MeshStandardMaterial({
      color: 0xd8b49c,
      roughness: 0.62,
      metalness: 0.05,
    });
    const hairMat = new THREE.MeshStandardMaterial({
      color: 0x17141d,
      roughness: 0.85,
    });
    this.armorMat = new THREE.MeshStandardMaterial({
      color: 0x161224,
      roughness: 0.42,
      metalness: 0.55,
    });
    this.trimMat = new THREE.MeshStandardMaterial({
      color: 0x7e22ce,
      emissive: 0x581c87,
      emissiveIntensity: 0.9,
      roughness: 0.28,
      metalness: 0.75,
    });
    this.cloakMat = new THREE.MeshStandardMaterial({
      color: 0x1f1135,
      roughness: 0.78,
      side: THREE.DoubleSide,
    });
    this.staffCrystalMat = new THREE.MeshStandardMaterial({
      color: 0xc084fc,
      emissive: 0x9333ea,
      emissiveIntensity: 2.2,
      roughness: 0.15,
    });
    this.handAuraMat = new THREE.MeshBasicMaterial({
      color: 0xa855f7,
      transparent: true,
      opacity: 0.72,
      blending: THREE.AdditiveBlending,
    });
    this.eyeMat = new THREE.MeshBasicMaterial({ color: 0xc084fc });

    this.root.add(this.bodyPivot);

    // Pelvis / Armored Belt
    const pelvis = new THREE.Mesh(new THREE.CylinderGeometry(0.24, 0.26, 0.28, 10), this.armorMat);
    pelvis.position.y = 0.98;
    pelvis.castShadow = true;
    this.bodyPivot.add(pelvis);

    const belt = new THREE.Mesh(new THREE.CylinderGeometry(0.27, 0.27, 0.1, 10), this.trimMat);
    belt.position.y = 1.04;
    this.bodyPivot.add(belt);

    // Armored Tasset / Skirt Panels
    for (let s = -1; s <= 1; s += 2) {
      const tasset = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.45, 0.08), this.armorMat);
      tasset.position.set(s * 0.2, 0.8, 0.06);
      tasset.rotation.z = s * 0.12;
      this.bodyPivot.add(tasset);
    }

    // Torso (anatomical tapered chestplate + dark mage tunic)
    this.torso.position.y = 1.12;
    this.bodyPivot.add(this.torso);

    const chest = new THREE.Mesh(new THREE.CylinderGeometry(0.32, 0.23, 0.56, 12), this.armorMat);
    chest.position.y = 0.28;
    chest.scale.set(1.15, 1, 0.78);
    chest.castShadow = true;
    this.torso.add(chest);

    // Glowing Arcane Core Emblem on chestplate
    const emblem = new THREE.Mesh(new THREE.OctahedronGeometry(0.085, 0), this.trimMat);
    emblem.position.set(0, 0.34, 0.24);
    emblem.scale.set(0.8, 1.3, 0.5);
    this.torso.add(emblem);

    // High Dark Mage Collar
    const collar = new THREE.Mesh(
      new THREE.CylinderGeometry(0.24, 0.28, 0.18, 10, 1, true, Math.PI * 0.65, Math.PI * 1.7),
      this.trimMat,
    );
    collar.position.set(0, 0.56, -0.02);
    this.torso.add(collar);

    // Flowing Cloak attached to upper back
    const cloakGeo = new THREE.PlaneGeometry(0.95, 1.45, 6, 8);
    cloakGeo.translate(0, -0.72, 0);
    this.cloakMesh = new THREE.Mesh(cloakGeo, this.cloakMat);
    this.cloakMesh.position.set(0, 0.54, -0.21);
    this.cloakMesh.rotation.x = 0.12;
    this.cloakMesh.castShadow = true;
    this.torso.add(this.cloakMesh);

    // Neck & Detailed Head (Face, Eyes, Nose, Hair, Beard)
    const neck = new THREE.Mesh(new THREE.CylinderGeometry(0.09, 0.11, 0.14, 10), skinMat);
    neck.position.y = 0.6;
    this.torso.add(neck);

    this.headGroup.position.set(0, 0.78, 0.02);
    this.torso.add(this.headGroup);

    const cranium = new THREE.Mesh(new THREE.SphereGeometry(0.185, 16, 14), skinMat);
    cranium.scale.set(0.92, 1.08, 0.98);
    cranium.castShadow = true;
    this.headGroup.add(cranium);

    // Sculpted Jaw & Nose
    const jaw = new THREE.Mesh(new THREE.BoxGeometry(0.2, 0.12, 0.18), skinMat);
    jaw.position.set(0, -0.09, 0.04);
    this.headGroup.add(jaw);

    const nose = new THREE.Mesh(new THREE.ConeGeometry(0.028, 0.07, 4), skinMat);
    nose.rotation.x = Math.PI / 2;
    nose.position.set(0, 0.0, 0.18);
    this.headGroup.add(nose);

    // Glowing Arcane Eyes & Brows
    for (const side of [-1, 1]) {
      const eye = new THREE.Mesh(new THREE.SphereGeometry(0.022, 8, 8), this.eyeMat);
      eye.position.set(side * 0.062, 0.03, 0.158);
      this.headGroup.add(eye);

      const brow = new THREE.Mesh(new THREE.BoxGeometry(0.055, 0.016, 0.03), hairMat);
      brow.position.set(side * 0.062, 0.062, 0.16);
      brow.rotation.z = side * -0.18;
      this.headGroup.add(brow);
    }

    // Sculpted Beard & Mustache
    const beard = new THREE.Mesh(new THREE.ConeGeometry(0.11, 0.18, 7), hairMat);
    beard.rotation.x = Math.PI;
    beard.position.set(0, -0.14, 0.085);
    this.headGroup.add(beard);

    const sideBeardL = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.11, 0.1), hairMat);
    sideBeardL.position.set(-0.085, -0.07, 0.07);
    const sideBeardR = sideBeardL.clone();
    sideBeardR.position.x = 0.085;
    this.headGroup.add(sideBeardL, sideBeardR);

    // Layered Dark Hair
    const hairTop = new THREE.Mesh(new THREE.SphereGeometry(0.198, 14, 10, 0, Math.PI * 2, 0, Math.PI * 0.62), hairMat);
    hairTop.position.set(0, 0.02, -0.015);
    hairTop.rotation.x = -0.2;
    this.headGroup.add(hairTop);

    const hairBack = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.24, 0.14), hairMat);
    hairBack.position.set(0, -0.05, -0.13);
    hairBack.rotation.x = 0.15;
    this.headGroup.add(hairBack);

    // Level Evolution Crown (hidden at level 1, revealed at higher tiers)
    this.tierCrown = new THREE.Mesh(
      new THREE.TorusGeometry(0.24, 0.022, 6, 24),
      new THREE.MeshBasicMaterial({ color: 0xfde047 }),
    );
    this.tierCrown.rotation.x = Math.PI / 2;
    this.tierCrown.position.y = 0.25;
    this.tierCrown.visible = false;
    this.headGroup.add(this.tierCrown);

    // Arms + Shoulder Pauldrons + Glowing Hands + Arcane Staff
    this.leftArm.position.set(-0.4, 0.5, 0);
    this.rightArm.position.set(0.4, 0.5, 0);
    this.torso.add(this.leftArm, this.rightArm);

    for (const [armGroup, forearmGroup, side] of [
      [this.leftArm, this.leftForearm, -1],
      [this.rightArm, this.rightForearm, 1],
    ] as const) {
      // Pauldron
      const pauldron = new THREE.Mesh(new THREE.SphereGeometry(0.155, 10, 8), this.trimMat);
      pauldron.scale.set(1.1, 0.85, 1.1);
      pauldron.castShadow = true;
      armGroup.add(pauldron);
      this.tierShoulders.push(pauldron);

      // Upper arm
      const upper = new THREE.Mesh(new THREE.CylinderGeometry(0.085, 0.075, 0.34, 8), this.armorMat);
      upper.position.y = -0.18;
      upper.castShadow = true;
      armGroup.add(upper);

      forearmGroup.position.set(0, -0.35, 0);
      armGroup.add(forearmGroup);

      const lower = new THREE.Mesh(new THREE.CylinderGeometry(0.072, 0.06, 0.32, 8), this.trimMat);
      lower.position.y = -0.16;
      lower.castShadow = true;
      forearmGroup.add(lower);

      const hand = new THREE.Mesh(new THREE.SphereGeometry(0.062, 8, 8), skinMat);
      hand.position.y = -0.34;
      forearmGroup.add(hand);

      const aura = new THREE.Mesh(new THREE.SphereGeometry(0.13, 10, 10), this.handAuraMat);
      aura.position.y = -0.34;
      forearmGroup.add(aura);

      if (side === -1) this.leftHandAura = aura;
      else this.rightHandAura = aura;
    }

    // Ornate Arcane Staff in Right Hand
    this.staffGroup.position.set(0, -0.34, 0.05);
    this.staffGroup.rotation.x = Math.PI * 0.45;
    this.rightForearm.add(this.staffGroup);

    const shaft = new THREE.Mesh(
      new THREE.CylinderGeometry(0.03, 0.036, 2.25, 8),
      new THREE.MeshStandardMaterial({ color: 0x1e162e, roughness: 0.4, metalness: 0.6 }),
    );
    shaft.position.y = 0.45;
    shaft.castShadow = true;
    this.staffGroup.add(shaft);

    const cradle = new THREE.Mesh(new THREE.TorusGeometry(0.14, 0.025, 6, 16, Math.PI * 1.4), this.trimMat);
    cradle.position.y = 1.62;
    cradle.rotation.z = -Math.PI * 0.2;
    this.staffGroup.add(cradle);

    this.staffCrystal = new THREE.Mesh(new THREE.OctahedronGeometry(0.13, 0), this.staffCrystalMat);
    this.staffCrystal.scale.set(0.8, 1.45, 0.8);
    this.staffCrystal.position.y = 1.66;
    this.staffGroup.add(this.staffCrystal);

    // Legs (thigh + knee + shin + armored boots)
    this.leftLeg.position.set(-0.15, 0.92, 0);
    this.rightLeg.position.set(0.15, 0.92, 0);
    this.bodyPivot.add(this.leftLeg, this.rightLeg);

    for (const [legGroup, shinGroup] of [
      [this.leftLeg, this.leftShin],
      [this.rightLeg, this.rightShin],
    ] as const) {
      const thigh = new THREE.Mesh(new THREE.CylinderGeometry(0.105, 0.088, 0.44, 8), this.armorMat);
      thigh.position.y = -0.22;
      thigh.castShadow = true;
      legGroup.add(thigh);

      shinGroup.position.set(0, -0.45, 0);
      legGroup.add(shinGroup);

      const shin = new THREE.Mesh(new THREE.CylinderGeometry(0.085, 0.072, 0.44, 8), this.trimMat);
      shin.position.y = -0.22;
      shin.castShadow = true;
      shinGroup.add(shin);

      const boot = new THREE.Mesh(new THREE.BoxGeometry(0.13, 0.11, 0.24), this.armorMat);
      boot.position.set(0, -0.44, 0.04);
      boot.castShadow = true;
      shinGroup.add(boot);
    }

    // Respawn Light Pillar
    this.respawnBeam = new THREE.Mesh(
      new THREE.CylinderGeometry(0.9, 1.3, 18, 16, 1, true),
      new THREE.MeshBasicMaterial({
        color: 0xc084fc,
        transparent: true,
        opacity: 0,
        blending: THREE.AdditiveBlending,
        side: THREE.DoubleSide,
        depthWrite: false,
      }),
    );
    this.respawnBeam.position.y = 9;
    this.root.add(this.respawnBeam);
  }

  public applyEvolutionAndEquipment(level: number, equipped: Partial<Record<EquipSlot, GameItem>>): void {
    // Base evolution tier by Resul's level
    if (level >= 10) {
      this.tierCrown.visible = true;
      this.trimMat.color.setHex(0xf59e0b);
      this.trimMat.emissive.setHex(0xb45309);
      this.tierShoulders.forEach((p) => p.scale.set(1.35, 1.05, 1.35));
    } else if (level >= 5) {
      this.tierCrown.visible = false;
      this.trimMat.color.setHex(0xa855f7);
      this.trimMat.emissive.setHex(0x7e22ce);
      this.tierShoulders.forEach((p) => p.scale.set(1.22, 0.95, 1.22));
    } else {
      this.tierCrown.visible = false;
      this.trimMat.color.setHex(0x7e22ce);
      this.trimMat.emissive.setHex(0x581c87);
      this.tierShoulders.forEach((p) => p.scale.set(1.1, 0.85, 1.1));
    }

    // Equipped Armor tint
    if (equipped.armor) {
      if (equipped.armor.rarity === 'Mythic') {
        this.armorMat.color.setHex(0x2a0812);
        this.trimMat.color.setHex(0xef4444);
        this.trimMat.emissive.setHex(0xb91c1c);
      } else if (equipped.armor.rarity === 'Legendary') {
        this.armorMat.color.setHex(0x1f170a);
        this.trimMat.color.setHex(0xfbbf24);
        this.trimMat.emissive.setHex(0xd97706);
      } else if (equipped.armor.rarity === 'Epic') {
        this.armorMat.color.setHex(0x1b0f2e);
      } else {
        this.armorMat.color.setHex(0x161224);
      }
    }

    // Equipped Cloak tint
    if (equipped.cloak) {
      this.cloakMat.color.set(equipped.cloak.colorHex).multiplyScalar(0.35);
    }

    // Equipped Staff crystal glow
    if (equipped.staff) {
      this.staffCrystalMat.color.set(equipped.staff.colorHex);
      this.staffCrystalMat.emissive.set(equipped.staff.colorHex);
      this.handAuraMat.color.set(equipped.staff.colorHex);
    }
  }

  public triggerDodge(moveDir: THREE.Vector3): boolean {
    if (this.isDead || this.dodgeCooldown > 0 || this.dodgeTimer > 0) return false;
    this.dodgeTimer = 0.36;
    this.dodgeCooldown = 1.05;
    this.invulnerableTimer = 0.42;
    this.animState = 'dodge';
    this.animTimer = 0;
    if (moveDir.lengthSq() > 0.01) {
      this.dodgeDir.copy(moveDir).normalize();
    } else {
      this.dodgeDir.set(Math.sin(this.yaw), 0, Math.cos(this.yaw)).normalize();
    }
    return true;
  }

  public triggerJump(): boolean {
    if (this.isDead || !this.onGround || this.dodgeTimer > 0) return false;
    this.velocity.y = 11.5;
    this.onGround = false;
    this.animState = 'jump';
    return true;
  }

  public triggerAttackAnim(kind: 'attack' | 'cast' | 'heavy_cast'): void {
    if (this.isDead) return;
    this.animState = kind;
    this.animTimer = 0;
    this.actionLockTimer = kind === 'heavy_cast' ? 0.55 : 0.32;
  }

  public triggerHit(): void {
    if (this.isDead || this.invulnerableTimer > 0) return;
    this.hitFlashTimer = 0.22;
    if (this.actionLockTimer <= 0) {
      this.animState = 'hit';
      this.animTimer = 0;
      this.actionLockTimer = 0.2;
    }
  }

  public triggerDeath(): void {
    this.isDead = true;
    this.animState = 'dead';
    this.animTimer = 0;
    this.respawnTimer = 3.0;
  }

  public getForwardDirection(): THREE.Vector3 {
    return new THREE.Vector3(Math.sin(this.yaw), 0, Math.cos(this.yaw)).normalize();
  }

  public getStaffTipWorldPos(): THREE.Vector3 {
    const v = new THREE.Vector3();
    this.staffCrystal.getWorldPosition(v);
    return v;
  }

  public update(
    dt: number,
    elapsed: number,
    inputDir: THREE.Vector3,
    moveSpeedStat: number,
    getTerrainHeight: (x: number, z: number) => number,
    onRespawn: () => void,
  ): void {
    this.animTimer += dt;
    if (this.dodgeCooldown > 0) this.dodgeCooldown = Math.max(0, this.dodgeCooldown - dt);
    if (this.invulnerableTimer > 0) this.invulnerableTimer = Math.max(0, this.invulnerableTimer - dt);
    if (this.actionLockTimer > 0) this.actionLockTimer = Math.max(0, this.actionLockTimer - dt);

    // Hit flash visual feedback
    if (this.hitFlashTimer > 0) {
      this.hitFlashTimer -= dt;
      this.armorMat.emissive.setHex(0x991b1b);
      this.armorMat.emissiveIntensity = 1.2;
    } else {
      this.armorMat.emissive.setHex(0x000000);
      this.armorMat.emissiveIntensity = 0;
    }

    if (this.isDead) {
      this.respawnTimer -= dt;
      // Collapse animation
      this.bodyPivot.rotation.x = THREE.MathUtils.lerp(this.bodyPivot.rotation.x, -Math.PI / 2, dt * 6);
      this.bodyPivot.position.y = THREE.MathUtils.lerp(this.bodyPivot.position.y, 0.2, dt * 6);
      if (this.respawnTimer <= 0) {
        this.isDead = false;
        this.position.set(0, 0, 14);
        this.velocity.set(0, 0, 0);
        this.bodyPivot.rotation.set(0, 0, 0);
        this.bodyPivot.position.y = 0;
        this.animState = 'respawn';
        this.animTimer = 0;
        this.invulnerableTimer = 2.0;
        onRespawn();
      }
      this.root.position.copy(this.position);
      return;
    }

    // Respawn light beam fade
    const beamMat = this.respawnBeam.material as THREE.MeshBasicMaterial;
    if (this.animState === 'respawn') {
      beamMat.opacity = Math.max(0, 0.65 - this.animTimer * 0.55);
      if (this.animTimer > 1.2) this.animState = 'idle';
    } else {
      beamMat.opacity = 0;
    }

    // Horizontal Movement or Dodge
    const speed = 9.2 * (1 + moveSpeedStat / 100);
    if (this.dodgeTimer > 0) {
      this.dodgeTimer -= dt;
      this.position.addScaledVector(this.dodgeDir, speed * 2.25 * dt);
      this.yaw = Math.atan2(this.dodgeDir.x, this.dodgeDir.z);
    } else if (inputDir.lengthSq() > 0.001) {
      const worldDir = inputDir.clone().normalize();
      this.position.addScaledVector(worldDir, speed * dt);
      const targetYaw = Math.atan2(worldDir.x, worldDir.z);
      // Smooth angular turn
      let diff = targetYaw - this.yaw;
      while (diff > Math.PI) diff -= Math.PI * 2;
      while (diff < -Math.PI) diff += Math.PI * 2;
      this.yaw += diff * Math.min(1, dt * 14);

      if (this.actionLockTimer <= 0 && this.onGround && this.animState !== 'respawn') {
        this.animState = speed > 10.5 ? 'run' : 'walk';
      }
    } else if (this.actionLockTimer <= 0 && this.onGround && this.animState !== 'respawn') {
      this.animState = 'idle';
    }

    // Keep inside playable world radius
    const r = Math.hypot(this.position.x, this.position.z);
    if (r > 175) {
      this.position.x *= 175 / r;
      this.position.z *= 175 / r;
    }

    // Gravity & Ground clamping
    const groundY = getTerrainHeight(this.position.x, this.position.z);
    if (!this.onGround || this.velocity.y > 0) {
      this.velocity.y -= 28 * dt;
      this.position.y += this.velocity.y * dt;
      if (this.position.y <= groundY) {
        this.position.y = groundY;
        this.velocity.y = 0;
        this.onGround = true;
      } else if (this.actionLockTimer <= 0) {
        this.animState = 'jump';
      }
    } else {
      this.position.y = THREE.MathUtils.lerp(this.position.y, groundY, Math.min(1, dt * 18));
    }

    this.root.position.set(this.position.x, this.position.y + this.levitateHeight, this.position.z);
    this.root.rotation.y = this.yaw;

    this.animateLimbs(dt, elapsed);
  }

  private animateLimbs(dt: number, elapsed: number): void {
    const s = Math.min(1, dt * 14);

    // Constant arcane hand energy pulse & staff crystal spin
    const auraPulse = 0.85 + Math.sin(elapsed * 6) * 0.2;
    this.leftHandAura.scale.setScalar(auraPulse);
    this.rightHandAura.scale.setScalar(auraPulse);
    this.staffCrystal.rotation.y = elapsed * 2.4;
    if (this.tierCrown.visible) {
      this.tierCrown.rotation.z = elapsed * 1.5;
    }

    // Reset default pose targets
    let torsoTilt = 0;
    let lLegX = 0;
    let rLegX = 0;
    let lArmX = -0.15;
    let rArmX = -0.25;
    let rArmZ = 0;
    let lArmZ = 0;
    let bobY = 0;
    let rollX = 0;

    if (this.animState === 'idle' || this.animState === 'respawn') {
      bobY = Math.sin(elapsed * 2.4) * 0.03;
      lArmX = -0.12 + Math.sin(elapsed * 2.4) * 0.05;
      rArmX = -0.28 + Math.cos(elapsed * 2.4) * 0.05;
      this.cloakMesh.rotation.x = 0.14 + Math.sin(elapsed * 3.1) * 0.06;
    } else if (this.animState === 'walk' || this.animState === 'run') {
      const freq = this.animState === 'run' ? 12 : 8.5;
      const amp = this.animState === 'run' ? 0.72 : 0.48;
      const t = elapsed * freq;
      lLegX = Math.sin(t) * amp;
      rLegX = -Math.sin(t) * amp;
      lArmX = -Math.sin(t) * amp * 0.75;
      rArmX = Math.sin(t) * amp * 0.45 - 0.3;
      torsoTilt = this.animState === 'run' ? 0.18 : 0.09;
      bobY = Math.abs(Math.cos(t)) * 0.08;
      this.cloakMesh.rotation.x = 0.35 + Math.sin(t * 2) * 0.1;
    } else if (this.animState === 'jump') {
      lLegX = -0.35;
      rLegX = 0.25;
      lArmZ = -0.45;
      rArmZ = 0.45;
      this.cloakMesh.rotation.x = 0.55;
    } else if (this.animState === 'dodge') {
      rollX = (this.animTimer / 0.36) * Math.PI * 2;
      bobY = 0.25;
    } else if (this.animState === 'attack' || this.animState === 'cast') {
      const swing = Math.sin(Math.min(1, this.animTimer / 0.28) * Math.PI);
      rArmX = -0.3 - swing * 1.45;
      lArmX = -0.2 - swing * 0.75;
      torsoTilt = swing * 0.15;
    } else if (this.animState === 'heavy_cast') {
      const lift = Math.sin(Math.min(1, this.animTimer / 0.5) * Math.PI);
      rArmX = -0.4 - lift * 2.1;
      lArmX = -0.4 - lift * 1.9;
      rArmZ = 0.35 * lift;
      lArmZ = -0.35 * lift;
      torsoTilt = -0.15 * lift;
    } else if (this.animState === 'hit') {
      torsoTilt = -0.28;
    }

    if (this.animState === 'dodge') {
      this.bodyPivot.rotation.x = rollX;
    } else {
      this.bodyPivot.rotation.x = THREE.MathUtils.lerp(this.bodyPivot.rotation.x, 0, s);
    }

    this.bodyPivot.position.y = THREE.MathUtils.lerp(this.bodyPivot.position.y, bobY, s);
    this.torso.rotation.x = THREE.MathUtils.lerp(this.torso.rotation.x, torsoTilt, s);
    this.leftLeg.rotation.x = THREE.MathUtils.lerp(this.leftLeg.rotation.x, lLegX, s);
    this.rightLeg.rotation.x = THREE.MathUtils.lerp(this.rightLeg.rotation.x, rLegX, s);
    this.leftShin.rotation.x = Math.max(0, -this.leftLeg.rotation.x * 0.7);
    this.rightShin.rotation.x = Math.max(0, -this.rightLeg.rotation.x * 0.7);

    this.leftArm.rotation.x = THREE.MathUtils.lerp(this.leftArm.rotation.x, lArmX, s);
    this.leftArm.rotation.z = THREE.MathUtils.lerp(this.leftArm.rotation.z, lArmZ, s);
    this.rightArm.rotation.x = THREE.MathUtils.lerp(this.rightArm.rotation.x, rArmX, s);
    this.rightArm.rotation.z = THREE.MathUtils.lerp(this.rightArm.rotation.z, rArmZ, s);
  }

  public updateCamera(camera: THREE.PerspectiveCamera, dt: number, getTerrainHeight: (x: number, z: number) => number): void {
    const horizDist = Math.cos(this.camPitch) * this.camDistance;
    const vertDist = Math.sin(this.camPitch) * this.camDistance;

    const targetCamPos = new THREE.Vector3(
      this.position.x - Math.sin(this.camYaw) * horizDist,
      this.position.y + this.levitateHeight + 2.4 + vertDist,
      this.position.z - Math.cos(this.camYaw) * horizDist,
    );

    // Prevent camera from clipping below terrain
    const camGround = getTerrainHeight(targetCamPos.x, targetCamPos.z) + 1.2;
    if (targetCamPos.y < camGround) targetCamPos.y = camGround;

    const targetLook = new THREE.Vector3(
      this.position.x,
      this.position.y + this.levitateHeight + 1.9,
      this.position.z,
    );

    const lerpAmt = Math.min(1, dt * 12);
    this.smoothCamPos.lerp(targetCamPos, lerpAmt);
    this.smoothLookAt.lerp(targetLook, lerpAmt);

    camera.position.copy(this.smoothCamPos);
    camera.lookAt(this.smoothLookAt);
  }
}
