// Тести чистої частини рушія (без DOM): мапа, промені, колізії, прохідність рівнів.
// Запуск: npm test
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import { GameMap, MapError, CELL_DOOR, CELL_EXIT, CELL_EMPTY } from "../build/js/map.js";
import { castRay, makeRayHit, columnAngleOffset, perpendicularDistance } from "../build/js/raycaster.js";
import { Player } from "../build/js/player.js";

const box = GameMap.parse(["11111", "1...1", "1.>.1", "1...1", "11111"].join("\n"));
const close = (a, b, eps = 1e-6) => assert.ok(Math.abs(a - b) < eps, `${a} ≉ ${b}`);

test("парсер: розміри, старт у центрі клітинки, напрямок", () => {
  assert.equal(box.width, 5); assert.equal(box.height, 5);
  close(box.startX, 2.5); close(box.startY, 2.5); close(box.startAngle, 0);
});

test("парсер: коментарі, назва, короткі рядки доповнюються стіною", () => {
  const m = GameMap.parse("name: Тест\n; коментар\n111\n1>\n111");
  assert.equal(m.name, "Тест");
  assert.equal(m.get(2, 1), 1);
});

test("парсер: невідомий символ — зрозуміла помилка з номером рядка", () => {
  assert.throws(() => GameMap.parse("111\n1?1\n111"), (e) => e instanceof MapError && /рядку 2/.test(e.message));
});

test("гравець у стіні або без старту — переноситься в найближчу порожню клітинку", () => {
  const m = GameMap.parse("1111\n1..1\n1111");
  assert.equal(m.get(Math.floor(m.startX), Math.floor(m.startY)), CELL_EMPTY);
});

test("мапа 1×1 без вільного місця — помилка, а не падіння", () => {
  assert.throws(() => GameMap.parse("1"), MapError);
});

test("все за межами мапи — стіна", () => {
  assert.notEqual(box.get(-1, 2), CELL_EMPTY);
  assert.notEqual(box.get(99, 99), CELL_EMPTY);
});

test("промінь праворуч з (2.5, 2.5) влучає в стіну x=4 на відстані 1.5", () => {
  const h = makeRayHit();
  assert.ok(castRay(box, 2.5, 2.5, 0, h));
  close(h.dist, 1.5); assert.equal(h.side, 0); assert.equal(h.mapX, 4);
});

test("промінь строго вгору/вниз (dirX = 0) не ламає DDA", () => {
  const h = makeRayHit();
  castRay(box, 2.5, 2.5, -Math.PI / 2, h); close(h.dist, 1.5, 1e-9); assert.equal(h.side, 1);
  castRay(box, 2.5, 2.5, Math.PI / 2, h); close(h.dist, 1.5, 1e-9);
});

test("діагональний промінь не проскакує між клітинками", () => {
  const h = makeRayHit();
  castRay(box, 2.5, 2.5, Math.PI / 4, h);
  assert.ok(h.cell !== CELL_EMPTY);
  close(h.dist, Math.SQRT2 * 1.5);
});

test("дуже довгий відкритий коридор: промінь зупиняється, без зависання", () => {
  const long = GameMap.parse("1".repeat(200) + "\n1>" + ".".repeat(197) + "1\n" + "1".repeat(200));
  const h = makeRayHit();
  castRay(long, long.startX, long.startY, 0, h, 1000);
  close(h.dist, 197.5); // старт x = 1.5, стіна на x = 199
});

test("відчинені двері пропускають промінь, зачинені — ні", () => {
  const m = GameMap.parse("1111111\n1>.D..1\n1111111");
  const h = makeRayHit();
  castRay(m, m.startX, m.startY, 0, h);
  assert.equal(h.cell, CELL_DOOR);
  m.doorOpen[1 * m.width + 3] = 1;
  castRay(m, m.startX, m.startY, 0, h);
  assert.equal(h.mapX, 6);
});

test("корекція риб'ячого ока: стіна перпендикулярно погляду має однакову відстань у всіх колонках", () => {
  // Гравець дивиться на пряму стіну. Без корекції краї «далі» за центр → стіна вигинається.
  const wall = GameMap.parse(["1111111111111111111", "1.................1", "1.................1",
    "1........^........1", "1111111111111111111"].join("\n"));
  const fov = (66 * Math.PI) / 180, h = makeRayHit();
  const perp = [], raw = [];
  for (const col of [0, 100, 239, 380, 479]) {
    const off = columnAngleOffset(col, 480, fov);
    castRay(wall, wall.startX, wall.startY, wall.startAngle + off, h);
    raw.push(h.dist);
    perp.push(perpendicularDistance(h.dist, wall.startAngle + off, wall.startAngle));
  }
  for (const p of perp) close(p, perp[0], 1e-9);
  assert.ok(raw[0] > raw[2] + 0.3, "без корекції крайні колонки помітно «далі»");
});

test("колізія: гравець не проходить крізь стіну і ковзає вздовж неї", () => {
  const p = new Player(2.5, 2.5, 0);
  const intent = { forward: 1, strafe: 0, turn: 0, run: false };
  for (let i = 0; i < 200; i++) p.update(1 / 60, intent, box, []);
  assert.ok(p.x < 4 - p.radius + 1e-9, "уперся в стіну");
  // Тепер ідемо по діагоналі в стіну: x заблоковано, але y має змінюватись — ковзання.
  p.angle = Math.PI / 4;
  const y0 = p.y;
  for (let i = 0; i < 20; i++) p.update(1 / 60, intent, box, []);
  assert.ok(p.y > y0 + 0.1, "ковзає вздовж стіни, а не стоїть");
});

test("delta time: та сама секунда руху — та сама відстань при 30 і 144 FPS", () => {
  const big = GameMap.parse("1".repeat(40) + "\n1>" + ".".repeat(37) + "1\n" + "1".repeat(40));
  const run = (fps) => {
    const p = new Player(big.startX, big.startY, 0);
    for (let i = 0; i < fps; i++) p.update(1 / fps, { forward: 1, strafe: 0, turn: 0, run: false }, big, []);
    return p.x;
  };
  close(run(30), run(144), 1e-6);
});

// Кожен вбудований рівень має бути прохідним: усі ключі й ліфт досяжні від старту (двері — прохідні).
for (const file of readdirSync(new URL("../maps/", import.meta.url)).filter((f) => f.endsWith(".txt"))) {
  test(`рівень ${file}: усі ключі та ліфт досяжні`, () => {
    const m = GameMap.parse(readFileSync(new URL(`../maps/${file}`, import.meta.url), "utf8"));
    const seen = new Set(), q = [[Math.floor(m.startX), Math.floor(m.startY)]];
    let exitReachable = false;
    const blocked = new Set(m.sprites.filter((s) => s.kind === "ficus").map((s) => `${Math.floor(s.x)},${Math.floor(s.y)}`));
    while (q.length) {
      const [x, y] = q.pop();
      const k = `${x},${y}`;
      if (seen.has(k)) continue;
      seen.add(k);
      for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
        const nx = x + dx, ny = y + dy, c = m.get(nx, ny);
        if (c === CELL_EXIT) exitReachable = true;
        if ((c === CELL_EMPTY || c === CELL_DOOR) && !blocked.has(`${nx},${ny}`)) q.push([nx, ny]);
      }
    }
    assert.ok(exitReachable, "ліфт недосяжний");
    for (const s of m.sprites.filter((s) => s.kind === "key"))
      assert.ok(seen.has(`${Math.floor(s.x)},${Math.floor(s.y)}`), `ключ (${s.x}, ${s.y}) недосяжний`);
    assert.ok(m.keyCount > 0);
  });
}
