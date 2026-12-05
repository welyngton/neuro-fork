import { describe, expect, it } from 'vitest';
import { MISSIONS } from '../core/missions/catalog';
import { PHASES } from '../core/trail/phases';
import { EN } from './en';
import { PT } from './pt-BR';

describe('textos', () => {
  it('toda fase da trilha iniciante tem os textos nos dois idiomas', () => {
    const keys = ['title', 'word', 'meaning', 'c1.t', 'c1.d', 'c2.t', 'c2.d', 'c3.t', 'c3.d', 'goal', 'q', 'ok'];
    for (const dict of [PT, EN]) {
      for (const p of PHASES) {
        for (const k of keys) expect(dict[`trail.${p.n}.${k}`], `trail.${p.n}.${k}`).toBeTruthy();
        // Testes de múltipla escolha têm 3 alternativas; os de verdade ou mentira usam textos comuns.
        if (p.kind === 'choice') for (const k of ['a1', 'a2', 'a3']) expect(dict[`trail.${p.n}.${k}`], `trail.${p.n}.${k}`).toBeTruthy();
      }
    }
  });
  it('o formato do teste se alterna entre as fases e há UMA pergunta por fase', () => {
    expect(PHASES.map((p) => p.kind)).toEqual(['choice', 'tf', 'choice', 'tf', 'choice', 'tf', 'choice', 'tf']);
    for (const p of PHASES) expect(p.correct).toBeLessThan(p.kind === 'tf' ? 2 : 3);
  });
  it('todo texto do português tem tradução em inglês', () => {
    expect(Object.keys(PT).filter((k) => !(k in EN))).toEqual([]);
  });

  it('toda missão tem título, briefing, conceito, recapitulação e nomes de sensores/ações nos dois idiomas', () => {
    for (const dict of [PT, EN]) {
      for (const m of MISSIONS) {
        for (const k of ['title', 'brief', 'concept', 'recap']) expect(dict[`mission.${m.id}.${k}`], `mission.${m.id}.${k}`).toBeTruthy();
        if (['sorter'].includes(m.skin) && m.outputs.length === 1) {
          expect(dict[`mission.${m.id}.binA`], `${m.id}.binA`).toBeTruthy();
          expect(dict[`mission.${m.id}.binB`], `${m.id}.binB`).toBeTruthy();
        }
        for (const id of [...m.inputs, ...(m.extraInputs ?? []), ...m.outputs]) {
          expect(dict[`io.${id}`], `io.${id}`).toBeTruthy();
          expect(dict[`io.${id}.d`], `io.${id}.d`).toBeTruthy();
        }
      }
    }
  });

  it('o tour guiado tem todos os textos', async () => {
    const { TOUR } = await import('../ui/tourScript');
    for (const s of TOUR) if ('coach' in s) for (const dict of [PT, EN]) expect(dict[`tour.${s.coach}.d`], s.coach).toBeTruthy();
  });
});
