// GameMap — 2D-сітка клітинок + завантаження з тексту.
// Жодного DOM тут немає: модуль можна тестувати в Node.

/** Коди клітинок у сітці. 0 — порожньо, 1..6 — стіни різних типів. */
export const CELL_EMPTY = 0;
export const WALL_TYPES = 6;          // '1'..'6'
export const CELL_DOOR = 10;          // 'D' — двері, що відсуваються по E
export const CELL_EXIT = 11;          // 'X' — ліфт: вихід з рівня, потрібні всі ключі

export type SpriteKind = "key" | "lamp" | "ficus" | "cat";

export interface SpriteSpawn {
  kind: SpriteKind;
  x: number;   // центр клітинки, у координатах мапи
  y: number;
}

/** Символи спрайтів у текстовому форматі мапи. */
const SPRITE_CHARS: Record<string, SpriteKind> = {
  k: "key",
  l: "lamp",
  f: "ficus",
  c: "cat",
};

/** Символи старту гравця: напрямок погляду (кут у радіанах; y росте вниз). */
const START_CHARS: Record<string, number> = {
  ">": 0,
  "v": Math.PI / 2,
  "<": Math.PI,
  "^": -Math.PI / 2,
};

export class MapError extends Error {}

export class GameMap {
  readonly width: number;
  readonly height: number;
  readonly name: string;
  /** Тип клітинки, індекс = y * width + x. */
  readonly cells: Uint8Array;
  /** Наскільки відчинені двері (0 — зачинені, 1 — повністю відсунуті). */
  readonly doorOpen: Float32Array;
  /** Куди рухаються двері: 1 — відчиняються, 0 — зачиняються. */
  readonly doorTarget: Float32Array;
  readonly sprites: SpriteSpawn[];
  readonly startX: number;
  readonly startY: number;
  readonly startAngle: number;
  /** Скільки ключів треба зібрати, щоб поїхав ліфт. */
  readonly keyCount: number;

  constructor(name: string, rows: string[]) {
    this.name = name;
    this.height = rows.length;
    this.width = rows.reduce((m, r) => Math.max(m, r.length), 0);
    if (this.width === 0 || this.height === 0) throw new MapError("Мапа порожня.");

    const n = this.width * this.height;
    this.cells = new Uint8Array(n);
    this.doorOpen = new Float32Array(n);
    this.doorTarget = new Float32Array(n);
    this.sprites = [];

    let sx = -1, sy = -1, sa = 0;
    for (let y = 0; y < this.height; y++) {
      const row = rows[y];
      for (let x = 0; x < this.width; x++) {
        // Короткі рядки доповнюємо стіною — мапа завжди прямокутна.
        const ch = x < row.length ? row[x] : "1";
        const i = y * this.width + x;
        if (ch >= "1" && ch <= String(WALL_TYPES)) this.cells[i] = ch.charCodeAt(0) - 48;
        else if (ch === "#") this.cells[i] = 1;
        else if (ch === "D") this.cells[i] = CELL_DOOR;
        else if (ch === "X") this.cells[i] = CELL_EXIT;
        else {
          this.cells[i] = CELL_EMPTY;
          if (ch in START_CHARS) { sx = x; sy = y; sa = START_CHARS[ch]; }
          else if (ch in SPRITE_CHARS) this.sprites.push({ kind: SPRITE_CHARS[ch], x: x + 0.5, y: y + 0.5 });
          else if (ch !== "." && ch !== "0" && ch !== " ")
            throw new MapError(`Невідомий символ «${ch}» у рядку ${y + 1}, колонка ${x + 1}.`);
        }
      }
    }

    // Гравця не поставили або поставили в стіну — шукаємо найближчу порожню клітинку.
    if (sx < 0 || this.isSolidCell(sx, sy)) {
      const free = this.nearestEmpty(Math.max(sx, 0), Math.max(sy, 0));
      if (!free) throw new MapError("На мапі немає жодної порожньої клітинки — гравцю ніде стати.");
      [sx, sy] = free;
    }
    this.startX = sx + 0.5;
    this.startY = sy + 0.5;
    this.startAngle = sa;
    this.keyCount = this.sprites.filter((s) => s.kind === "key").length;
  }

  /** Текстовий формат: рядки з «;» — коментарі, «name: …» — назва рівня. */
  static parse(text: string, fallbackName = "Власна мапа"): GameMap {
    let name = fallbackName;
    const rows: string[] = [];
    for (const raw of text.replace(/\r/g, "").split("\n")) {
      const line = raw.replace(/\s+$/, "");
      if (line.startsWith(";")) continue;
      const m = /^name:\s*(.+)$/i.exec(line);
      if (m) { name = m[1].trim(); continue; }
      if (line.length === 0) { if (rows.length) rows.push(""); continue; }
      rows.push(line);
    }
    while (rows.length && rows[rows.length - 1] === "") rows.pop();
    return new GameMap(name, rows);
  }

  inBounds(x: number, y: number): boolean {
    return x >= 0 && y >= 0 && x < this.width && y < this.height;
  }

  /** Тип клітинки; усе за межами мапи вважаємо бетонною стіною (тип 4). */
  get(x: number, y: number): number {
    if (!this.inBounds(x, y)) return 4;
    return this.cells[y * this.width + x];
  }

  /** Чи блокує клітинка рух. Двері — тверді, доки не відчинились майже повністю. */
  isSolidCell(x: number, y: number): boolean {
    const c = this.get(x, y);
    if (c === CELL_EMPTY) return false;
    if (c === CELL_DOOR) return this.doorOpen[y * this.width + x] < 0.95;
    return true;
  }

  /** Анімація дверей: рухаємо doorOpen до doorTarget зі швидкістю speed (частка за секунду). */
  updateDoors(dt: number, speed = 1.6): void {
    for (let i = 0; i < this.cells.length; i++) {
      if (this.cells[i] !== CELL_DOOR) continue;
      const cur = this.doorOpen[i], target = this.doorTarget[i];
      if (cur === target) continue;
      const step = speed * dt;
      this.doorOpen[i] = cur < target ? Math.min(target, cur + step) : Math.max(target, cur - step);
    }
  }

  private nearestEmpty(x0: number, y0: number): [number, number] | null {
    // BFS від заданої клітинки — перша порожня і є найближчою.
    const seen = new Uint8Array(this.width * this.height);
    const qx: number[] = [Math.min(x0, this.width - 1)];
    const qy: number[] = [Math.min(y0, this.height - 1)];
    seen[qy[0] * this.width + qx[0]] = 1;
    for (let h = 0; h < qx.length; h++) {
      const x = qx[h], y = qy[h];
      if (this.get(x, y) === CELL_EMPTY) return [x, y];
      for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
        const nx = x + dx, ny = y + dy;
        if (!this.inBounds(nx, ny) || seen[ny * this.width + nx]) continue;
        seen[ny * this.width + nx] = 1;
        qx.push(nx); qy.push(ny);
      }
    }
    return null;
  }
}
