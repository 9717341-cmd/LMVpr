// main — склеює модулі: ігровий цикл, стан рівня, HUD і панель налаштувань.

import { GameMap, MapError, CELL_DOOR, CELL_EXIT, CELL_EMPTY } from "./map.js";
import { Player, type Blocker } from "./player.js";
import { Renderer } from "./renderer.js";
import { Minimap } from "./minimap.js";
import { InputHandler } from "./input.js";
import { SoundFX } from "./audio.js";
import { buildTextures } from "./textures.js";
import { spawnSprites, SPRITE_DEFS, type Sprite } from "./sprites.js";
import { defaultSettings, RESOLUTIONS, FOV_MIN, FOV_MAX, type Settings } from "./settings.js";
import { BUILTIN_LEVELS } from "./levels.generated.js";

const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;

interface LevelState {
  index: number;          // -1 — власна мапа
  source: string;
  map: GameMap;
  player: Player;
  sprites: Sprite[];
  blockers: Blocker[];
  keys: number;
  time: number;
}

class Game {
  readonly settings: Settings = defaultSettings();
  private readonly renderer: Renderer;
  private readonly minimap: Minimap;
  private readonly input: InputHandler;
  private readonly sound = new SoundFX();
  private level!: LevelState;
  private totalTime = 0;
  private running = false;
  private won = false;
  private last = 0;
  private bobPhase = 0;
  private fps = 60;
  private hudTimer = 0;
  private toastTimer = 0;

  constructor() {
    const screen = $<HTMLCanvasElement>("screen");
    this.renderer = new Renderer(screen, buildTextures());
    this.minimap = new Minimap($<HTMLCanvasElement>("minimap"));
    this.input = new InputHandler(screen);
    this.loadLevel(0);
    this.bindUI();
    this.renderer.resize(this.settings.width, this.settings.height);
    requestAnimationFrame((t) => this.frame(t));
  }

  // ---------- рівні ----------

  loadLevel(index: number, customText?: string): void {
    const source = customText ?? BUILTIN_LEVELS[index].text;
    const map = GameMap.parse(source, customText ? "Власна мапа" : `Рівень ${index + 1}`);
    const sprites = spawnSprites(map.sprites);
    const blockers: Blocker[] = sprites
      .filter((s) => SPRITE_DEFS[s.kind].blockRadius > 0)
      .map((s) => ({ x: s.x, y: s.y, r: SPRITE_DEFS[s.kind].blockRadius, active: true }));
    this.level = {
      index: customText ? -1 : index, source, map, sprites, blockers,
      player: new Player(map.startX, map.startY, map.startAngle), keys: 0, time: 0,
    };
    this.won = false;
    $("win").hidden = true;
    $<HTMLTextAreaElement>("mapText").value = source;
    $<HTMLSelectElement>("levelSelect").value = String(this.level.index);
    this.toast(map.name + (map.keyCount ? ` — знайди ключі (${map.keyCount}) і доїдь ліфтом` : ""));
  }

  private nextLevel(): void {
    const i = this.level.index;
    if (i >= 0 && i + 1 < BUILTIN_LEVELS.length) {
      this.loadLevel(i + 1);
    } else {
      this.won = true;
      $("winTime").textContent = fmtTime(i >= 0 ? this.totalTime : this.level.time);
      $("win").hidden = false;
      if (document.pointerLockElement) document.exitPointerLock();
    }
  }

  get exitUnlocked(): boolean {
    return this.level.keys >= this.level.map.keyCount;
  }

  // ---------- дія «E»: двері та ліфт ----------

  private use(): void {
    const { map, player } = this.level;
    const cos = Math.cos(player.angle), sin = Math.sin(player.angle);
    for (let d = 0.2; d <= 1.6; d += 0.05) {
      const cx = Math.floor(player.x + cos * d), cy = Math.floor(player.y + sin * d);
      const cell = map.get(cx, cy);
      if (cell === CELL_EMPTY) continue;
      if (cell === CELL_DOOR) {
        const i = cy * map.width + cx;
        const opening = map.doorTarget[i] < 0.5;
        if (!opening && player.overlapsCell(cx, cy)) { this.toast("Відійди з порога, щоб зачинити двері"); return; }
        map.doorTarget[i] = opening ? 1 : 0;
        this.sound.door();
        return;
      }
      if (cell === CELL_EXIT) {
        if (this.exitUnlocked) { this.sound.elevator(); this.nextLevel(); }
        else {
          this.sound.denied();
          this.toast(`Ліфт не їде без ключів: ${this.level.keys} з ${map.keyCount}`);
        }
        return;
      }
      return; // звичайна стіна
    }
  }

  // ---------- кадр ----------

  private frame(t: number): void {
    // Delta time: рух залежить від реального часу, а не від кількості кадрів.
    const dt = Math.min(0.05, (t - this.last) / 1000 || 0);
    this.last = t;
    if (dt > 0) this.fps += (1 / dt - this.fps) * 0.05;

    const s = this.settings;
    const L = this.level;
    for (const code of this.input.takePressed()) this.hotkey(code);

    if (this.running && !this.won) {
      L.player.moveSpeed = s.moveSpeed;
      L.player.rotate(this.input.takeMouseDX() * s.mouseSensitivity);
      L.player.update(dt, this.input.intent(s.classicControls), L.map, L.blockers);
      L.map.updateDoors(dt);
      L.time += dt; this.totalTime += dt;
      this.pickups();
      this.sound.footsteps(L.player.lastMoved);
      this.bobPhase += L.player.lastMoved * 9;
    } else this.input.takeMouseDX();

    const eyeZ = 0.5 + (s.headBob ? Math.sin(this.bobPhase) * 0.012 : 0);
    this.renderer.resize(s.width, s.height);
    this.renderer.render({
      map: L.map, player: L.player, sprites: L.sprites, settings: s, eyeZ,
      exitUnlocked: this.exitUnlocked, time: t / 1000,
    });
    this.minimap.draw(L.map, L.player, L.sprites, this.renderer.hitX, this.renderer.hitY,
      s.minimapRays, this.exitUnlocked);

    this.hudTimer -= dt;
    if (this.hudTimer <= 0) { this.updateHUD(); this.hudTimer = 0.1; }
    if (this.toastTimer > 0) { this.toastTimer -= dt; if (this.toastTimer <= 0) $("toast").classList.remove("show"); }

    requestAnimationFrame((tt) => this.frame(tt));
  }

  private pickups(): void {
    const L = this.level;
    for (const sp of L.sprites) {
      if (sp.kind !== "key" || !sp.alive) continue;
      if ((sp.x - L.player.x) ** 2 + (sp.y - L.player.y) ** 2 < 0.45 * 0.45) {
        sp.alive = false; L.keys++;
        this.sound.key();
        this.toast(this.exitUnlocked ? "Усі ключі є — до ліфта!" : `Ключ ${L.keys} з ${L.map.keyCount}`);
      }
    }
  }

  private hotkey(code: string): void {
    const s = this.settings;
    switch (code) {
      case "KeyE": if (!s.classicControls) this.use(); break;
      case "Space": case "Enter": this.use(); break;
      case "KeyF": s.fishEyeCorrection = !s.fishEyeCorrection;
        this.toast(s.fishEyeCorrection ? "Корекцію риб'ячого ока увімкнено" : "Риб'яче око: корекцію вимкнено"); break;
      case "KeyT": s.textures = !s.textures; break;
      case "KeyG": s.floorCasting = !s.floorCasting; break;
      case "KeyH": s.shading = !s.shading; break;
      case "KeyM": s.minimapRays = !s.minimapRays; break;
      case "KeyR": this.loadLevel(Math.max(0, this.level.index), this.level.index < 0 ? this.level.source : undefined); break;
      default: return;
    }
    this.syncControls();
  }

  // ---------- HUD і панель ----------

  private toast(msg: string): void {
    const el = $("toast");
    el.textContent = msg; el.classList.add("show");
    this.toastTimer = 3;
  }

  private updateHUD(): void {
    const L = this.level;
    $("hudLevel").textContent = L.map.name;
    $("hudKeys").textContent = `🔑 ${L.keys}/${L.map.keyCount}`;
    $("hudTime").textContent = fmtTime(L.time);
    $("hudFps").textContent = `${Math.round(this.fps)} FPS · ${this.settings.width} променів`;
  }

  private syncControls(): void {
    const s = this.settings;
    for (const id of ["fishEyeCorrection", "shading", "textures", "floorCasting", "sprites", "headBob",
      "minimapRays", "classicControls", "sound"] as const) {
      $<HTMLInputElement>(id).checked = s[id];
    }
    $<HTMLInputElement>("fov").value = String(s.fovDeg);
    $("fovVal").textContent = `${s.fovDeg}°`;
    $<HTMLInputElement>("speed").value = String(s.moveSpeed);
    $("speedVal").textContent = s.moveSpeed.toFixed(1);
    $<HTMLSelectElement>("resolution").value = `${s.width}x${s.height}`;
    $("controlsHint").innerHTML = s.classicControls
      ? "<b>W/S</b> вперед/назад · <b>A/D</b> поворот · <b>Q/E</b> стрейф · <b>Пробіл</b> двері/ліфт"
      : "<b>W/S</b> вперед/назад · <b>A/D</b> стрейф · <b>миша/←→</b> поворот · <b>E</b> двері/ліфт";
    this.sound.setEnabled(s.sound);
  }

  private bindUI(): void {
    const s = this.settings;
    const res = $<HTMLSelectElement>("resolution");
    for (const [w, h] of RESOLUTIONS) res.add(new Option(`${w}×${h}`, `${w}x${h}`));
    res.onchange = () => { const [w, h] = res.value.split("x").map(Number); s.width = w; s.height = h; res.blur(); };

    const fov = $<HTMLInputElement>("fov");
    fov.min = String(FOV_MIN); fov.max = String(FOV_MAX);
    fov.oninput = () => { s.fovDeg = Number(fov.value); this.syncControls(); };
    const speed = $<HTMLInputElement>("speed");
    speed.oninput = () => { s.moveSpeed = Number(speed.value); this.syncControls(); };

    for (const id of ["fishEyeCorrection", "shading", "textures", "floorCasting", "sprites", "headBob",
      "minimapRays", "classicControls", "sound"] as const) {
      const el = $<HTMLInputElement>(id);
      el.onchange = () => { s[id] = el.checked; this.syncControls(); el.blur(); };
    }

    const sel = $<HTMLSelectElement>("levelSelect");
    BUILTIN_LEVELS.forEach((lv, i) => sel.add(new Option(GameMap.parse(lv.text).name, String(i))));
    sel.add(new Option("Власна мапа", "-1"));
    sel.onchange = () => {
      const i = Number(sel.value);
      if (i >= 0) { this.totalTime = 0; this.loadLevel(i); }
      sel.blur();
    };

    const err = $("mapError");
    const runCustom = (text: string) => {
      try { this.loadLevel(-1, text); err.textContent = ""; this.start(); }
      catch (e) { err.textContent = e instanceof MapError ? e.message : String(e); }
    };
    $("runMap").onclick = () => runCustom($<HTMLTextAreaElement>("mapText").value);
    $<HTMLInputElement>("mapFile").onchange = async (e) => {
      const f = (e.target as HTMLInputElement).files?.[0];
      if (f) runCustom(await f.text());
    };
    $("downloadMap").onclick = () => {
      const a = document.createElement("a");
      a.href = URL.createObjectURL(new Blob([$<HTMLTextAreaElement>("mapText").value], { type: "text/plain" }));
      a.download = "map.txt"; a.click();
      setTimeout(() => URL.revokeObjectURL(a.href), 1000);
    };

    $("startBtn").onclick = () => this.start();
    $("screen").addEventListener("click", () => this.start());
    $("againBtn").onclick = () => { this.totalTime = 0; this.loadLevel(0); this.start(); };
    this.syncControls();
  }

  private start(): void {
    this.running = true;
    $("start").hidden = true;
    this.sound.unlock();
  }
}

function fmtTime(sec: number): string {
  const m = Math.floor(sec / 60), ss = Math.floor(sec % 60);
  return `${m}:${String(ss).padStart(2, "0")}`;
}

// Відкрито для автотестів і дебагу з консолі: window.game.
(window as unknown as { game: Game }).game = new Game();
