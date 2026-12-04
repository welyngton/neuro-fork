/** Matemática pura da responsividade (sem Phaser/DOM, para poder testar em Node). */
export const LOGICAL_HEIGHT = 720;
export const MIN_WIDTH = 1100;
export const MAX_WIDTH = 1600;

/** Largura lógica ideal para uma janela de `w` × `h` pixels CSS. */
export function logicalWidthFor(w: number, h: number): number {
  const width = Math.max(1, w);
  const height = Math.max(1, h);
  // Em retrato usamos a proporção "deitada": é como o jogo aparecerá ao girar.
  const aspect = width >= height ? width / height : height / width;
  return Math.round(Math.min(MAX_WIDTH, Math.max(MIN_WIDTH, LOGICAL_HEIGHT * aspect)));
}
