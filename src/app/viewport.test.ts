import { describe, expect, it } from 'vitest';
import { MAX_WIDTH, MIN_WIDTH, logicalWidthFor } from './viewportMath';

describe('largura lógica', () => {
  it('cobre as proporções do celular dobrável (382–951 × 368–902 px)', () => {
    for (const [w, h] of [[382, 580], [594, 368], [669, 867], [951, 585], [385, 868], [951, 620], [382, 618]]) {
      const lw = logicalWidthFor(w, h);
      expect(lw).toBeGreaterThanOrEqual(MIN_WIDTH);
      expect(lw).toBeLessThanOrEqual(MAX_WIDTH);
    }
  });
  it('não quebra com tamanho zero (dobra em andamento)', () => {
    expect(logicalWidthFor(0, 0)).toBe(MIN_WIDTH);
    expect(Number.isFinite(logicalWidthFor(0, 500))).toBe(true);
  });
  it('mantém 16:9 e 19,5:9', () => {
    expect(logicalWidthFor(1280, 720)).toBe(1280);
    expect(logicalWidthFor(844, 390)).toBe(Math.round((720 * 844) / 390));
  });
});
