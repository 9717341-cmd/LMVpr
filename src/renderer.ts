// Renderer — бере результати Raycaster і малює кадр у пікселний буфер (Uint32Array),
// а потім одним putImageData виводить його на canvas.
// Усі буфери виділяються лише при зміні роздільності — у циклі кадру алокацій немає.

import { GameMap, CELL_DOOR, CELL_EXIT } from "./map.js";
import { castRay, columnAngleOffset, makeRayHit } from "./raycaster.js";
import type { Player } from "./player.js";
import { SPRITE_DEFS, type Sprite } from "./sprites.js";
import { TEX, type Texture, type TextureSet } from "./textures.js";
import type { Settings } from "./settings.js";

/** Колір туману, у який «тонуть» далекі стіни (тьмяне світло під'їзду о 3-й ночі). */
const FOG_R = 12, FOG_G = 10, FOG_B = 8;
/** k у формулі яскравості 1 / (1 + d·k). */
const SHADE_K = 0.34;
/** Пласкі кольори для режиму без текстур підлоги/стелі. */
const FLAT_CEIL = 0xff5a6670 >>> 0;   // ABGR
const FLAT_FLOOR = 0xff2c4a63 >>> 0;

function shade(c: number, b: number): number {
  const ib = 1 - b;
  const r = ((c & 255) * b + FOG_R * ib) | 0;
  const g = (((c >> 8) & 255) * b + FOG_G * ib) | 0;
  const bl = (((c >> 16) & 255) * b + FOG_B * ib) | 0;
  return (0xff000000 | (bl << 16) | (g << 8) | r) >>> 0;
}

export interface FrameInput {
  map: GameMap;
  player: Player;
  sprites: Sprite[];
  settings: Settings;
  /** Висота очей (0..1): 0.5 — посередині стіни; похитування камери трохи її змінює. */
  eyeZ: number;
  exitUnlocked: boolean;
  time: number;
}

export class Renderer {
  W = 0;
  H = 0;
  private readonly ctx: CanvasRenderingContext2D;
  private image!: ImageData;
  private buf!: Uint32Array;
  /** Перпендикулярна відстань до стіни в кожній колонці — щоб спрайти ховались за стінами. */
  zBuffer = new Float32Array(0);
  /** Куди влучив промінь кожної колонки — для віяла променів на мінімапі. */
  hitX = new Float32Array(0);
  hitY = new Float32Array(0);
  private colOffset = new Float32Array(0);
  private colCos = new Float32Array(0);
  private rowDist = new Float32Array(0);
  private rowShade = new Float32Array(0);
  private readonly hit = makeRayHit();
  private lastFov = -1;
  private sortBuf: Sprite[] = [];

  constructor(private readonly canvas: HTMLCanvasElement, private readonly tex: TextureSet) {
    this.ctx = canvas.getContext("2d", { alpha: false })!;
  }

  resize(W: number, H: number): void {
    if (W === this.W && H === this.H) return;
    this.W = W; this.H = H;
    this.canvas.width = W; this.canvas.height = H;
    this.image = this.ctx.createImageData(W, H);
    this.buf = new Uint32Array(this.image.data.buffer);
    this.zBuffer = new Float32Array(W);
    this.hitX = new Float32Array(W);
    this.hitY = new Float32Array(W);
    this.colOffset = new Float32Array(W);
    this.colCos = new Float32Array(W);
    this.rowDist = new Float32Array(H);
    this.rowShade = new Float32Array(H);
    this.lastFov = -1;
  }

  /** Відстань від ока до площини екрана в пікселях: (W/2) / tan(FOV/2). */
  projDist(fov: number): number {
    return (this.W / 2) / Math.tan(fov / 2);
  }

  render(f: FrameInput): void {
    const { map, player, settings: s } = f;
    const W = this.W, H = this.H, buf = this.buf;
    const fov = (s.fovDeg * Math.PI) / 180;
    const proj = this.projDist(fov);
    const horizon = H / 2;
    const eyeZ = f.eyeZ;
    const px = player.x, py = player.y, pa = player.angle;

    // Кути колонок залежать лише від FOV і ширини — перераховуємо, тільки коли вони змінились.
    if (fov !== this.lastFov) {
      for (let x = 0; x < W; x++) {
        this.colOffset[x] = columnAngleOffset(x, W, fov);
        this.colCos[x] = Math.cos(this.colOffset[x]);
      }
      this.lastFov = fov;
    }

    // Для кожного рядка екрана — на якій відстані промінь торкається підлоги/стелі.
    // Нижче горизонту: підлога, око на висоті eyeZ. Вище: стеля, око на (1 - eyeZ) під нею.
    for (let y = 0; y < H; y++) {
      const dy = y + 0.5 - horizon;
      const d = dy > 0 ? (eyeZ * proj) / dy : ((1 - eyeZ) * proj) / -dy;
      this.rowDist[y] = d;
      this.rowShade[y] = s.shading ? 1 / (1 + d * SHADE_K) : 1;
    }

    const hit = this.hit;
    const wallTex = this.tex.walls;
    const floorT = this.tex.floor.data, ceilT = this.tex.ceiling.data;

    for (let x = 0; x < W; x++) {
      const off = this.colOffset[x];
      const rayAngle = pa + off;
      castRay(map, px, py, rayAngle, hit);
      this.hitX[x] = hit.hitX; this.hitY[x] = hit.hitY;

      // Без корекції беремо «сиру» евклідову відстань — і бачимо риб'яче око.
      let perp = s.fishEyeCorrection ? hit.dist * this.colCos[x] : hit.dist;
      if (perp < 1e-4) perp = 1e-4;
      this.zBuffer[x] = perp;

      // Висота зрізу ∝ 1 / відстань: ближче — вище. Це і є весь «3D»-трюк.
      const top = horizon - ((1 - eyeZ) * proj) / perp;
      const bottom = horizon + (eyeZ * proj) / perp;
      const yTop = Math.max(0, Math.ceil(top - 0.5));
      const yBot = Math.min(H, Math.ceil(bottom - 0.5));

      // --- стеля і підлога ---
      if (s.floorCasting && s.textures) {
        // Напрямок колонки, поділений на cos — щоб rowDist (перпендикулярна) дав точку на підлозі.
        const fdx = Math.cos(rayAngle) / this.colCos[x];
        const fdy = Math.sin(rayAngle) / this.colCos[x];
        for (let y = 0; y < yTop; y++) {
          const d = this.rowDist[y];
          const wx = px + fdx * d, wy = py + fdy * d;
          const tx = ((wx - Math.floor(wx)) * TEX) | 0, ty = ((wy - Math.floor(wy)) * TEX) | 0;
          buf[y * W + x] = shade(ceilT[ty * TEX + tx], this.rowShade[y] * 0.72);
        }
        for (let y = yBot; y < H; y++) {
          const d = this.rowDist[y];
          const wx = px + fdx * d, wy = py + fdy * d;
          const tx = ((wx - Math.floor(wx)) * TEX) | 0, ty = ((wy - Math.floor(wy)) * TEX) | 0;
          buf[y * W + x] = shade(floorT[ty * TEX + tx], this.rowShade[y]);
        }
      } else {
        for (let y = 0; y < yTop; y++) buf[y * W + x] = shade(FLAT_CEIL, this.rowShade[y]);
        for (let y = yBot; y < H; y++) buf[y * W + x] = shade(FLAT_FLOOR, this.rowShade[y]);
      }

      // --- стіна ---
      let t: Texture;
      if (hit.cell === CELL_DOOR) t = this.tex.door;
      else if (hit.cell === CELL_EXIT) t = f.exitUnlocked ? this.tex.exitOpen : this.tex.exitLocked;
      else t = wallTex[hit.cell] ?? wallTex[1];

      let b = s.shading ? 1 / (1 + perp * SHADE_K) : 1;
      if (s.shading && hit.side === 1) b *= 0.78; // горизонтальні грані темніші — кути читаються краще
      if (!s.textures) {
        const c = shade(t.flat, b);
        for (let y = yTop; y < yBot; y++) buf[y * W + x] = c;
        continue;
      }
      const u = Math.min(TEX - 1, (hit.wallX * TEX) | 0);
      const step = TEX / (bottom - top);
      let v = (yTop + 0.5 - top) * step;
      const data = t.data;
      for (let y = yTop; y < yBot; y++, v += step) {
        const ty = Math.min(TEX - 1, v | 0);
        buf[y * W + x] = shade(data[ty * TEX + u], b);
      }
    }

    if (s.sprites) this.drawSprites(f, proj, horizon);
    this.ctx.putImageData(this.image, 0, 0);
  }

  private drawSprites(f: FrameInput, proj: number, horizon: number): void {
    const { player, sprites, settings: s } = f;
    const W = this.W, H = this.H, buf = this.buf;
    const cos = Math.cos(player.angle), sin = Math.sin(player.angle);

    // Малюємо від найдальшого до найближчого (алгоритм художника), щоб ближні перекривали дальні.
    const list = this.sortBuf;
    list.length = 0;
    for (const sp of sprites) {
      if (!sp.alive) continue;
      sp.dist2 = (sp.x - player.x) ** 2 + (sp.y - player.y) ** 2;
      list.push(sp);
    }
    list.sort((a, b) => b.dist2 - a.dist2);

    for (const sp of list) {
      const def = SPRITE_DEFS[sp.kind];
      const dx = sp.x - player.x, dy = sp.y - player.y;
      // Переводимо в систему камери: depth — вперед, right — праворуч.
      const depth = dx * cos + dy * sin;
      if (depth < 0.15) continue; // позаду або впритул
      const right = -dx * sin + dy * cos;
      const screenX = W / 2 + (right / depth) * proj;
      const size = (def.scale * proj) / depth;
      const bob = sp.kind === "key" ? Math.sin(f.time * 3 + sp.phase) * 0.04 : 0;
      const zBot = def.zBottom + bob, zTop = zBot + def.scale;
      const top = horizon - ((zTop - f.eyeZ) * proj) / depth;
      const bottom = horizon + ((f.eyeZ - zBot) * proj) / depth;
      const left = screenX - size / 2;

      const x0 = Math.max(0, Math.ceil(left - 0.5)), x1 = Math.min(W, Math.ceil(left + size - 0.5));
      const y0 = Math.max(0, Math.ceil(top - 0.5)), y1 = Math.min(H, Math.ceil(bottom - 0.5));
      if (x0 >= x1 || y0 >= y1) continue;

      const b = def.emissive || !s.shading ? 1 : 1 / (1 + depth * SHADE_K);
      const data = this.tex.sprites[sp.kind].data;
      const vStep = TEX / (bottom - top);
      for (let x = x0; x < x1; x++) {
        if (depth >= this.zBuffer[x]) continue; // стіна ближче — спрайт за нею
        const u = Math.min(TEX - 1, (((x + 0.5 - left) / size) * TEX) | 0);
        let v = (y0 + 0.5 - top) * vStep;
        for (let y = y0; y < y1; y++, v += vStep) {
          const c = data[Math.min(TEX - 1, v | 0) * TEX + u];
          const a = c >>> 24;
          if (a < 40) continue; // прозорий піксель
          const sc = b === 1 ? c : shade(c, b);
          if (a > 220) buf[y * W + x] = sc | 0xff000000;
          else {
            // Напівпрозорі краї (ореол лампи) — змішуємо з тим, що вже намальовано.
            const k = a / 255, ik = 1 - k, d = buf[y * W + x];
            const r = ((sc & 255) * k + (d & 255) * ik) | 0;
            const g = (((sc >> 8) & 255) * k + ((d >> 8) & 255) * ik) | 0;
            const bl = (((sc >> 16) & 255) * k + ((d >> 16) & 255) * ik) | 0;
            buf[y * W + x] = (0xff000000 | (bl << 16) | (g << 8) | r) >>> 0;
          }
        }
      }
    }
  }
}
