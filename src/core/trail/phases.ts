/**
 * @module core/trail/phases
 *
 * TRILHA INICIANTE: 8 fases curtas, uma ideia por fase, que vêm ANTES das
 * missões do mapa. Cada fase tem 3 dicas em linguagem simples, um brinquedo
 * para mexer (`ui/trailToys.ts`), uma missão-relâmpago e um teste de uma
 * pergunta. Os textos estão em `services/i18n` com as chaves `trail.<n>.*`.
 *
 * O progresso fica nas dicas do save (`trail_<n>`), sem mudar o formato do arquivo.
 */

export type ToyId = 'examples' | 'sensors' | 'neuron' | 'activation' | 'team' | 'rate' | 'overfit' | 'deep';

export interface TrailPhase {
  /** 1..8 — também é o número nas chaves de tradução. */
  n: number;
  toy: ToyId;
  /** Índice (0..2) da alternativa certa do teste, na ordem de `trail.<n>.a1..a3`. */
  correct: number;
  /** Cor de destaque da fase (chave de `C`). */
  color: 'cyan' | 'yellow' | 'magenta' | 'green' | 'violet' | 'orange';
}

export const PHASES: TrailPhase[] = [
  { n: 1, toy: 'examples', correct: 1, color: 'cyan' },
  { n: 2, toy: 'sensors', correct: 0, color: 'yellow' },
  { n: 3, toy: 'neuron', correct: 2, color: 'violet' },
  { n: 4, toy: 'activation', correct: 1, color: 'magenta' },
  { n: 5, toy: 'team', correct: 0, color: 'green' },
  { n: 6, toy: 'rate', correct: 2, color: 'orange' },
  { n: 7, toy: 'overfit', correct: 1, color: 'yellow' },
  { n: 8, toy: 'deep', correct: 0, color: 'cyan' },
];

/** Chave da dica que marca a fase como concluída. */
export const phaseTip = (n: number) => `trail_${n}`;

/** Primeira fase ainda não concluída (a última, se todas estiverem prontas). */
export function firstOpenPhase(done: (n: number) => boolean): number {
  return PHASES.find((p) => !done(p.n))?.n ?? PHASES.length;
}

/** A fase `n` está liberada? A 1ª sempre; as outras depois de concluir a anterior. */
export function phaseUnlocked(n: number, done: (n: number) => boolean): boolean {
  return n <= 1 || done(n - 1);
}
