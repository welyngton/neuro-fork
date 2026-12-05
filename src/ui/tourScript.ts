/**
 * @module ui/tourScript
 * Roteiro do tour guiado da missão-tutorial (sem Phaser, para poder ser testado).
 * O motor que executa o roteiro está em `ui/Tour.ts`.
 */
export type TourSceneKey = 'Design' | 'Train' | 'Simulation';

export type Step =
  | { scene: TourSceneKey; lesson: number }
  | { scene: TourSceneKey; coach: string; target: string; wait?: string; at?: 'bottom' }
  | { scene: TourSceneKey; event: string };

/**
 * Roteiro CURTO do Berçário: só a prática na interface (14 passos). Os conceitos
 * (exemplos, sensores, neurônio, ativação, camadas, treino, overfitting, deep
 * learning) são ensinados antes, em PRIMEIROS PASSOS (`scenes/TrailScene.ts`).
 */
export const TOUR: Step[] = [
  // DESIGN
  { scene: 'Design', coach: 'mission', target: 'board', at: 'bottom' },
  { scene: 'Design', coach: 'sensors', target: 'sensors' },
  { scene: 'Design', coach: 'toolNeuron', target: 'tool_neuron', wait: 'tool_neuron' },
  { scene: 'Design', coach: 'slots', target: 'slots', wait: 'neuron' },
  { scene: 'Design', coach: 'toolCable', target: 'tool_cable', wait: 'tool_cable' },
  { scene: 'Design', coach: 'toolEraser', target: 'tool_eraser' },
  { scene: 'Design', coach: 'wire', target: 'board', wait: 'valid', at: 'bottom' },
  { scene: 'Design', coach: 'energy', target: 'energy' },
  { scene: 'Design', coach: 'toTrain', target: 'next', wait: 'train' },
  // TREINO
  { scene: 'Train', coach: 'sliders', target: 'sliders' },
  { scene: 'Train', coach: 'train', target: 'train', wait: 'trained' },
  { scene: 'Train', coach: 'toSim', target: 'sim', wait: 'sim' },
  // SIMULAÇÃO
  { scene: 'Simulation', event: 'result' },
  { scene: 'Simulation', coach: 'stars', target: 'result' },
];
