// Player — позиція, кут, рух з delta time і колізії з ковзанням уздовж стін.

import { GameMap } from "./map.js";

/** Перешкода-коло (фікус, кіт): гравець не може в неї зайти. */
export interface Blocker { x: number; y: number; r: number; active: boolean }

export interface MoveIntent {
  forward: number;  // -1..1 (W/S)
  strafe: number;   // -1..1 (A/D або Q/E), + — вправо
  turn: number;     // -1..1 (стрілки), + — праворуч
  run: boolean;
}

export class Player {
  x: number;
  y: number;
  angle: number;
  /** Радіус «тіла»: не даємо камері підійти до стіни впритул, інакше стіна заповнює екран і мерехтить. */
  readonly radius = 0.22;
  moveSpeed = 2.6;      // клітинок за секунду
  turnSpeed = 2.4;      // радіан за секунду
  /** Наскільки реально зрушили за останній кадр — для звуку кроків і похитування камери. */
  lastMoved = 0;

  constructor(x: number, y: number, angle: number) {
    this.x = x; this.y = y; this.angle = angle;
  }

  rotate(delta: number): void {
    this.angle += delta;
    // Тримаємо кут у [-π, π], щоб він не ріс нескінченно.
    if (this.angle > Math.PI) this.angle -= Math.PI * 2;
    else if (this.angle < -Math.PI) this.angle += Math.PI * 2;
  }

  update(dt: number, intent: MoveIntent, map: GameMap, blockers: readonly Blocker[]): void {
    this.rotate(intent.turn * this.turnSpeed * dt);

    const cos = Math.cos(this.angle), sin = Math.sin(this.angle);
    // Вектор «вперед» = (cos, sin), «вправо» = (-sin, cos) (вісь y спрямована вниз).
    let mx = cos * intent.forward - sin * intent.strafe;
    let my = sin * intent.forward + cos * intent.strafe;
    const len = Math.hypot(mx, my);
    if (len > 1) { mx /= len; my /= len; } // по діагоналі не швидше, ніж прямо

    const speed = this.moveSpeed * (intent.run ? 1.7 : 1) * dt;
    const ox = this.x, oy = this.y;
    // Осі окремо: якщо рух по x врізається в стіну, рух по y все одно проходить —
    // саме так гравець «ковзає» вздовж стіни, а не зупиняється намертво.
    const nx = this.x + mx * speed;
    if (this.canStand(nx, this.y, map, blockers)) this.x = nx;
    const ny = this.y + my * speed;
    if (this.canStand(this.x, ny, map, blockers)) this.y = ny;
    this.lastMoved = Math.hypot(this.x - ox, this.y - oy);
  }

  /** Перевіряємо ДО руху: чи вміщається коло гравця в точці (x, y). */
  canStand(x: number, y: number, map: GameMap, blockers: readonly Blocker[]): boolean {
    const r = this.radius;
    // Чотири кути квадрата навколо гравця — достатньо, бо радіус < половини клітинки.
    if (map.isSolidCell(Math.floor(x - r), Math.floor(y - r))) return false;
    if (map.isSolidCell(Math.floor(x + r), Math.floor(y - r))) return false;
    if (map.isSolidCell(Math.floor(x - r), Math.floor(y + r))) return false;
    if (map.isSolidCell(Math.floor(x + r), Math.floor(y + r))) return false;
    for (const b of blockers) {
      if (!b.active) continue;
      const dx = x - b.x, dy = y - b.y, rr = r + b.r;
      if (dx * dx + dy * dy < rr * rr) {
        // Дозволяємо рух, який віддаляє від перешкоди, — щоб не застрягнути, якщо вже в ній.
        const cur = (this.x - b.x) ** 2 + (this.y - b.y) ** 2;
        if (dx * dx + dy * dy < cur) return false;
      }
    }
    return true;
  }

  /** Чи перекриває гравець клітинку (щоб не зачинити двері в себе на голові). */
  overlapsCell(cx: number, cy: number): boolean {
    const r = this.radius;
    return this.x + r > cx && this.x - r < cx + 1 && this.y + r > cy && this.y - r < cy + 1;
  }
}
