import { describe, expect, it } from 'vitest';
import {
  PIECES,
  RATE_VALUES,
  BIAS_VALUES,
  WEIGHT_VALUES,
  TEAM_SIZES,
  neuronSolved,
  overfitRun,
  rateTrainer,
  rateVerdict,
  sensorReadings,
  stoppedWell,
  teamCorrect,
  teamTrainer,
} from './toys';

describe('trilha iniciante · brinquedos', () => {
  it('fase 2: só "cantos" separa redondas de pontudas; tamanho e cor variam nas duas classes', () => {
    const round = PIECES.filter((p) => p.shape === 'circle').map(sensorReadings);
    const pointy = PIECES.filter((p) => p.shape !== 'circle').map(sensorReadings);
    expect(Math.max(...round.map((r) => r.cantos))).toBeLessThan(Math.min(...pointy.map((r) => r.cantos)));
    for (const group of [round, pointy]) {
      expect(new Set(group.map((r) => r.grande)).size).toBe(2);
      expect(new Set(group.map((r) => r.cor)).size).toBe(2);
    }
  });

  it('fase 3: existe peso e viés que resolvem, e o estado inicial (0, 0) não resolve', () => {
    const solutions = WEIGHT_VALUES.flatMap((w) => BIAS_VALUES.filter((b) => neuronSolved(w, b)).map((b) => [w, b]));
    expect(solutions.length).toBeGreaterThan(0);
    expect(neuronSolved(0, 0)).toBe(false);
    expect(neuronSolved(1, -1)).toBe(true);
  });

  it('fase 5: um neurônio erra, dois ou três acertam os 4 pontos "iguais × diferentes"', () => {
    const acertos = TEAM_SIZES.map((n) => teamCorrect(teamTrainer(n).runAll()));
    expect(acertos[0]).toBeLessThan(4);
    expect(acertos[1]).toBe(4);
    expect(acertos[2]).toBe(4);
  });

  it('fase 6: passo curto demais é lento, o do meio acerta, o largo demais faz o erro pular', () => {
    const run = (r: number) => {
      const t = rateTrainer(r).runAll();
      return { acc: t.trainAccuracy, v: rateVerdict(t.history, t.trainAccuracy) };
    };
    expect(run(RATE_VALUES[0])).toMatchObject({ v: 'lento' });
    expect(run(RATE_VALUES[0]).acc).toBeLessThan(0.95);
    for (const r of [RATE_VALUES[1], RATE_VALUES[2], RATE_VALUES[3]]) expect(run(r)).toMatchObject({ v: 'bom' });
    expect(run(RATE_VALUES[4]).v).toBe('pula');
  });

  it('fase 7: o treino decora (perda de treino cai) e a validação sobe depois do mínimo', () => {
    const o = overfitRun();
    expect(o.best).toBeGreaterThan(20);
    expect(o.best).toBeLessThan(150);
    expect(o.val[o.val.length - 1]).toBeGreaterThan(o.val[o.best] * 1.5);
    expect(o.train[o.train.length - 1]).toBeLessThan(o.train[o.best]);
    expect(stoppedWell(o, o.best + 1)).toBe(true);
    expect(stoppedWell(o, 5)).toBe(false);
    expect(stoppedWell(o, o.val.length)).toBe(false);
  });

  it('é determinístico', () => {
    expect(overfitRun()).toEqual(overfitRun());
  });
});
