// Raycaster — чиста математика: пустити промінь, знайти стіну, повернути інфо про влучання.
// Нічого не малює і нічого не алокує в гарячому циклі: результат пишеться в переданий RayHit.

import { GameMap, CELL_EMPTY, CELL_DOOR } from "./map.js";

export interface RayHit {
  /** Евклідова відстань уздовж променя (до корекції риб'ячого ока). */
  dist: number;
  /** 0 — влучили у вертикальну грань клітинки (перетнули лінію x = const), 1 — у горизонтальну. */
  side: number;
  /** Тип клітинки, в яку влучили. */
  cell: number;
  /** Де саме на грані влучили, 0..1 — це колонка текстури (u). */
  wallX: number;
  mapX: number;
  mapY: number;
  hitX: number;
  hitY: number;
}

export function makeRayHit(): RayHit {
  return { dist: 0, side: 0, cell: 0, wallX: 0, mapX: 0, mapY: 0, hitX: 0, hitY: 0 };
}

/**
 * DDA (Digital Differential Analyzer): промінь стрибає від лінії сітки до лінії сітки,
 * тому перевіряє рівно ті клітинки, які перетинає, — швидко й без «пропусків» на кутах.
 *
 * deltaX — яку відстань уздовж променя треба пройти, щоб перетнути одну клітинку по x;
 * sideX  — відстань від старту до найближчої вертикальної лінії сітки.
 * На кожному кроці йдемо туди, де лінія ближча.
 */
export function castRay(
  map: GameMap, px: number, py: number, angle: number, out: RayHit, maxDist = 64,
): boolean {
  const dirX = Math.cos(angle);
  const dirY = Math.sin(angle);
  let mapX = Math.floor(px);
  let mapY = Math.floor(py);

  // Промінь строго вздовж осі: 1/0 = нескінченність, лінію цієї осі він ніколи не перетне.
  const deltaX = dirX === 0 ? 1e30 : Math.abs(1 / dirX);
  const deltaY = dirY === 0 ? 1e30 : Math.abs(1 / dirY);
  const stepX = dirX < 0 ? -1 : 1;
  const stepY = dirY < 0 ? -1 : 1;
  let sideX = dirX < 0 ? (px - mapX) * deltaX : (mapX + 1 - px) * deltaX;
  let sideY = dirY < 0 ? (py - mapY) * deltaY : (mapY + 1 - py) * deltaY;

  // Обмеження кроків захищає від нескінченного циклу на відкритих/битих мапах.
  const maxSteps = (map.width + map.height) * 2 + 8;
  for (let step = 0; step < maxSteps; step++) {
    let dist: number, side: number;
    if (sideX < sideY) { dist = sideX; sideX += deltaX; mapX += stepX; side = 0; }
    else { dist = sideY; sideY += deltaY; mapY += stepY; side = 1; }
    if (dist > maxDist) break;

    const cell = map.get(mapX, mapY);
    if (cell === CELL_EMPTY) continue;

    const hitX = px + dirX * dist;
    const hitY = py + dirY * dist;
    // Координата влучання вздовж грані, у світових осях (однакова з обох боків стіни).
    let wallX = side === 0 ? hitY - Math.floor(hitY) : hitX - Math.floor(hitX);

    if (cell === CELL_DOOR) {
      // Двері відсуваються вбік: відчинена частина [0, open) — прозора, промінь летить далі.
      // Перевіряємо до віддзеркалення, щоб двері з обох боків їхали в один і той самий бік.
      const open = map.doorOpen[mapY * map.width + mapX];
      if (wallX < open) continue;
      wallX -= open; // текстура «їде» разом з дверима
    }
    // Віддзеркалюємо, щоб текстура на всіх гранях читалась зліва направо, а не навпаки.
    if ((side === 0 && dirX < 0) || (side === 1 && dirY > 0)) wallX = 1 - wallX;

    out.dist = dist; out.side = side; out.cell = cell; out.wallX = wallX;
    out.mapX = mapX; out.mapY = mapY; out.hitX = hitX; out.hitY = hitY;
    return true;
  }
  // Нічого не знайшли в межах maxDist — повертаємо «стіну на горизонті».
  out.dist = maxDist; out.side = 0; out.cell = 4; out.wallX = 0;
  out.mapX = mapX; out.mapY = mapY; out.hitX = px + dirX * maxDist; out.hitY = py + dirY * maxDist;
  return false;
}

/**
 * Кут променя для колонки екрана. Беремо atan, а не лінійний розподіл кутів:
 * так колонки відповідають рівномірним крокам по плоскому екрану, і прямі стіни лишаються прямими.
 * (Формула з лаби `playerAngle + (i/N - 0.5)·FOV` — це наближення; для FOV ≤ 60° різниця мала.)
 */
export function columnAngleOffset(col: number, columns: number, fov: number): number {
  const screenX = ((col + 0.5) / columns - 0.5) * 2; // -1..1
  return Math.atan(screenX * Math.tan(fov / 2));
}

/** Корекція риб'ячого ока: евклідову відстань проектуємо на напрямок погляду. */
export function perpendicularDistance(dist: number, rayAngle: number, playerAngle: number): number {
  return dist * Math.cos(rayAngle - playerAngle);
}
