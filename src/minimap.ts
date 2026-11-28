// Minimap — вигляд згори: стіни, двері, ключі, гравець і віяло променів.

import { GameMap, CELL_DOOR, CELL_EXIT, CELL_EMPTY } from "./map.js";
import type { Player } from "./player.js";
import type { Sprite } from "./sprites.js";

const WALL_COLORS = ["", "#2f6f62", "#8e3e2c", "#b9c4c4", "#77746e", "#4f6580", "#3a4d74"];

export class Minimap {
  private readonly ctx: CanvasRenderingContext2D;
  constructor(private readonly canvas: HTMLCanvasElement) {
    this.ctx = canvas.getContext("2d")!;
  }

  draw(map: GameMap, player: Player, sprites: readonly Sprite[], hitX: Float32Array, hitY: Float32Array,
       showRays: boolean, exitUnlocked: boolean): void {
    const c = this.canvas, g = this.ctx;
    // Висота canvas під пропорції мапи — без порожніх смуг.
    const wantH = Math.round(c.width * Math.min(1.4, map.height / map.width));
    if (c.height !== wantH) c.height = wantH;
    // Масштаб: уся мапа влазить у canvas.
    const cell = Math.min(c.width / map.width, c.height / map.height);
    const ox = (c.width - cell * map.width) / 2, oy = (c.height - cell * map.height) / 2;

    g.fillStyle = "#0b0a09"; g.fillRect(0, 0, c.width, c.height);
    for (let y = 0; y < map.height; y++) for (let x = 0; x < map.width; x++) {
      const t = map.get(x, y);
      if (t === CELL_EMPTY) { g.fillStyle = "#24211d"; }
      else if (t === CELL_DOOR) {
        const open = map.doorOpen[y * map.width + x];
        g.fillStyle = "#24211d"; g.fillRect(ox + x * cell, oy + y * cell, cell, cell);
        g.fillStyle = "#b0553f";
        g.fillRect(ox + (x + open) * cell, oy + y * cell, cell * (1 - open), cell);
        continue;
      }
      else if (t === CELL_EXIT) g.fillStyle = exitUnlocked ? "#5fdc6c" : "#d9473a";
      else g.fillStyle = WALL_COLORS[t] ?? "#777";
      g.fillRect(ox + x * cell, oy + y * cell, cell, cell);
    }
    // тонка сітка
    g.strokeStyle = "rgba(0,0,0,0.35)"; g.lineWidth = 1;
    g.beginPath();
    for (let x = 0; x <= map.width; x++) { g.moveTo(ox + x * cell, oy); g.lineTo(ox + x * cell, oy + map.height * cell); }
    for (let y = 0; y <= map.height; y++) { g.moveTo(ox, oy + y * cell); g.lineTo(ox + map.width * cell, oy + y * cell); }
    g.stroke();

    const sx = ox + player.x * cell, sy = oy + player.y * cell;
    if (showRays && hitX.length) {
      // Віяло: кожен n-й промінь, щоб не залити все суцільно.
      g.strokeStyle = "rgba(255, 226, 120, 0.22)";
      g.beginPath();
      const every = Math.max(1, Math.floor(hitX.length / 80));
      for (let i = 0; i < hitX.length; i += every) {
        g.moveTo(sx, sy); g.lineTo(ox + hitX[i] * cell, oy + hitY[i] * cell);
      }
      g.moveTo(sx, sy); g.lineTo(ox + hitX[hitX.length - 1] * cell, oy + hitY[hitY.length - 1] * cell);
      g.stroke();
    }

    for (const s of sprites) {
      if (!s.alive) continue;
      g.fillStyle = s.kind === "key" ? "#f2c440" : s.kind === "lamp" ? "#fff2b0" : s.kind === "cat" ? "#b8b8c0" : "#3f9a48";
      const r = s.kind === "key" ? Math.max(2, cell * 0.2) : Math.max(1.5, cell * 0.14);
      g.beginPath(); g.arc(ox + s.x * cell, oy + s.y * cell, r, 0, Math.PI * 2); g.fill();
    }

    // гравець + лінія погляду
    g.fillStyle = "#ff5040";
    g.beginPath(); g.arc(sx, sy, Math.max(3, cell * 0.25), 0, Math.PI * 2); g.fill();
    g.strokeStyle = "#ff5040"; g.lineWidth = 2;
    g.beginPath(); g.moveTo(sx, sy);
    g.lineTo(sx + Math.cos(player.angle) * cell * 0.9, sy + Math.sin(player.angle) * cell * 0.9);
    g.stroke();
  }
}
