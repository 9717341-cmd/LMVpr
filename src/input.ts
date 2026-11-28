// InputHandler — стан клавіш і миші. Беремо e.code (фізична клавіша), а не e.key,
// тож W A S D працюють і в українській розкладці (там це Ц Ф І В).

import type { MoveIntent } from "./player.js";

export class InputHandler {
  private readonly down = new Set<string>();
  private readonly pressed: string[] = [];
  private mouseDX = 0;
  pointerLocked = false;

  constructor(target: HTMLElement) {
    window.addEventListener("keydown", (e) => {
      if (isTyping(e)) return;
      if (!this.down.has(e.code)) this.pressed.push(e.code);
      this.down.add(e.code);
      if (["ArrowUp", "ArrowDown", "ArrowLeft", "ArrowRight", "Space", "Tab"].includes(e.code)) e.preventDefault();
    });
    window.addEventListener("keyup", (e) => this.down.delete(e.code));
    window.addEventListener("blur", () => this.down.clear()); // не «залипати», коли вкладка втратила фокус

    target.addEventListener("click", () => {
      try { void target.requestPointerLock?.(); } catch { /* у деяких iframe заборонено */ }
    });
    document.addEventListener("pointerlockchange", () => {
      this.pointerLocked = document.pointerLockElement === target;
    });
    document.addEventListener("mousemove", (e) => {
      if (this.pointerLocked) this.mouseDX += e.movementX;
    });
  }

  isDown(code: string): boolean { return this.down.has(code); }

  /** Клавіші, натиснуті з минулого кадру (для одноразових дій: E, F, M…). */
  takePressed(): string[] {
    return this.pressed.splice(0, this.pressed.length);
  }

  takeMouseDX(): number {
    const d = this.mouseDX; this.mouseDX = 0; return d;
  }

  intent(classic: boolean): MoveIntent {
    const k = (c: string) => (this.down.has(c) ? 1 : 0);
    const forward = k("KeyW") + k("ArrowUp") - k("KeyS") - k("ArrowDown");
    let turn = k("ArrowRight") - k("ArrowLeft");
    let strafe: number;
    // Класика (Basic): A/D повертають, Q/E — стрейф. Сучасно: A/D — стрейф, поворот мишею/стрілками, E — «дія».
    if (classic) { turn += k("KeyD") - k("KeyA"); strafe = k("KeyE") - k("KeyQ"); }
    else strafe = k("KeyD") - k("KeyA");
    return { forward, strafe, turn, run: this.down.has("ShiftLeft") || this.down.has("ShiftRight") };
  }
}

function isTyping(e: KeyboardEvent): boolean {
  const t = e.target as HTMLElement | null;
  return !!t && (t.tagName === "TEXTAREA" || (t.tagName === "INPUT" && (t as HTMLInputElement).type === "text"));
}
