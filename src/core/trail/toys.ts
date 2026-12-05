/**
 * @module core/trail/toys
 *
 * Lógica pura (sem Phaser) dos brinquedos da TRILHA INICIANTE: pequenas
 * experiências, uma por conceito, que usam a MESMA rede neural do jogo
 * (`core/nn`). Assim o que o iniciante vê — a perda caindo, o erro pulando, o
 * overfitting — é treino de verdade, não animação de mentirinha. Tudo é
 * determinístico (sementes fixas), o que permite conferir nos testes que cada
 * brinquedo mostra mesmo o que a lição promete.
 */
import {
  Activation,
  Hyper,
  Params,
  Sample,
  Topology,
  activate,
  createRng,
  datasetAccuracy,
  decide,
  forward,
  initParams,
  toInputMap,
} from '../nn/network';
import { Trainer } from '../nn/Trainer';

/* ------------------------------------------------------------------ peças e sensores (fases 2 e 3) */

export type TrailShape = 'circle' | 'triangle' | 'square';

export interface Piece {
  shape: TrailShape;
  big: 0 | 1;
  alt: 0 | 1;
}

/** Peças que o iniciante vê ao trocar: tamanho e cor variam dentro de redondas E de pontudas. */
export const PIECES: Piece[] = [
  { shape: 'circle', big: 0, alt: 0 },
  { shape: 'square', big: 1, alt: 0 },
  { shape: 'triangle', big: 0, alt: 1 },
  { shape: 'circle', big: 1, alt: 1 },
  { shape: 'square', big: 0, alt: 1 },
  { shape: 'triangle', big: 1, alt: 0 },
];

const SIDES: Record<TrailShape, number> = { circle: 0, triangle: 3, square: 4 };

/** Leituras dos três sensores da peça (as mesmas do Berçário: cantos = lados ÷ 3). */
export function sensorReadings(p: Piece): { cantos: number; grande: number; cor: number } {
  return { cantos: SIDES[p.shape] / 3, grande: p.big, cor: p.alt };
}

/* ------------------------------------------------------------------ neurônio (fase 3) */

/** Opções dos controles de peso e viés. */
export const WEIGHT_VALUES = [-2, -1, 0, 1, 2];
export const BIAS_VALUES = [-2, -1, 0, 1, 2];

/** Cantos da peça redonda e da pontuda usadas na fase do neurônio. */
export const ROUND_CANTOS = 0;
export const POINTY_CANTOS = 4 / 3;

/** A conta do neurônio: `soma = cantos × peso + viés`, depois a ativação sigmoide. */
export function neuronSum(cantos: number, weight: number, bias: number): number {
  return cantos * weight + bias;
}

/** O neurônio manda a peça para o buraco B? (saída ≥ 0,5) */
export function neuronSaysB(cantos: number, weight: number, bias: number): boolean {
  return activate(neuronSum(cantos, weight, bias), 'sigmoid') >= 0.5;
}

/** Redonda → A e pontuda → B? */
export function neuronSolved(weight: number, bias: number): boolean {
  return !neuronSaysB(ROUND_CANTOS, weight, bias) && neuronSaysB(POINTY_CANTOS, weight, bias);
}

/* ------------------------------------------------------------------ ativação (fase 4) */

export const TRAIL_ACTS: Activation[] = ['tanh', 'sigmoid', 'relu'];
export const SUM_VALUES = [-4, -3, -2, -1, 0, 1, 2, 3, 4];

/* ------------------------------------------------------------------ redes pequenas */

/** Rede "x, y → n neurônios ocultos → 1 saída", totalmente conectada. */
export function smallNet(inputs: string[], hidden: number, output = 'sinal'): Topology {
  const h = Array.from({ length: hidden }, (_, i) => `h0_${i}`);
  const links: [string, string][] = [];
  for (const a of inputs) for (const b of h) links.push([a, b]);
  for (const a of h) links.push([a, output]);
  return { inputs, hidden: [h], outputs: [output], links };
}

const toSamples = (pts: [number, number, number][]): Sample[] => pts.map(([x, y, c]) => ({ inputs: [x, y], targets: [c] }));

/* ------------------------------------------------------------------ equipe de neurônios (fase 5) */

/** "Iguais × diferentes": os 4 cantos do quadrado (o problema que uma reta só não separa). */
export const TEAM_POINTS: [number, number, number][] = [
  [-0.7, -0.7, 0],
  [0.7, 0.7, 0],
  [-0.7, 0.7, 1],
  [0.7, -0.7, 1],
];
export const TEAM_SIZES = [1, 2, 3];
export const TEAM_EPOCHS = 600;
/** Semente de cada tamanho de equipe (fixa, para o resultado ser sempre o mesmo). */
const TEAM_SEED: Record<number, number> = { 1: 1, 2: 1, 3: 1 };

export function teamTrainer(neurons: number): Trainer {
  const topo = smallNet(['x', 'y'], neurons);
  const hyper: Hyper = { learningRate: 0.1, epochs: TEAM_EPOCHS, activation: 'tanh' };
  return new Trainer(topo, initParams(topo, TEAM_SEED[neurons] ?? 1), toSamples(TEAM_POINTS), hyper);
}

/** Quantos dos 4 pontos a rede acerta. */
export function teamCorrect(tr: Trainer): number {
  return Math.round(datasetAccuracy(tr.topology, tr.params, tr.dataset, tr.hyper.activation) * tr.dataset.length);
}

/** Classe prevista (0/1) da rede em (x, y). */
export function predictAt(tr: Trainer, x: number, y: number): number {
  const r = forward(tr.topology, tr.params, toInputMap(tr.topology, [x, y]), tr.hyper.activation);
  return decide(tr.topology, r.outputs);
}

/** Saída bruta (0..1) em (x, y), para o mapa de cores. */
export function signalAt(tr: Trainer, x: number, y: number): number {
  return forward(tr.topology, tr.params, toInputMap(tr.topology, [x, y]), tr.hyper.activation).outputs[tr.topology.outputs[0]];
}

/* ------------------------------------------------------------------ treino e taxa de aprendizado (fase 6) */

export const RATE_VALUES = [0.003, 0.03, 0.1, 0.5, 2];
export const RATE_EPOCHS = 300;

/** 40 pontos de um campo com fronteira reta (aliados × invasores), sem ruído. */
export function fieldPoints(): [number, number, number][] {
  const rng = createRng(21);
  const pts: [number, number, number][] = [];
  while (pts.length < 40) {
    const x = rng() * 2 - 1;
    const y = rng() * 2 - 1;
    const m = y - (0.6 * x + 0.1);
    if (Math.abs(m) < 0.15) continue; // sem pontos colados na fronteira
    pts.push([x, y, m > 0 ? 1 : 0]);
  }
  return pts;
}

export function rateTrainer(rate: number): Trainer {
  // Semente 7: com o passo curtíssimo a rede mal sai do lugar; com o largo o erro pula.
  const topo = smallNet(['x', 'y'], 1);
  const hyper: Hyper = { learningRate: rate, epochs: RATE_EPOCHS, activation: 'tanh' };
  return new Trainer(topo, initParams(topo, 7), toSamples(fieldPoints()), hyper);
}

export type RateVerdict = 'lento' | 'bom' | 'pula';

/** Classifica o treino pela curva de perda: passo curto, certo ou largo demais. */
export function rateVerdict(history: number[], accuracy: number): RateVerdict {
  if (history.length < 20) return 'bom';
  let flips = 0;
  for (let i = 2; i < history.length; i++) if ((history[i] - history[i - 1]) * (history[i - 1] - history[i - 2]) < 0) flips++;
  if (flips / history.length > 0.2) return 'pula';
  if (accuracy < 0.95) return 'lento';
  return 'bom';
}

/* ------------------------------------------------------------------ decorar × entender (fase 7) */

export const OVERFIT_EPOCHS = 400;

export interface OverfitRun {
  train: number[];
  val: number[];
  /** Época com a menor perda de validação (a hora certa de parar). */
  best: number;
}

/**
 * Treina uma rede grande demais em poucos exemplos COM rótulos trocados. A perda
 * de treino só cai (ela decora até os erros) e a de validação desce e depois sobe.
 */
export function overfitRun(): OverfitRun {
  const rng = createRng(33);
  const label = (x: number, y: number) => (y > 0.6 * x + 0.1 ? 1 : 0);
  const train: [number, number, number][] = [];
  for (let i = 0; i < 24; i++) {
    const x = rng() * 2 - 1;
    const y = rng() * 2 - 1;
    train.push([x, y, label(x, y)]);
  }
  // Rótulos trocados: o "ruído" que a rede vai decorar.
  for (const i of [2, 7, 11, 15, 19]) train[i][2] = 1 - train[i][2];
  const val: [number, number, number][] = [];
  for (let i = 0; i < 60; i++) {
    const x = rng() * 2 - 1;
    const y = rng() * 2 - 1;
    val.push([x, y, label(x, y)]);
  }
  const topo = smallNet(['x', 'y'], 8);
  const hyper: Hyper = { learningRate: 0.02, epochs: OVERFIT_EPOCHS, activation: 'tanh' };
  const tr = new Trainer(topo, initParams(topo, 9), toSamples(train), hyper, toSamples(val));
  tr.runAll();
  let best = 0;
  tr.valHistory.forEach((v, i) => {
    if (v < tr.valHistory[best]) best = i;
  });
  return { train: tr.history.slice(), val: tr.valHistory.slice(), best };
}

/** Parou perto da melhor hora? (perda de validação até 15% acima do mínimo, e não no começo) */
export function stoppedWell(run: OverfitRun, epoch: number): boolean {
  const i = Math.min(run.val.length - 1, Math.max(0, epoch - 1));
  return epoch >= 10 && run.val[i] <= run.val[run.best] * 1.15 + 0.003;
}

/* ------------------------------------------------------------------ deep learning (fase 8) */

export const DEEP_MAX_LAYERS = 3;

/** Reexporta o tipo para as cenas. */
export type { Params };
