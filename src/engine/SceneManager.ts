import * as THREE from 'three';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';

export class SceneManager {
  public readonly scene: THREE.Scene;
  public readonly camera: THREE.PerspectiveCamera;
  public readonly renderer: THREE.WebGLRenderer;
  public readonly composer: EffectComposer;
  public readonly sunLight: THREE.DirectionalLight;
  public readonly rimLight: THREE.DirectionalLight;
  public readonly hemiLight: THREE.HemisphereLight;
  private skyMesh: THREE.Mesh;
  private starPoints: THREE.Points;
  private ambientAsh: THREE.Points;
  private bloomPass: UnrealBloomPass;
  private shakeTimer = 0;
  private shakeIntensity = 0;

  constructor(canvas: HTMLCanvasElement) {
    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color(0x07060d);
    this.scene.fog = new THREE.FogExp2(0x0b0816, 0.0055);

    this.camera = new THREE.PerspectiveCamera(
      55,
      window.innerWidth / window.innerHeight,
      0.1,
      480,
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
    this.renderer.toneMappingExposure = 1.15;

    // Post-processing with UnrealBloom for magic, core crystal, lava, and dragon fire
    this.composer = new EffectComposer(this.renderer);
    const renderPass = new RenderPass(this.scene, this.camera);
    this.composer.addPass(renderPass);

    this.bloomPass = new UnrealBloomPass(
      new THREE.Vector2(window.innerWidth, window.innerHeight),
      0.55, // strength
      0.45, // radius
      0.78, // threshold
    );
    this.composer.addPass(this.bloomPass);

    // Cinematic Dark Fantasy Lighting
    this.hemiLight = new THREE.HemisphereLight(0x5b4b8a, 0x1a131f, 0.85);
    this.scene.add(this.hemiLight);

    this.sunLight = new THREE.DirectionalLight(0xb8a9ff, 1.8);
    this.sunLight.position.set(55, 90, 45);
    this.sunLight.castShadow = true;
    this.sunLight.shadow.mapSize.set(2048, 2048);
    this.sunLight.shadow.camera.near = 5;
    this.sunLight.shadow.camera.far = 260;
    const d = 85;
    this.sunLight.shadow.camera.left = -d;
    this.sunLight.shadow.camera.right = d;
    this.sunLight.shadow.camera.top = d;
    this.sunLight.shadow.camera.bottom = -d;
    this.sunLight.shadow.bias = -0.0005;
    this.scene.add(this.sunLight);
    this.scene.add(this.sunLight.target);

    this.rimLight = new THREE.DirectionalLight(0xff7744, 0.55);
    this.rimLight.position.set(-60, 35, -60);
    this.scene.add(this.rimLight);

    // Custom Dark Fantasy Sky Dome
    this.skyMesh = this.createSkyDome();
    this.scene.add(this.skyMesh);

    // Starfield + cosmic rift dust
    this.starPoints = this.createStars();
    this.scene.add(this.starPoints);

    // Floating atmospheric embers / arcane motes
    this.ambientAsh = this.createAmbientMotes();
    this.scene.add(this.ambientAsh);

    window.addEventListener('resize', this.onResize);
  }

  private createSkyDome(): THREE.Mesh {
    const geo = new THREE.SphereGeometry(340, 32, 24);
    const mat = new THREE.ShaderMaterial({
      side: THREE.BackSide,
      depthWrite: false,
      uniforms: {
        uTopColor: { value: new THREE.Color(0x060312) },
        uMidColor: { value: new THREE.Color(0x1b1035) },
        uHorizonColor: { value: new THREE.Color(0x2a1428) },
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
          float h = normalize(vWorldPos).y;
          float wave = sin(vWorldPos.x * 0.015 + uTime * 0.2) * cos(vWorldPos.z * 0.015 - uTime * 0.15) * 0.06;
          float t = clamp(h + wave, 0.0, 1.0);
          vec3 col = mix(uHorizonColor, uMidColor, smoothstep(0.0, 0.35, t));
          col = mix(col, uTopColor, smoothstep(0.35, 0.9, t));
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
      const r = 280 + Math.random() * 40;
      pos[i * 3] = r * Math.sin(phi) * Math.cos(theta);
      pos[i * 3 + 1] = r * Math.cos(phi);
      pos[i * 3 + 2] = r * Math.sin(phi) * Math.sin(theta);

      const tint = Math.random();
      col[i * 3] = tint > 0.7 ? 0.9 : 0.7;
      col[i * 3 + 1] = tint > 0.7 ? 0.65 : 0.75;
      col[i * 3 + 2] = 1.0;
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    geo.setAttribute('color', new THREE.BufferAttribute(col, 3));
    const mat = new THREE.PointsMaterial({
      size: 1.5,
      vertexColors: true,
      transparent: true,
      opacity: 0.85,
      depthWrite: false,
    });
    return new THREE.Points(geo, mat);
  }

  private createAmbientMotes(): THREE.Points {
    const count = 450;
    const pos = new Float32Array(count * 3);
    for (let i = 0; i < count; i++) {
      pos[i * 3] = (Math.random() - 0.5) * 140;
      pos[i * 3 + 1] = Math.random() * 24 + 0.5;
      pos[i * 3 + 2] = (Math.random() - 0.5) * 140;
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    const mat = new THREE.PointsMaterial({
      color: 0xc084fc,
      size: 0.32,
      transparent: true,
      opacity: 0.65,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    return new THREE.Points(geo, mat);
  }

  public triggerShake(intensity: number, duration: number): void {
    this.shakeIntensity = Math.max(this.shakeIntensity, intensity);
    this.shakeTimer = Math.max(this.shakeTimer, duration);
  }

  public setAtmosphereTint(fogHex: number, bloomStrength = 0.55): void {
    if (this.scene.fog instanceof THREE.FogExp2) {
      this.scene.fog.color.lerp(new THREE.Color(fogHex), 0.04);
    }
    this.bloomPass.strength = THREE.MathUtils.lerp(this.bloomPass.strength, bloomStrength, 0.08);
  }

  public update(dt: number, elapsed: number, playerPos: THREE.Vector3): void {
    const skyMat = this.skyMesh.material as THREE.ShaderMaterial;
    skyMat.uniforms.uTime.value = elapsed;

    this.starPoints.rotation.y = elapsed * 0.004;

    // Keep shadow frustum centered near Resul for crisp dynamic shadows
    this.sunLight.position.set(playerPos.x + 55, 85, playerPos.z + 45);
    this.sunLight.target.position.copy(playerPos);

    // Drift ambient motes around player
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
    this.composer.dispose();
    this.renderer.dispose();
  }
}
