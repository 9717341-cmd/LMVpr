// Налаштування, які можна міняти «на льоту» з панелі або гарячими клавішами.

export interface Settings {
  /** Внутрішня роздільність рендера. Кількість променів = ширина (один промінь на колонку). */
  width: number;
  height: number;
  fovDeg: number;
  fishEyeCorrection: boolean;
  shading: boolean;
  textures: boolean;
  floorCasting: boolean;
  sprites: boolean;
  headBob: boolean;
  minimapRays: boolean;
  /** true: A/D повертають (як у Basic-рівні), Q/E — стрейф. false: A/D — стрейф. */
  classicControls: boolean;
  sound: boolean;
  moveSpeed: number;
  mouseSensitivity: number;
}

export const RESOLUTIONS: ReadonlyArray<[number, number]> = [
  [320, 200], [480, 300], [640, 400], [800, 500],
];

export function defaultSettings(): Settings {
  return {
    width: 480, height: 300,
    fovDeg: 66,
    fishEyeCorrection: true,
    shading: true,
    textures: true,
    floorCasting: true,
    sprites: true,
    headBob: true,
    minimapRays: true,
    classicControls: false,
    sound: true,
    moveSpeed: 2.6,
    mouseSensitivity: 0.0025,
  };
}

/** FOV обмежуємо: на 180° tan(FOV/2) → ∞ і проєкція ламається; на дуже малих — «підзорна труба». */
export const FOV_MIN = 30;
export const FOV_MAX = 120;
