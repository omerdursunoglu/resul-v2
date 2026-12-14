import * as THREE from 'three';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js';

export type GraphicsQuality = 'low' | 'medium' | 'high' | 'ultra';

export class SceneManager {
  public readonly scene: THREE.Scene;
  public readonly camera: THREE.PerspectiveCamera;
  public readonly renderer: THREE.WebGLRenderer;
  public readonly composer: EffectComposer;
  public readonly sunLight: THREE.DirectionalLight;
  public readonly rimLight: THREE.DirectionalLight;
  public readonly fillLight: THREE.DirectionalLight;
  public readonly hemiLight: THREE.HemisphereLight;

  private skyMesh: THREE.Mesh;
  private starPoints: THREE.Points;
  private ambientAsh: THREE.Points;
  private bloomPass: UnrealBloomPass;
  private pmremEnvTex: THREE.Texture;
  private quality: GraphicsQuality = 'high';

  private shakeTimer = 0;
  private shakeIntensity = 0;

  constructor(canvas: HTMLCanvasElement) {
    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color(0x130e24);
    this.scene.fog = new THREE.FogExp2(0x1b1530, 0.0033);

    this.camera = new THREE.PerspectiveCamera(
      54,
      window.innerWidth / window.innerHeight,
      0.1,
      540,
    );

    this.renderer = new THREE.WebGLRenderer({
      canvas,
      antialias: true,
      powerPreference: 'high-performance',
    });
    this.renderer.setSize(window.innerWidth, window.innerHeight);
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.04;
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;

    // Image-Based Lighting (PMREM) so metals, armor, and golden scales reflect depth
    const pmrem = new THREE.PMREMGenerator(this.renderer);
    pmrem.compileEquirectangularShader();
    this.pmremEnvTex = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
    this.scene.environment = this.pmremEnvTex;
    this.scene.environmentIntensity = 0.42;
    pmrem.dispose();

    // Post-processing: Render -> Selective Bloom -> OutputPass (proper sRGB tone mapping!)
    this.composer = new EffectComposer(this.renderer);
    const renderPass = new RenderPass(this.scene, this.camera);
    this.composer.addPass(renderPass);

    this.bloomPass = new UnrealBloomPass(
      new THREE.Vector2(window.innerWidth, window.innerHeight),
      0.32, // selective bloom strength
      0.35, // radius
      0.88, // high threshold so ground/skin/dragon scales never blow out
    );
    this.composer.addPass(this.bloomPass);
    this.composer.addPass(new OutputPass());

    // Balanced Dark Fantasy 3-Point + Hemisphere Lighting (rich contrast, no black crush, no washout)
    this.hemiLight = new THREE.HemisphereLight(0x7d6fd4, 0x261d2e, 0.95);
    this.scene.add(this.hemiLight);

    this.sunLight = new THREE.DirectionalLight(0xdce6ff, 1.72);
    this.sunLight.position.set(55, 92, 48);
    this.sunLight.castShadow = true;
    this.sunLight.shadow.mapSize.set(2048, 2048);
    this.sunLight.shadow.camera.near = 5;
    this.sunLight.shadow.camera.far = 260;
    const d = 88;
    this.sunLight.shadow.camera.left = -d;
    this.sunLight.shadow.camera.right = d;
    this.sunLight.shadow.camera.top = d;
    this.sunLight.shadow.camera.bottom = -d;
    this.sunLight.shadow.bias = -0.0004;
    this.sunLight.shadow.normalBias = 0.025;
    this.scene.add(this.sunLight);
    this.scene.add(this.sunLight.target);

    // Warm volcanic/torch rim light separates dark silhouettes from terrain
    this.rimLight = new THREE.DirectionalLight(0xff8e47, 0.98);
    this.rimLight.position.set(-65, 38, -55);
    this.scene.add(this.rimLight);

    // Subtle cool front fill so character faces and chestplates are readable
    this.fillLight = new THREE.DirectionalLight(0x9ec5ff, 0.36);
    this.fillLight.position.set(0, 26, -70);
    this.scene.add(this.fillLight);

    this.skyMesh = this.createSkyDome();
    this.scene.add(this.skyMesh);

    this.starPoints = this.createStars();
    this.scene.add(this.starPoints);

    this.ambientAsh = this.createAmbientMotes();
    this.scene.add(this.ambientAsh);

    window.addEventListener('resize', this.onResize);
  }

  public getQuality(): GraphicsQuality {
    return this.quality;
  }

  public setQuality(q: GraphicsQuality): void {
    this.quality = q;
    const dpr = window.devicePixelRatio || 1;
    if (q === 'low') {
      this.renderer.setPixelRatio(Math.min(dpr, 1.0));
      this.renderer.shadowMap.enabled = false;
      this.bloomPass.enabled = false;
      this.ambientAsh.visible = false;
    } else if (q === 'medium') {
      this.renderer.setPixelRatio(Math.min(dpr, 1.25));
      this.renderer.shadowMap.enabled = true;
      this.sunLight.shadow.mapSize.set(1024, 1024);
      this.bloomPass.enabled = true;
      this.bloomPass.strength = 0.28;
      this.ambientAsh.visible = true;
    } else if (q === 'high') {
      this.renderer.setPixelRatio(Math.min(dpr, 1.75));
      this.renderer.shadowMap.enabled = true;
      this.sunLight.shadow.mapSize.set(2048, 2048);
      this.bloomPass.enabled = true;
      this.bloomPass.strength = 0.36;
      this.ambientAsh.visible = true;
    } else {
      this.renderer.setPixelRatio(Math.min(dpr, 2.0));
      this.renderer.shadowMap.enabled = true;
      this.sunLight.shadow.mapSize.set(2048, 2048);
      this.bloomPass.enabled = true;
      this.bloomPass.strength = 0.44;
      this.ambientAsh.visible = true;
    }
    this.sunLight.shadow.map?.dispose();
    this.sunLight.shadow.map = null;
    this.onResize();
  }

  private createSkyDome(): THREE.Mesh {
    const geo = new THREE.SphereGeometry(420, 32, 24);
    const mat = new THREE.ShaderMaterial({
      side: THREE.BackSide,
      depthWrite: false,
      uniforms: {
        uTopColor: { value: new THREE.Color(0x0d0820) },
        uMidColor: { value: new THREE.Color(0x281b4b) },
        uHorizonColor: { value: new THREE.Color(0x46254a) },
        uTime: { value: 0 },
      },
      vertexShader: `
        varying vec3 vWorldPos;
        void main() {
          vec4 wp = modelMatrix * vec4(position, 1.0);
          vWorldPos = wp.xyz;
          gl_Position = projectionMatrix * viewMatrix * wp;
        }
      `,
      fragmentShader: `
        uniform vec3 uTopColor;
        uniform vec3 uMidColor;
        uniform vec3 uHorizonColor;
        uniform float uTime;
        varying vec3 vWorldPos;
        void main() {
          vec3 dir = normalize(vWorldPos);
          float h = dir.y;
          float wave = sin(dir.x * 5.0 + uTime * 0.16) * cos(dir.z * 5.0 - uTime * 0.12) * 0.07;
          float aurora = smoothstep(0.15, 0.55, sin(dir.x * 8.0 + dir.z * 6.0 + uTime * 0.25) * 0.5 + 0.5) * smoothstep(0.05, 0.35, h) * smoothstep(0.85, 0.25, h);
          float t = clamp(h + wave, 0.0, 1.0);
          vec3 col = mix(uHorizonColor, uMidColor, smoothstep(0.0, 0.32, t));
          col = mix(col, uTopColor, smoothstep(0.32, 0.88, t));
          col += vec3(0.14, 0.07, 0.24) * aurora;
          gl_FragColor = vec4(col, 1.0);
        }
      `,
    });
    return new THREE.Mesh(geo, mat);
  }

  private createStars(): THREE.Points {
    const count = 900;
    const pos = new Float32Array(count * 3);
    const col = new Float32Array(count * 3);
    for (let i = 0; i < count; i++) {
      const theta = Math.random() * Math.PI * 2;
      const phi = Math.acos(Math.random() * 0.85 + 0.12);
      const r = 340 + Math.random() * 45;
      pos[i * 3] = r * Math.sin(phi) * Math.cos(theta);
      pos[i * 3 + 1] = r * Math.cos(phi);
      pos[i * 3 + 2] = r * Math.sin(phi) * Math.sin(theta);

      const tint = Math.random();
      col[i * 3] = tint > 0.7 ? 0.95 : 0.75;
      col[i * 3 + 1] = tint > 0.7 ? 0.75 : 0.82;
      col[i * 3 + 2] = 1.0;
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    geo.setAttribute('color', new THREE.BufferAttribute(col, 3));
    const mat = new THREE.PointsMaterial({
      size: 1.7,
      vertexColors: true,
      transparent: true,
      opacity: 0.88,
      depthWrite: false,
    });
    return new THREE.Points(geo, mat);
  }

  private createAmbientMotes(): THREE.Points {
    const count = 420;
    const pos = new Float32Array(count * 3);
    for (let i = 0; i < count; i++) {
      pos[i * 3] = (Math.random() - 0.5) * 140;
      pos[i * 3 + 1] = Math.random() * 24 + 0.5;
      pos[i * 3 + 2] = (Math.random() - 0.5) * 140;
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    const mat = new THREE.PointsMaterial({
      color: 0xd8b4fe,
      size: 0.3,
      transparent: true,
      opacity: 0.55,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    return new THREE.Points(geo, mat);
  }

  public triggerShake(intensity: number, duration: number): void {
    this.shakeIntensity = Math.max(this.shakeIntensity, intensity);
    this.shakeTimer = Math.max(this.shakeTimer, duration);
  }

  public setAtmosphereTint(fogHex: number, bloomStrength = 0.36, horizonHex?: number): void {
    const liftedFog = new THREE.Color(fogHex).lerp(new THREE.Color(0x2a1f3d), 0.32);
    if (this.scene.fog instanceof THREE.FogExp2) {
      this.scene.fog.color.lerp(liftedFog, 0.05);
    }
    if (this.scene.background instanceof THREE.Color) {
      this.scene.background.lerp(liftedFog, 0.05);
    }
    const skyMat = this.skyMesh.material as THREE.ShaderMaterial;
    if (horizonHex !== undefined) {
      skyMat.uniforms.uHorizonColor.value.lerp(new THREE.Color(horizonHex), 0.04);
    } else {
      skyMat.uniforms.uHorizonColor.value.lerp(liftedFog.clone().multiplyScalar(1.35), 0.04);
    }
    if (this.quality !== 'low') {
      this.bloomPass.strength = THREE.MathUtils.lerp(this.bloomPass.strength, bloomStrength, 0.08);
    }
  }

  public update(dt: number, elapsed: number, playerPos: THREE.Vector3): void {
    const skyMat = this.skyMesh.material as THREE.ShaderMaterial;
    skyMat.uniforms.uTime.value = elapsed;

    this.starPoints.rotation.y = elapsed * 0.004;

    this.sunLight.position.set(playerPos.x + 55, 88, playerPos.z + 48);
    this.sunLight.target.position.copy(playerPos);

    if (this.ambientAsh.visible) {
      const attr = this.ambientAsh.geometry.attributes.position as THREE.BufferAttribute;
      const arr = attr.array as Float32Array;
      for (let i = 0; i < arr.length; i += 3) {
        arr[i + 1] += dt * 0.85;
        arr[i] += Math.sin(elapsed + i) * dt * 0.25;
        if (arr[i + 1] > 25) arr[i + 1] = 0.5;
        if (Math.abs(arr[i] - playerPos.x) > 75) arr[i] = playerPos.x + (Math.random() - 0.5) * 140;
        if (Math.abs(arr[i + 2] - playerPos.z) > 75) arr[i + 2] = playerPos.z + (Math.random() - 0.5) * 140;
      }
      attr.needsUpdate = true;
    }

    if (this.shakeTimer > 0) {
      this.shakeTimer -= dt;
      const offset = this.shakeIntensity * Math.min(1, this.shakeTimer * 3);
      this.camera.position.x += (Math.random() - 0.5) * offset;
      this.camera.position.y += (Math.random() - 0.5) * offset * 0.7;
      this.camera.position.z += (Math.random() - 0.5) * offset;
      if (this.shakeTimer <= 0) {
        this.shakeIntensity = 0;
      }
    }
  }

  public render(): void {
    this.composer.render();
  }

  private onResize = (): void => {
    const w = window.innerWidth;
    const h = window.innerHeight;
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(w, h);
    this.composer.setSize(w, h);
    this.bloomPass.setSize(w, h);
  };

  public dispose(): void {
    window.removeEventListener('resize', this.onResize);
    this.pmremEnvTex.dispose();
    this.composer.dispose();
    this.renderer.dispose();
  }
}
