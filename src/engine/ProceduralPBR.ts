import * as THREE from 'three';

export interface PBRMapSet {
  map: THREE.CanvasTexture;
  normalMap: THREE.CanvasTexture;
  roughnessMap: THREE.CanvasTexture;
}

function makeCanvas(size = 512): [HTMLCanvasElement, CanvasRenderingContext2D] {
  const c = document.createElement('canvas');
  c.width = size;
  c.height = size;
  const ctx = c.getContext('2d')!;
  return [c, ctx];
}

function heightToNormalCanvas(heightData: Float32Array, size: number, strength = 2.6): HTMLCanvasElement {
  const [c, ctx] = makeCanvas(size);
  const img = ctx.createImageData(size, size);
  const d = img.data;
  const sample = (x: number, y: number): number => {
    const wx = ((x % size) + size) % size;
    const wy = ((y % size) + size) % size;
    return heightData[wy * size + wx];
  };

  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const dx = (sample(x + 1, y) - sample(x - 1, y)) * strength;
      const dy = (sample(x, y + 1) - sample(x, y - 1)) * strength;
      const nx = -dx;
      const ny = -dy;
      const nz = 1.0;
      const invLen = 1 / Math.hypot(nx, ny, nz);
      const i = (y * size + x) * 4;
      d[i] = Math.round(((nx * invLen) * 0.5 + 0.5) * 255);
      d[i + 1] = Math.round(((ny * invLen) * 0.5 + 0.5) * 255);
      d[i + 2] = Math.round(((nz * invLen) * 0.5 + 0.5) * 255);
      d[i + 3] = 255;
    }
  }
  ctx.putImageData(img, 0, 0);
  return c;
}

function wrapTex(canvas: HTMLCanvasElement, repeat: number, isColor = false): THREE.CanvasTexture {
  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(repeat, repeat);
  tex.colorSpace = isColor ? THREE.SRGBColorSpace : THREE.NoColorSpace;
  tex.needsUpdate = true;
  return tex;
}

/**
 * Generates crisp procedural PBR texture sets (Albedo, Normal, Roughness)
 * so ground, stonework, and volcanic crust read with tactile surface relief.
 */
export class ProceduralPBR {
  private static stoneSet: PBRMapSet | null = null;
  private static terrainSet: PBRMapSet | null = null;

  public static getSanctuaryStoneSet(repeat = 8): PBRMapSet {
    if (this.stoneSet) return this.stoneSet;
    const size = 512;
    const [albedoC, aCtx] = makeCanvas(size);
    const [roughC, rCtx] = makeCanvas(size);
    const hBuf = new Float32Array(size * size);

    aCtx.fillStyle = '#3b3754';
    aCtx.fillRect(0, 0, size, size);
    rCtx.fillStyle = '#b8b8b8';
    rCtx.fillRect(0, 0, size, size);

    const rows = 8;
    const cols = 4;
    const rh = size / rows;
    const cw = size / cols;

    for (let r = 0; r < rows; r++) {
      const xOff = (r % 2) * (cw * 0.5);
      for (let c = -1; c <= cols; c++) {
        const bx = c * cw + xOff;
        const by = r * rh;
        const shade = 56 + ((r * 13 + c * 29) & 15);
        aCtx.fillStyle = `rgb(${shade}, ${shade - 4}, ${shade + 22})`;
        aCtx.fillRect(bx + 3, by + 3, cw - 6, rh - 6);

        // Subtle warm stone bevel highlight
        aCtx.strokeStyle = 'rgba(180, 165, 220, 0.22)';
        aCtx.lineWidth = 2;
        aCtx.strokeRect(bx + 4, by + 4, cw - 8, rh - 8);

        const rVal = 150 + ((r * 19 + c * 7) % 45);
        rCtx.fillStyle = `rgb(${rVal},${rVal},${rVal})`;
        rCtx.fillRect(bx + 3, by + 3, cw - 6, rh - 6);
      }
    }

    // Fine stone grain & seam heightmap
    for (let y = 0; y < size; y++) {
      const row = Math.floor(y / rh);
      const xOff = (row % 2) * (cw * 0.5);
      const dy = y % rh;
      for (let x = 0; x < size; x++) {
        const dx = (x + size - xOff) % cw;
        const isSeam = dy < 3 || dy > rh - 3 || dx < 3 || dx > cw - 3;
        const grain = Math.sin(x * 0.22) * Math.cos(y * 0.27) * 0.08 + Math.sin(x * 0.51 + y * 0.37) * 0.04;
        hBuf[y * size + x] = isSeam ? 0.12 : 0.72 + grain;
      }
    }

    const normC = heightToNormalCanvas(hBuf, size, 3.2);
    this.stoneSet = {
      map: wrapTex(albedoC, repeat, true),
      normalMap: wrapTex(normC, repeat, false),
      roughnessMap: wrapTex(roughC, repeat, false),
    };
    return this.stoneSet;
  }

  public static getTerrainDetailSet(repeat = 26): PBRMapSet {
    if (this.terrainSet) return this.terrainSet;
    const size = 512;
    const [albedoC, aCtx] = makeCanvas(size);
    const [roughC, rCtx] = makeCanvas(size);
    const hBuf = new Float32Array(size * size);

    const aImg = aCtx.createImageData(size, size);
    const rImg = rCtx.createImageData(size, size);

    for (let y = 0; y < size; y++) {
      for (let x = 0; x < size; x++) {
        const u = (x / size) * Math.PI * 2;
        const v = (y / size) * Math.PI * 2;
        const f1 = Math.sin(u * 4 + Math.cos(v * 3)) * Math.cos(v * 5 + Math.sin(u * 2));
        const f2 = Math.sin(u * 13 + v * 11) * 0.35 + Math.cos(u * 23 - v * 19) * 0.2;
        const ridge = Math.abs(Math.sin(u * 6 + v * 4 + f1));
        const h = 0.5 + f1 * 0.22 + f2 * 0.14 - ridge * 0.16;
        hBuf[y * size + x] = h;

        const idx = (y * size + x) * 4;
        // Neutral rich stone/earth detail texture so vertexColors carry each biome's palette without washing out
        const lum = Math.round(THREE.MathUtils.clamp(155 + (h - 0.5) * 95, 105, 210));
        aImg.data[idx] = lum;
        aImg.data[idx + 1] = lum;
        aImg.data[idx + 2] = lum;
        aImg.data[idx + 3] = 255;

        const rVal = Math.round(THREE.MathUtils.clamp(215 - ridge * 65, 120, 240));
        rImg.data[idx] = rVal;
        rImg.data[idx + 1] = rVal;
        rImg.data[idx + 2] = rVal;
        rImg.data[idx + 3] = 255;
      }
    }
    aCtx.putImageData(aImg, 0, 0);
    rCtx.putImageData(rImg, 0, 0);
    const normC = heightToNormalCanvas(hBuf, size, 4.2);

    this.terrainSet = {
      map: wrapTex(albedoC, repeat, true),
      normalMap: wrapTex(normC, repeat, false),
      roughnessMap: wrapTex(roughC, repeat, false),
    };
    return this.terrainSet;
  }
}
