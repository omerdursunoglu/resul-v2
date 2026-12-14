import * as THREE from 'three';
import { GLTFLoader, GLTF } from 'three/examples/jsm/loaders/GLTFLoader.js';
import * as SkeletonUtils from 'three/examples/jsm/utils/SkeletonUtils.js';

export type ModelKey =
  | 'resul'
  | 'golden_dragon'
  | 'demon_titan'
  | 'golem_brute'
  | 'goblin_stalker'
  | 'wolf'
  | 'spider'
  | 'skeleton_warrior'
  | 'skeleton_mage';

export type EnvKey =
  | 'arch'
  | 'column'
  | 'column_broken'
  | 'torch'
  | 'banner'
  | 'pedestal'
  | 'skull'
  | 'stairs'
  | 'rock_1'
  | 'rock_3'
  | 'rock_5'
  | 'rock_snow'
  | 'pine_tree'
  | 'pine_snow'
  | 'dead_tree'
  | 'crystal';

export interface LoadedModelEntry {
  scene: THREE.Group;
  animations: THREE.AnimationClip[];
}

class AssetManagerImpl {
  private loader = new GLTFLoader();
  private models = new Map<ModelKey, LoadedModelEntry>();
  private envs = new Map<EnvKey, THREE.Group>();
  private loaded = false;
  private loadingPromise: Promise<void> | null = null;

  public isLoaded(): boolean {
    return this.loaded;
  }

  public async preloadAll(onProgress?: (pct: number, label: string) => void): Promise<void> {
    if (this.loaded) return;
    if (this.loadingPromise) return this.loadingPromise;

    const modelList: [ModelKey, string][] = [
      ['resul', './assets/models/resul.glb'],
      ['golden_dragon', './assets/models/golden_dragon.glb'],
      ['demon_titan', './assets/models/demon_titan.glb'],
      ['golem_brute', './assets/models/golem_brute.glb'],
      ['goblin_stalker', './assets/models/goblin_stalker.glb'],
      ['wolf', './assets/models/wolf.glb'],
      ['spider', './assets/models/spider.glb'],
      ['skeleton_warrior', './assets/models/skeleton_warrior.glb'],
      ['skeleton_mage', './assets/models/skeleton_mage.glb'],
    ];

    const envList: [EnvKey, string][] = [
      ['arch', './assets/env/arch.glb'],
      ['column', './assets/env/column.glb'],
      ['column_broken', './assets/env/column_broken.glb'],
      ['torch', './assets/env/torch.glb'],
      ['banner', './assets/env/banner.glb'],
      ['pedestal', './assets/env/pedestal.glb'],
      ['skull', './assets/env/skull.glb'],
      ['stairs', './assets/env/stairs.glb'],
      ['rock_1', './assets/env/rock_1.glb'],
      ['rock_3', './assets/env/rock_3.glb'],
      ['rock_5', './assets/env/rock_5.glb'],
      ['rock_snow', './assets/env/rock_snow.glb'],
      ['pine_tree', './assets/env/pine_tree.glb'],
      ['pine_snow', './assets/env/pine_snow.glb'],
      ['dead_tree', './assets/env/dead_tree.glb'],
      ['crystal', './assets/env/crystal.glb'],
    ];

    const total = modelList.length + envList.length;
    let done = 0;

    const loadOne = (url: string): Promise<GLTF> =>
      new Promise((resolve, reject) => {
        this.loader.load(url, resolve, undefined, reject);
      });

    this.loadingPromise = (async () => {
      const jobs: Promise<void>[] = [];

      for (const [key, url] of modelList) {
        jobs.push(
          loadOne(url)
            .then((gltf) => {
              gltf.scene.traverse((obj) => {
                if ((obj as THREE.Mesh).isMesh) {
                  obj.castShadow = true;
                  obj.receiveShadow = true;
                  obj.frustumCulled = false; // prevent skinned mesh culling bugs
                }
              });
              this.models.set(key, {
                scene: gltf.scene,
                animations: gltf.animations ?? [],
              });
            })
            .catch((err) => {
              console.warn(`Failed to load model ${key} (${url}):`, err);
            })
            .finally(() => {
              done += 1;
              onProgress?.(Math.round((done / total) * 100), key);
            }),
        );
      }

      for (const [key, url] of envList) {
        jobs.push(
          loadOne(url)
            .then((gltf) => {
              gltf.scene.traverse((obj) => {
                if ((obj as THREE.Mesh).isMesh) {
                  obj.castShadow = true;
                  obj.receiveShadow = true;
                }
              });
              this.envs.set(key, gltf.scene);
            })
            .catch((err) => {
              console.warn(`Failed to load env ${key} (${url}):`, err);
            })
            .finally(() => {
              done += 1;
              onProgress?.(Math.round((done / total) * 100), key);
            }),
        );
      }

      await Promise.all(jobs);
      this.loaded = true;
    })();

    return this.loadingPromise;
  }

  public cloneSkinnedModel(key: ModelKey): { root: THREE.Group; animations: THREE.AnimationClip[] } | null {
    const entry = this.models.get(key);
    if (!entry) return null;
    const cloned = SkeletonUtils.clone(entry.scene) as THREE.Group;
    return {
      root: cloned,
      animations: entry.animations,
    };
  }

  public cloneEnvModel(key: EnvKey): THREE.Group | null {
    const entry = this.envs.get(key);
    if (!entry) return null;
    return entry.clone(true);
  }
}

export const AssetManager = new AssetManagerImpl();
