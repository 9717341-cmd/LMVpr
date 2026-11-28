// Процедурні текстури 64×64: малюємо Canvas 2D-примітивами один раз на старті,
// потім читаємо пікселі в Uint32Array — рендерер працює лише з масивами чисел.
// Жодних файлів-картинок: увесь «арт» — це код нижче.

export const TEX = 64;

export interface Texture {
  data: Uint32Array; // 0xAABBGGRR (little-endian ImageData)
  /** Середній колір — для режиму «без текстур» (пласке заливання). */
  flat: number;
}

export interface TextureSet {
  walls: Texture[];      // індекс = тип стіни 1..6 (0 не використовується)
  door: Texture;
  exitLocked: Texture;
  exitOpen: Texture;
  floor: Texture;
  ceiling: Texture;
  sprites: Record<"key" | "lamp" | "ficus" | "cat", Texture>;
}

/** Детермінований генератор випадкових чисел — текстури однакові при кожному запуску. */
function rng(seed: number): () => number {
  let s = seed >>> 0;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = s;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

type Ctx = CanvasRenderingContext2D;

function make(draw: (g: Ctx, rnd: () => number) => void, seed: number): Texture {
  const c = document.createElement("canvas");
  c.width = TEX; c.height = TEX;
  const g = c.getContext("2d", { willReadFrequently: true })!;
  g.imageSmoothingEnabled = false;
  draw(g, rng(seed));
  const img = g.getImageData(0, 0, TEX, TEX);
  const data = new Uint32Array(img.data.buffer.slice(0));
  let r = 0, gg = 0, b = 0, n = 0;
  for (let i = 0; i < data.length; i++) {
    const p = data[i];
    if ((p >>> 24) < 128) continue;
    r += p & 255; gg += (p >> 8) & 255; b += (p >> 16) & 255; n++;
  }
  n = Math.max(n, 1);
  const flat = (0xff << 24) | (Math.round(b / n) << 16) | (Math.round(gg / n) << 8) | Math.round(r / n);
  return { data, flat: flat >>> 0 };
}

/** Дрібний шум поверх: робить пласкі заливки схожими на матеріал. */
function noise(g: Ctx, rnd: () => number, x: number, y: number, w: number, h: number, amount: number, count: number) {
  for (let i = 0; i < count; i++) {
    const v = rnd() < 0.5 ? 0 : 255;
    g.fillStyle = `rgba(${v},${v},${v},${amount * rnd()})`;
    g.fillRect(x + Math.floor(rnd() * w), y + Math.floor(rnd() * h), 1, 1);
  }
}

// ---------- стіни ----------

/** 1 — класичний під'їзд: знизу олійна фарба, зверху побілка, між ними смуга. */
function paintedWall(g: Ctx, rnd: () => number) {
  g.fillStyle = "#d8d2bd"; g.fillRect(0, 0, TEX, 26);
  noise(g, rnd, 0, 0, TEX, 26, 0.18, 260);
  g.fillStyle = "#2f6f62"; g.fillRect(0, 26, TEX, 38);
  // відблиск олійної фарби
  const grad = g.createLinearGradient(0, 26, 0, 64);
  grad.addColorStop(0, "rgba(255,255,255,0.10)"); grad.addColorStop(1, "rgba(0,0,0,0.18)");
  g.fillStyle = grad; g.fillRect(0, 26, TEX, 38);
  noise(g, rnd, 0, 26, TEX, 38, 0.12, 300);
  g.fillStyle = "#1d4a40"; g.fillRect(0, 25, TEX, 2);
  // подряпини та облуплена фарба
  for (let i = 0; i < 5; i++) {
    const x = Math.floor(rnd() * 60), y = 30 + Math.floor(rnd() * 30);
    g.fillStyle = "rgba(200,195,175,0.7)"; g.fillRect(x, y, 1 + Math.floor(rnd() * 4), 1 + Math.floor(rnd() * 2));
  }
  g.strokeStyle = "rgba(20,30,28,0.5)"; g.lineWidth = 1;
  g.beginPath(); g.moveTo(10, 40); g.lineTo(18, 44); g.lineTo(14, 49); g.stroke();
}

/** 2 — червона цегла. */
function brick(g: Ctx, rnd: () => number) {
  g.fillStyle = "#6e6259"; g.fillRect(0, 0, TEX, TEX);
  for (let row = 0; row < 8; row++) {
    const off = row % 2 ? 8 : 0;
    for (let col = -1; col < 4; col++) {
      const x = col * 16 + off, y = row * 8;
      const k = 0.8 + rnd() * 0.35;
      g.fillStyle = `rgb(${Math.round(150 * k)},${Math.round(62 * k)},${Math.round(44 * k)})`;
      g.fillRect(x + 1, y + 1, 14, 6);
    }
  }
  noise(g, rnd, 0, 0, TEX, TEX, 0.25, 500);
}

/** 3 — кахель, як у старих ванних і на першому поверсі. */
function tile(g: Ctx, rnd: () => number) {
  g.fillStyle = "#8a9a9c"; g.fillRect(0, 0, TEX, TEX);
  for (let y = 0; y < 8; y++) for (let x = 0; x < 8; x++) {
    const blue = (x + y * 3) % 7 === 0;
    const k = 0.92 + rnd() * 0.08;
    g.fillStyle = blue ? `rgb(${Math.round(70 * k)},${Math.round(120 * k)},${Math.round(160 * k)})`
                       : `rgb(${Math.round(222 * k)},${Math.round(228 * k)},${Math.round(224 * k)})`;
    g.fillRect(x * 8 + 1, y * 8 + 1, 7, 7);
    g.fillStyle = "rgba(255,255,255,0.35)"; g.fillRect(x * 8 + 1, y * 8 + 1, 7, 1);
  }
  // кілька відбитих плиток
  for (let i = 0; i < 3; i++) {
    const x = Math.floor(rnd() * 8) * 8, y = Math.floor(rnd() * 8) * 8;
    g.fillStyle = "#7b7468"; g.fillRect(x + 2, y + 3, 4, 3);
  }
}

/** 4 — бетонна панель зі швами і патьоками. */
function concrete(g: Ctx, rnd: () => number) {
  g.fillStyle = "#83807a"; g.fillRect(0, 0, TEX, TEX);
  noise(g, rnd, 0, 0, TEX, TEX, 0.3, 1200);
  g.fillStyle = "#5c5a55"; g.fillRect(0, 0, TEX, 1); g.fillRect(0, 0, 1, TEX);
  for (let i = 0; i < 4; i++) {
    const x = Math.floor(rnd() * 60);
    const grad = g.createLinearGradient(0, 0, 0, 64);
    grad.addColorStop(0, "rgba(60,50,40,0.35)"); grad.addColorStop(1, "rgba(60,50,40,0)");
    g.fillStyle = grad; g.fillRect(x, 1, 2 + Math.floor(rnd() * 3), 20 + rnd() * 40);
  }
}

/** 5 — поштові скриньки з номерами квартир. */
function mailboxes(g: Ctx, rnd: () => number) {
  paintedWall(g, rnd);
  g.fillStyle = "#3b4a5a"; g.fillRect(6, 14, 52, 38);
  let n = 37;
  for (let r = 0; r < 3; r++) for (let c = 0; c < 4; c++) {
    const x = 8 + c * 12.5, y = 16 + r * 12;
    g.fillStyle = (r + c) % 3 === 0 ? "#5d7590" : "#55697f"; g.fillRect(x, y, 11, 10);
    g.fillStyle = "#1a222b"; g.fillRect(x + 2, y + 2, 7, 2);
    g.fillStyle = "#e8e0c0"; g.font = "bold 5px monospace"; g.fillText(String(n++), x + 2, y + 9);
  }
}

/** 6 — вікно на сходовому прольоті: ніч і сусідній будинок. */
function windowWall(g: Ctx, rnd: () => number) {
  paintedWall(g, rnd);
  g.fillStyle = "#e9e4d4"; g.fillRect(10, 6, 44, 40);
  g.fillStyle = "#0c1328"; g.fillRect(13, 9, 38, 34);
  // будинок навпроти з кількома світлими вікнами
  g.fillStyle = "#1b2238"; g.fillRect(13, 22, 38, 21);
  for (let y = 0; y < 3; y++) for (let x = 0; x < 6; x++) {
    g.fillStyle = rnd() < 0.3 ? "#e8c46a" : "#252c44"; g.fillRect(15 + x * 6, 24 + y * 6, 3, 3);
  }
  for (let i = 0; i < 6; i++) { g.fillStyle = "#c8d0ff"; g.fillRect(14 + Math.floor(rnd() * 36), 10 + Math.floor(rnd() * 10), 1, 1); }
  g.fillStyle = "#e9e4d4"; g.fillRect(31, 9, 2, 34); g.fillRect(13, 24, 38, 2);
  g.fillStyle = "#cfc8b4"; g.fillRect(8, 46, 48, 3); // підвіконня
}

// ---------- двері, ліфт ----------

/** Двері, оббиті дерматином, з «гвоздиками» ромбом — впізнає кожен. */
function door(g: Ctx, rnd: () => number) {
  g.fillStyle = "#3a2a20"; g.fillRect(0, 0, TEX, TEX);
  g.fillStyle = "#6b2f25"; g.fillRect(3, 2, 58, 62);
  noise(g, rnd, 3, 2, 58, 62, 0.15, 400);
  g.fillStyle = "rgba(0,0,0,0.25)";
  for (let y = 4; y < 64; y += 10) for (let x = 5 + ((y / 10) % 2 ? 5 : 0); x < 60; x += 10) {
    g.fillRect(x, y, 1, 1);
  }
  g.fillStyle = "#d8b45a";
  for (let y = 4; y < 64; y += 10) for (let x = 5 + ((y / 10) % 2 ? 5 : 0); x < 60; x += 10) g.fillRect(x, y - 1, 1, 1);
  g.fillStyle = "#c9a54b"; g.fillRect(50, 32, 6, 3); // ручка
  g.fillStyle = "#e8e2cc"; g.fillRect(26, 10, 12, 7);
  g.fillStyle = "#202020"; g.font = "bold 6px monospace"; g.fillText("47", 28, 16);
}

function elevator(lit: boolean) {
  return (g: Ctx, rnd: () => number) => {
    concrete(g, rnd);
    g.fillStyle = "#4a4d50"; g.fillRect(6, 10, 52, 54);
    g.fillStyle = "#8c9196"; g.fillRect(9, 13, 23, 51); g.fillRect(33, 13, 22, 51);
    noise(g, rnd, 9, 13, 46, 51, 0.15, 250);
    g.fillStyle = "#2a2c2e"; g.fillRect(32, 13, 1, 51);
    g.fillStyle = "#222"; g.fillRect(22, 2, 20, 7);
    g.fillStyle = lit ? "#7dff8a" : "#ff4a3a";
    g.font = "bold 6px monospace"; g.fillText("ЛІФТ", 24, 8);
    g.fillStyle = "#2b2b2b"; g.fillRect(59, 34, 4, 8);
    g.fillStyle = lit ? "#7dff8a" : "#ff4a3a"; g.fillRect(60, 36, 2, 2);
  };
}

// ---------- підлога і стеля ----------

function floorTile(g: Ctx, rnd: () => number) {
  for (let y = 0; y < 8; y++) for (let x = 0; x < 8; x++) {
    const dark = (x + y) % 2 === 0;
    const k = 0.9 + rnd() * 0.15;
    g.fillStyle = dark ? `rgb(${Math.round(120 * k)},${Math.round(70 * k)},${Math.round(48 * k)})`
                       : `rgb(${Math.round(196 * k)},${Math.round(170 * k)},${Math.round(130 * k)})`;
    g.fillRect(x * 8, y * 8, 8, 8);
  }
  noise(g, rnd, 0, 0, TEX, TEX, 0.2, 600);
}

function ceiling(g: Ctx, rnd: () => number) {
  g.fillStyle = "#c9c4b4"; g.fillRect(0, 0, TEX, TEX);
  noise(g, rnd, 0, 0, TEX, TEX, 0.15, 800);
  g.strokeStyle = "rgba(90,80,60,0.45)"; g.lineWidth = 1;
  g.beginPath(); let x = 5, y = 20; g.moveTo(x, y);
  for (let i = 0; i < 8; i++) { x += 4 + rnd() * 5; y += (rnd() - 0.5) * 8; g.lineTo(x, y); }
  g.stroke();
  g.fillStyle = "rgba(120,100,60,0.18)"; g.beginPath(); g.arc(44, 46, 9, 0, Math.PI * 2); g.fill();
}

// ---------- спрайти (прозорий фон) ----------

function keySprite(g: Ctx) {
  g.fillStyle = "#e7b93c"; g.strokeStyle = "#8a6512"; g.lineWidth = 2;
  g.beginPath(); g.arc(22, 32, 9, 0, Math.PI * 2); g.fill(); g.stroke();
  g.clearRect(19, 29, 6, 6);
  g.fillRect(30, 29, 24, 6); g.strokeRect(30, 29, 24, 6);
  g.fillRect(44, 35, 4, 7); g.fillRect(50, 35, 4, 5);
  g.fillStyle = "#fff3b0"; g.fillRect(33, 30, 18, 1);
}

function lampSprite(g: Ctx) {
  g.fillStyle = "#222"; g.fillRect(31, 0, 2, 30);
  g.fillStyle = "#555"; g.fillRect(28, 28, 8, 6);
  const rg = g.createRadialGradient(32, 44, 1, 32, 44, 18);
  rg.addColorStop(0, "rgba(255,250,210,1)"); rg.addColorStop(0.45, "rgba(255,225,140,0.95)");
  rg.addColorStop(0.55, "rgba(255,210,120,0.35)"); rg.addColorStop(1, "rgba(255,200,100,0)");
  g.fillStyle = rg; g.beginPath(); g.arc(32, 44, 18, 0, Math.PI * 2); g.fill();
  g.fillStyle = "#fffbe6"; g.beginPath(); g.ellipse(32, 43, 6, 8, 0, 0, Math.PI * 2); g.fill();
}

function ficusSprite(g: Ctx, rnd: () => number) {
  g.fillStyle = "#9a4f2a"; g.beginPath(); g.moveTo(20, 46); g.lineTo(44, 46); g.lineTo(40, 63); g.lineTo(24, 63); g.fill();
  g.fillStyle = "#b5653a"; g.fillRect(18, 44, 28, 4);
  g.strokeStyle = "#4b3a1e"; g.lineWidth = 2; g.beginPath(); g.moveTo(32, 45); g.lineTo(31, 14); g.stroke();
  for (let i = 0; i < 26; i++) {
    const a = rnd() * Math.PI * 2, d = rnd() * 16;
    const x = 32 + Math.cos(a) * d, y = 22 + Math.sin(a) * d * 0.9;
    g.fillStyle = rnd() < 0.5 ? "#2f7a3a" : "#3f9a48";
    g.beginPath(); g.ellipse(x, y, 5, 2.6, a, 0, Math.PI * 2); g.fill();
  }
}

function catSprite(g: Ctx) {
  g.fillStyle = "#5a5a60";
  g.beginPath(); g.ellipse(32, 52, 14, 11, 0, 0, Math.PI * 2); g.fill();          // тулуб
  g.beginPath(); g.arc(32, 34, 9, 0, Math.PI * 2); g.fill();                        // голова
  g.beginPath(); g.moveTo(24, 30); g.lineTo(25, 20); g.lineTo(30, 27); g.fill();    // вуха
  g.beginPath(); g.moveTo(40, 30); g.lineTo(39, 20); g.lineTo(34, 27); g.fill();
  g.strokeStyle = "#5a5a60"; g.lineWidth = 4; g.lineCap = "round";
  g.beginPath(); g.moveTo(45, 58); g.quadraticCurveTo(56, 56, 52, 44); g.stroke();  // хвіст
  g.fillStyle = "#c8f060"; g.fillRect(27, 32, 3, 3); g.fillRect(34, 32, 3, 3);        // очі світяться
  g.fillStyle = "#111"; g.fillRect(28, 32, 1, 3); g.fillRect(35, 32, 1, 3);
  g.fillStyle = "#e7a0a0"; g.fillRect(31, 37, 2, 1);
}

export function buildTextures(): TextureSet {
  const walls: Texture[] = [];
  const wallDraw = [paintedWall, paintedWall, brick, tile, concrete, mailboxes, windowWall];
  for (let i = 0; i <= 6; i++) walls.push(make(wallDraw[i], 100 + i));
  return {
    walls,
    door: make(door, 7),
    exitLocked: make(elevator(false), 8),
    exitOpen: make(elevator(true), 8),
    floor: make(floorTile, 9),
    ceiling: make(ceiling, 10),
    sprites: {
      key: make(keySprite, 11),
      lamp: make(lampSprite, 12),
      ficus: make(ficusSprite, 13),
      cat: make(catSprite, 14),
    },
  };
}
