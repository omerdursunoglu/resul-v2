import * as THREE from 'three';
import { AssetManager } from '../engine/AssetManager';
import { EquipSlot, GameItem } from '../types/game';

export type ResulAnimState =
  | 'idle'
  | 'walk'
  | 'run'
  | 'sprint'
  | 'jump'
  | 'land'
  | 'dodge'
  | 'attack'
  | 'cast'
  | 'heavy_cast'
  | 'hit'
  | 'dead'
  | 'victory'
  | 'respawn';

const STATE_TO_CLIP: Record<ResulAnimState, string> = {
  idle: 'Idle',
  walk: 'Walk',
  run: 'Run',
  sprint: 'Sprint',
  jump: 'Jump',
  land: 'Land',
  dodge: 'Dodge',
  attack: 'Attack',
  cast: 'Cast',
  heavy_cast: 'HeavyCast',
  hit: 'Hit',
  dead: 'Death',
  victory: 'Victory',
  respawn: 'Victory',
};

export class ResulCharacter {
  public readonly root = new THREE.Group();
  public readonly position = new THREE.Vector3(0, 0, 14);
  public readonly velocity = new THREE.Vector3();

  // Third-person Camera state
  public camYaw = 0;
  public camPitch = 0.24;
  public camDistance = 9.5;
  private smoothCamPos = new THREE.Vector3(0, 5.5, 23.5);
  private smoothLookAt = new THREE.Vector3(0, 1.65, 14);
  private camRaycaster = new THREE.Raycaster();

  private modelRoot: THREE.Group | null = null;
  private mixer: THREE.AnimationMixer | null = null;
  private actions = new Map<string, THREE.AnimationAction>();
  private activeAction: THREE.AnimationAction | null = null;
  private activeClipName = '';

  // Key bones & attachments
  private staffCrystalObj: THREE.Object3D | null = null;
  private leftHandAura!: THREE.Mesh;
  private rightHandAura!: THREE.Mesh;
  private staffTipAura!: THREE.Mesh;
  private tierCrown!: THREE.Mesh;
  private respawnBeam!: THREE.Mesh;
  private staffLight!: THREE.PointLight;

  // Named PBR Materials extracted from resul.glb for live gear/evolution tinting
  private armorMat: THREE.MeshStandardMaterial | null = null;
  private robeMat: THREE.MeshStandardMaterial | null = null;
  private trimMat: THREE.MeshStandardMaterial | null = null;
  private cloakMat: THREE.MeshStandardMaterial | null = null;
  private crystalMat: THREE.MeshStandardMaterial | null = null;
  private eyeMat: THREE.MeshStandardMaterial | null = null;
  private handAuraMat!: THREE.MeshBasicMaterial;

  // Movement & animation state
  public yaw = Math.PI;
  public onGround = true;
  public animState: ResulAnimState = 'idle';
  private animTimer = 0;
  private continuousMoveTime = 0;
  private landTimer = 0;
  private dodgeTimer = 0;
  private dodgeCooldown = 0;
  private dodgeDir = new THREE.Vector3();
  private actionLockTimer = 0;
  private hitFlashTimer = 0;
  private victoryTimer = 0;
  public invulnerableTimer = 0;
  public isDead = false;
  private respawnTimer = 0;
  public levitateHeight = 0;

  // Footstep callback timing
  private stepAccum = 0;
  public onFootstep?: () => void;

  constructor(scene: THREE.Scene) {
    this.buildFromGLB();
    this.root.position.copy(this.position);
    scene.add(this.root);
  }

  private buildFromGLB(): void {
    const loaded = AssetManager.cloneSkinnedModel('resul');
    this.handAuraMat = new THREE.MeshBasicMaterial({
      color: 0xa855f7,
      transparent: true,
      opacity: 0.65,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });

    if (loaded) {
      this.modelRoot = loaded.root;
      // Scale ~1.18 so Resul reads clearly (~2.15m in-world scale) against epic architecture & bosses
      this.modelRoot.scale.setScalar(1.18);
      this.root.add(this.modelRoot);

      let handL: THREE.Object3D | null = null;
      let handR: THREE.Object3D | null = null;
      let headBone: THREE.Object3D | null = null;

      this.modelRoot.traverse((obj) => {
        if (obj.name === 'StaffCrystal') this.staffCrystalObj = obj;
        if (obj.name === 'Hand_L') handL = obj;
        if (obj.name === 'Hand_R') handR = obj;
        if (obj.name === 'Head') headBone = obj;

        if ((obj as THREE.Mesh).isMesh) {
          const mesh = obj as THREE.Mesh;
          mesh.castShadow = true;
          mesh.receiveShadow = true;
          // Clone material references once by name so live tinting doesn't mutate shared prototype
          const mat = mesh.material as THREE.MeshStandardMaterial;
          if (mat && mat.name) {
            if (mat.name === 'ResulArmor') {
              if (!this.armorMat) this.armorMat = mat.clone();
              mesh.material = this.armorMat;
            } else if (mat.name === 'ResulRobe') {
              if (!this.robeMat) this.robeMat = mat.clone();
              mesh.material = this.robeMat;
            } else if (mat.name === 'ResulTrim') {
              if (!this.trimMat) this.trimMat = mat.clone();
              mesh.material = this.trimMat;
            } else if (mat.name === 'ResulCloak') {
              if (!this.cloakMat) this.cloakMat = mat.clone();
              mesh.material = this.cloakMat;
            } else if (mat.name === 'ResulStaffCrystal') {
              if (!this.crystalMat) this.crystalMat = mat.clone();
              mesh.material = this.crystalMat;
            } else if (mat.name === 'ResulEyes') {
              if (!this.eyeMat) this.eyeMat = mat.clone();
              mesh.material = this.eyeMat;
            }
          }
        }
      });

      // Setup AnimationMixer & all 13 skeletal clips
      this.mixer = new THREE.AnimationMixer(this.modelRoot);
      const oneShotClips = new Set(['Jump', 'Land', 'Dodge', 'Attack', 'Cast', 'HeavyCast', 'Hit', 'Death', 'Victory']);

      for (const clip of loaded.animations) {
        const action = this.mixer.clipAction(clip);
        if (oneShotClips.has(clip.name)) {
          action.setLoop(THREE.LoopOnce, 1);
          action.clampWhenFinished = clip.name === 'Death';
        } else {
          action.setLoop(THREE.LoopRepeat, Infinity);
        }
        this.actions.set(clip.name, action);
      }

      this.playClip('Idle', 0.01);

      // Hand Arcane Energy Auras
      this.leftHandAura = new THREE.Mesh(new THREE.SphereGeometry(0.11, 10, 10), this.handAuraMat);
      this.rightHandAura = new THREE.Mesh(new THREE.SphereGeometry(0.11, 10, 10), this.handAuraMat);
      if (handL) {
        this.leftHandAura.position.set(0, 0.06, 0);
        (handL as THREE.Object3D).add(this.leftHandAura);
      } else {
        this.leftHandAura.position.set(-0.32, 0.95, 0);
        this.root.add(this.leftHandAura);
      }
      if (handR) {
        this.rightHandAura.position.set(0, 0.06, 0);
        (handR as THREE.Object3D).add(this.rightHandAura);
      } else {
        this.rightHandAura.position.set(0.32, 0.95, 0);
        this.root.add(this.rightHandAura);
      }

      // Staff Tip Energy Halo & Subtle Dynamic PointLight
      this.staffTipAura = new THREE.Mesh(new THREE.SphereGeometry(0.15, 12, 12), this.handAuraMat);
      this.staffLight = new THREE.PointLight(0xa855f7, 3.5, 9);
      if (this.staffCrystalObj) {
        this.staffCrystalObj.add(this.staffTipAura);
        this.staffCrystalObj.add(this.staffLight);
      } else {
        this.staffTipAura.position.set(0.34, 2.0, 0.2);
        this.root.add(this.staffTipAura, this.staffLight);
      }

      // Level 10 Ascension Crown
      this.tierCrown = new THREE.Mesh(
        new THREE.TorusGeometry(0.16, 0.016, 8, 24),
        new THREE.MeshBasicMaterial({ color: 0xfde047 }),
      );
      this.tierCrown.rotation.x = Math.PI / 2;
      this.tierCrown.visible = false;
      if (headBone) {
        this.tierCrown.position.set(0, 0.28, 0);
        (headBone as THREE.Object3D).add(this.tierCrown);
      } else {
        this.tierCrown.position.set(0, 2.25, 0);
        this.root.add(this.tierCrown);
      }
    } else {
      // Safe fallback if GLB failed to load
      this.leftHandAura = new THREE.Mesh(new THREE.SphereGeometry(0.12, 8, 8), this.handAuraMat);
      this.rightHandAura = new THREE.Mesh(new THREE.SphereGeometry(0.12, 8, 8), this.handAuraMat);
      this.staffTipAura = new THREE.Mesh(new THREE.SphereGeometry(0.16, 8, 8), this.handAuraMat);
      this.tierCrown = new THREE.Mesh(new THREE.TorusGeometry(0.2, 0.02, 6, 18), new THREE.MeshBasicMaterial({ color: 0xfde047 }));
      this.tierCrown.visible = false;
      this.staffLight = new THREE.PointLight(0xa855f7, 3.5, 9);
      this.root.add(this.leftHandAura, this.rightHandAura, this.staffTipAura, this.tierCrown, this.staffLight);
    }

    // Respawn Light Pillar
    this.respawnBeam = new THREE.Mesh(
      new THREE.CylinderGeometry(0.85, 1.25, 18, 16, 1, true),
      new THREE.MeshBasicMaterial({
        color: 0x38bdf8,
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

  private playClip(clipName: string, fadeSec = 0.16, timeScale = 1.0): void {
    if (!this.mixer) return;
    const next = this.actions.get(clipName);
    if (!next) return;

    next.timeScale = timeScale;
    if (this.activeClipName === clipName && this.activeAction) {
      return;
    }

    next.reset();
    next.enabled = true;
    next.setEffectiveWeight(1);
    next.play();

    if (this.activeAction && this.activeAction !== next) {
      this.activeAction.crossFadeTo(next, fadeSec, true);
    }

    this.activeAction = next;
    this.activeClipName = clipName;
  }

  public applyEvolutionAndEquipment(level: number, equipped: Partial<Record<EquipSlot, GameItem>>): void {
    // Base evolution tier
    if (level >= 10) {
      this.tierCrown.visible = true;
      this.trimMat?.color.setHex(0xf59e0b);
      this.trimMat?.emissive.setHex(0xb45309);
    } else if (level >= 5) {
      this.tierCrown.visible = false;
      this.trimMat?.color.setHex(0xa855f7);
      this.trimMat?.emissive.setHex(0x7e22ce);
    } else {
      this.tierCrown.visible = false;
      this.trimMat?.color.setHex(0x8b5cf6);
      this.trimMat?.emissive.setHex(0x5b21b6);
    }

    // Equipped Armor tint (preserving readable contrast — never pure black!)
    if (equipped.armor && this.armorMat) {
      if (equipped.armor.rarity === 'Mythic') {
        this.armorMat.color.setHex(0x5c192b);
        this.trimMat?.color.setHex(0xf43f5e);
        this.trimMat?.emissive.setHex(0xbe123c);
      } else if (equipped.armor.rarity === 'Legendary') {
        this.armorMat.color.setHex(0x4a3518);
        this.trimMat?.color.setHex(0xfbbf24);
        this.trimMat?.emissive.setHex(0xd97706);
      } else if (equipped.armor.rarity === 'Epic') {
        this.armorMat.color.setHex(0x3a235e);
      } else {
        this.armorMat.color.setHex(0x2d2847);
      }
    }

    if (equipped.cloak && this.cloakMat) {
      if (equipped.cloak.rarity === 'Common') {
        this.cloakMat.color.setHex(0x23123f);
      } else {
        this.cloakMat.color.set(equipped.cloak.colorHex).lerp(new THREE.Color(0x1b0e30), 0.55);
      }
    }

    if (equipped.staff) {
      const crystalHex = equipped.staff.id === 'starter_staff' ? '#a855f7' : equipped.staff.colorHex;
      this.crystalMat?.color.set(crystalHex);
      this.crystalMat?.emissive.set(crystalHex);
      this.handAuraMat.color.set(crystalHex);
      this.staffLight.color.set(crystalHex);
    }
  }

  public triggerDodge(moveDir: THREE.Vector3): boolean {
    if (this.isDead || this.dodgeCooldown > 0 || this.dodgeTimer > 0) return false;
    this.dodgeTimer = 0.38;
    this.dodgeCooldown = 1.0;
    this.invulnerableTimer = 0.45;
    this.animState = 'dodge';
    this.animTimer = 0;
    if (moveDir.lengthSq() > 0.01) {
      this.dodgeDir.copy(moveDir).normalize();
    } else {
      this.dodgeDir.set(Math.sin(this.yaw), 0, Math.cos(this.yaw)).normalize();
    }
    this.playClip('Dodge', 0.06, 1.4);
    return true;
  }

  public triggerJump(): boolean {
    if (this.isDead || !this.onGround || this.dodgeTimer > 0) return false;
    this.velocity.y = 11.8;
    this.onGround = false;
    this.animState = 'jump';
    this.playClip('Jump', 0.08, 1.0);
    return true;
  }

  public triggerAttackAnim(kind: 'attack' | 'cast' | 'heavy_cast'): void {
    if (this.isDead) return;
    this.animState = kind;
    this.animTimer = 0;
    this.actionLockTimer = kind === 'heavy_cast' ? 0.56 : 0.32;
    this.playClip(STATE_TO_CLIP[kind], 0.08, kind === 'attack' ? 1.5 : 1.25);
  }

  public triggerVictory(): void {
    if (this.isDead) return;
    this.victoryTimer = 1.8;
    this.animState = 'victory';
    this.playClip('Victory', 0.14, 1.0);
  }

  public triggerHit(): void {
    if (this.isDead || this.invulnerableTimer > 0) return;
    this.hitFlashTimer = 0.22;
    if (this.actionLockTimer <= 0) {
      this.animState = 'hit';
      this.animTimer = 0;
      this.actionLockTimer = 0.22;
      this.playClip('Hit', 0.06, 1.3);
    }
  }

  public triggerDeath(): void {
    this.isDead = true;
    this.animState = 'dead';
    this.animTimer = 0;
    this.respawnTimer = 3.0;
    this.playClip('Death', 0.1, 1.0);
  }

  public getForwardDirection(): THREE.Vector3 {
    return new THREE.Vector3(Math.sin(this.yaw), 0, Math.cos(this.yaw)).normalize();
  }

  public getStaffTipWorldPos(): THREE.Vector3 {
    const v = new THREE.Vector3();
    if (this.staffCrystalObj) {
      this.staffCrystalObj.getWorldPosition(v);
      return v;
    }
    return this.position.clone().add(new THREE.Vector3(0, 1.8, 0));
  }

  public update(
    dt: number,
    elapsed: number,
    inputDir: THREE.Vector3,
    moveSpeedStat: number,
    isSprintHeld: boolean,
    getTerrainHeight: (x: number, z: number) => number,
    onRespawn: () => void,
  ): void {
    this.animTimer += dt;
    if (this.dodgeCooldown > 0) this.dodgeCooldown = Math.max(0, this.dodgeCooldown - dt);
    if (this.invulnerableTimer > 0) this.invulnerableTimer = Math.max(0, this.invulnerableTimer - dt);
    if (this.actionLockTimer > 0) this.actionLockTimer = Math.max(0, this.actionLockTimer - dt);
    if (this.landTimer > 0) this.landTimer = Math.max(0, this.landTimer - dt);
    if (this.victoryTimer > 0) this.victoryTimer = Math.max(0, this.victoryTimer - dt);

    // Hit flash visual feedback
    if (this.armorMat) {
      if (this.hitFlashTimer > 0) {
        this.hitFlashTimer -= dt;
        this.armorMat.emissive.setHex(0xb91c1c);
        this.armorMat.emissiveIntensity = 1.0;
      } else {
        this.armorMat.emissive.setHex(0x000000);
        this.armorMat.emissiveIntensity = 0;
      }
    }

    if (this.isDead) {
      this.respawnTimer -= dt;
      this.mixer?.update(dt);
      if (this.respawnTimer <= 0) {
        this.isDead = false;
        this.position.set(0, getTerrainHeight(0, 14), 14);
        this.velocity.set(0, 0, 0);
        this.animState = 'respawn';
        this.animTimer = 0;
        this.invulnerableTimer = 2.0;
        this.playClip('Victory', 0.1, 1.2);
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

    // Horizontal Movement / Sprint / Dodge
    const isMoving = inputDir.lengthSq() > 0.001;
    if (isMoving) this.continuousMoveTime += dt;
    else this.continuousMoveTime = 0;

    const sprinting = isMoving && (isSprintHeld || this.continuousMoveTime > 1.4);
    const baseSpeed = 9.4 * (1 + moveSpeedStat / 100);
    const speed = sprinting ? baseSpeed * 1.28 : baseSpeed;

    if (this.dodgeTimer > 0) {
      this.dodgeTimer -= dt;
      this.position.addScaledVector(this.dodgeDir, baseSpeed * 2.25 * dt);
      this.yaw = Math.atan2(this.dodgeDir.x, this.dodgeDir.z);
    } else if (isMoving) {
      const worldDir = inputDir.clone().normalize();
      this.position.addScaledVector(worldDir, speed * dt);
      const targetYaw = Math.atan2(worldDir.x, worldDir.z);
      let diff = targetYaw - this.yaw;
      while (diff > Math.PI) diff -= Math.PI * 2;
      while (diff < -Math.PI) diff += Math.PI * 2;
      this.yaw += diff * Math.min(1, dt * 15);

      if (this.actionLockTimer <= 0 && this.onGround && this.landTimer <= 0 && this.animState !== 'respawn') {
        this.animState = sprinting ? 'sprint' : speed > 10.2 ? 'run' : 'walk';
      }

      // Synchronized footstep audio timing
      if (this.onGround) {
        this.stepAccum += dt * (sprinting ? 2.9 : 2.1);
        if (this.stepAccum >= 1) {
          this.stepAccum -= 1;
          this.onFootstep?.();
        }
      }
    } else if (this.actionLockTimer <= 0 && this.onGround && this.landTimer <= 0 && this.victoryTimer <= 0 && this.animState !== 'respawn') {
      this.animState = 'idle';
      this.stepAccum = 0.6;
    }

    // Keep inside playable world radius
    const r = Math.hypot(this.position.x, this.position.z);
    if (r > 175) {
      this.position.x *= 175 / r;
      this.position.z *= 175 / r;
    }

    // Gravity & Ground clamping with Landing transition
    const groundY = getTerrainHeight(this.position.x, this.position.z);
    if (!this.onGround || this.velocity.y > 0) {
      this.velocity.y -= 28 * dt;
      this.position.y += this.velocity.y * dt;
      if (this.position.y <= groundY) {
        this.position.y = groundY;
        this.velocity.y = 0;
        this.onGround = true;
        this.landTimer = 0.22;
        this.animState = 'land';
        this.playClip('Land', 0.06, 1.35);
      } else if (this.actionLockTimer <= 0) {
        this.animState = 'jump';
      }
    } else {
      this.position.y = THREE.MathUtils.lerp(this.position.y, groundY, Math.min(1, dt * 18));
    }

    this.root.position.set(this.position.x, this.position.y + this.levitateHeight, this.position.z);
    this.root.rotation.y = this.yaw;

    // Drive AnimationMixer smoothly matched to locomotion speed
    if (this.actionLockTimer <= 0 && this.dodgeTimer <= 0 && this.landTimer <= 0 && this.victoryTimer <= 0 && this.animState !== 'respawn') {
      const clipName = STATE_TO_CLIP[this.animState];
      let timeScale = 1.0;
      if (this.animState === 'walk') timeScale = (speed / 9.4) * 1.15;
      else if (this.animState === 'run') timeScale = (speed / 9.4) * 1.18;
      else if (this.animState === 'sprint') timeScale = (speed / 12.0) * 1.25;
      this.playClip(clipName, 0.16, timeScale);
    }

    this.mixer?.update(dt);

    // Controlled arcane hand & staff energy pulse
    const auraPulse = 0.85 + Math.sin(elapsed * 5.5) * 0.18;
    this.leftHandAura.scale.setScalar(auraPulse);
    this.rightHandAura.scale.setScalar(auraPulse);
    this.staffTipAura.scale.setScalar(0.9 + Math.sin(elapsed * 4.5) * 0.18);
    if (this.tierCrown.visible) {
      this.tierCrown.rotation.z = elapsed * 1.5;
    }
  }

  public updateCamera(
    camera: THREE.PerspectiveCamera,
    dt: number,
    getTerrainHeight: (x: number, z: number) => number,
    obstacles: THREE.Object3D[] = [],
  ): void {
    const horizDist = Math.cos(this.camPitch) * this.camDistance;
    const vertDist = Math.sin(this.camPitch) * this.camDistance;

    // Slight right-shoulder offset so Resul never blocks center aim reticle/target
    const rightX = Math.cos(this.camYaw) * 0.65;
    const rightZ = -Math.sin(this.camYaw) * 0.65;

    const targetLook = new THREE.Vector3(
      this.position.x + rightX * 0.45,
      this.position.y + this.levitateHeight + 1.85,
      this.position.z + rightZ * 0.45,
    );

    const desiredCamPos = new THREE.Vector3(
      targetLook.x - Math.sin(this.camYaw) * horizDist + rightX * 0.55,
      this.position.y + this.levitateHeight + 2.0 + vertDist,
      targetLook.z - Math.cos(this.camYaw) * horizDist + rightZ * 0.55,
    );

    // Terrain ray-step clearance (never clip through hills/ridges)
    const dir = desiredCamPos.clone().sub(targetLook);
    const fullDist = dir.length();
    if (fullDist > 0.05) {
      dir.normalize();
      for (let step = 0.25; step <= 1.0; step += 0.25) {
        const px = targetLook.x + dir.x * fullDist * step;
        const pz = targetLook.z + dir.z * fullDist * step;
        const py = targetLook.y + dir.y * fullDist * step;
        const th = getTerrainHeight(px, pz) + 1.15;
        if (py < th && step === 1.0) {
          desiredCamPos.y = th;
        }
      }

      // Architecture/rock occlusion pull-in
      if (obstacles.length > 0) {
        this.camRaycaster.set(targetLook, dir);
        this.camRaycaster.near = 0.6;
        this.camRaycaster.far = fullDist;
        const hits = this.camRaycaster.intersectObjects(obstacles, true);
        if (hits.length > 0 && hits[0].distance < fullDist) {
          const safeDist = Math.max(2.6, hits[0].distance - 0.55);
          desiredCamPos.copy(targetLook).addScaledVector(dir, safeDist);
        }
      }
    }

    const camGround = getTerrainHeight(desiredCamPos.x, desiredCamPos.z) + 1.1;
    if (desiredCamPos.y < camGround) desiredCamPos.y = camGround;

    const lerpAmt = Math.min(1, dt * 13);
    this.smoothCamPos.lerp(desiredCamPos, lerpAmt);
    this.smoothLookAt.lerp(targetLook, lerpAmt);

    camera.position.copy(this.smoothCamPos);
    camera.lookAt(this.smoothLookAt);
  }
}
