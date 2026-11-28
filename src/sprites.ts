// Спрайти-«білборди»: плоскі картинки, які завжди повернуті до камери.

import type { SpriteKind, SpriteSpawn } from "./map.js";

export interface SpriteDef {
  /** Розмір у світі (клітинках): і ширина, і висота — текстура квадратна. */
  scale: number;
  /** На якій висоті нижній край (0 — підлога, 1 — стеля). */
  zBottom: number;
  /** Не темніє з відстанню (лампочка світиться сама). */
  emissive: boolean;
  /** Радіус перешкоди; 0 — крізь спрайт можна пройти. */
  blockRadius: number;
}

export const SPRITE_DEFS: Record<SpriteKind, SpriteDef> = {
  key:   { scale: 0.32, zBottom: 0.18, emissive: false, blockRadius: 0 },
  lamp:  { scale: 0.5,  zBottom: 0.5,  emissive: true,  blockRadius: 0 },
  ficus: { scale: 0.75, zBottom: 0,    emissive: false, blockRadius: 0.28 },
  cat:   { scale: 0.42, zBottom: 0,    emissive: false, blockRadius: 0.18 },
};

export interface Sprite {
  kind: SpriteKind;
  x: number;
  y: number;
  /** Ключ підібрали — більше не малюємо. */
  alive: boolean;
  /** Квадрат відстані до гравця — рахуємо щокадру для сортування. */
  dist2: number;
  /** Фаза анімації (ключ гойдається). */
  phase: number;
}

export function spawnSprites(spawns: readonly SpriteSpawn[]): Sprite[] {
  return spawns.map((s, i) => ({ kind: s.kind, x: s.x, y: s.y, alive: true, dist2: 0, phase: i * 1.7 }));
}
