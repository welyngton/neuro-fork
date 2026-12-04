/**
 * @module app/viewport
 *
 * Responsividade. O jogo é desenhado em uma tela lógica de ALTURA FIXA (720)
 * e LARGURA VARIÁVEL, calculada pela proporção da janela:
 *
 *   - celular deitado 19,5:9  -> ~1560 x 720
 *   - notebook/TV 16:9        -> 1280 x 720
 *   - tablet 4:3              -> 1100 x 720 (limite mínimo; sobram faixas)
 *
 * O Phaser (Scale.FIT) estica essa tela lógica até caber na janela. Como as
 * cenas posicionam tudo a partir de `this.W` / `this.H`, elas se adaptam
 * sozinhas. Quando a proporção muda (girar o aparelho, redimensionar a
 * janela), ajustamos a largura lógica e reiniciamos as cenas ativas — o
 * estado vive em `GameState`, então nada se perde.
 *
 * Em retrato num celular estreito, o `index.html` mostra o aviso "gire o aparelho" (com
 * botão JOGAR ASSIM); telas quase quadradas, como a interna de um dobrável aberto, não recebem aviso.
 */
import type Phaser from 'phaser';
import { GAME_HEIGHT } from '../ui/theme';
import { MAX_WIDTH, MIN_WIDTH, logicalWidthFor } from './viewportMath';

export { MAX_WIDTH, MIN_WIDTH, logicalWidthFor };

/**
 * Tamanho real da área do jogo. Prefere o contêiner `#game` (já descontadas as áreas
 * seguras) e a janela visual: em dobráveis o `innerWidth` demora a refletir a dobra.
 */
function areaSize(): { w: number; h: number } {
  const box = document.getElementById('game');
  const vv = window.visualViewport;
  const w = box?.clientWidth || vv?.width || window.innerWidth;
  const h = box?.clientHeight || vv?.height || window.innerHeight;
  return { w, h };
}

/** Largura lógica ideal para a janela atual. */
export function logicalWidth(): number {
  const { w, h } = areaSize();
  return logicalWidthFor(w, h);
}

/**
 * Liga o ajuste automático da largura lógica ao tamanho da janela. Escuta tudo o que
 * muda quando o aparelho é girado ou DOBRADO/ABERTO (celulares dobráveis trocam de
 * tela e de proporção no meio do jogo): `resize`, `orientationchange`, `visualViewport`,
 * `screen.orientation` e um `ResizeObserver` no contêiner. Como alguns navegadores
 * informam o tamanho novo com atraso, confere de novo logo depois.
 */
export function watchViewport(game: Phaser.Game): void {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const apply = () => {
    const w = logicalWidth();
    game.scale.refresh();
    if (Math.abs(w - game.scale.gameSize.width) < 8) return;
    game.scale.setGameSize(w, GAME_HEIGHT);
    for (const scene of game.scene.getScenes(true)) scene.scene.restart(scene.sys.settings.data);
  };
  const schedule = () => {
    clearTimeout(timer);
    timer = setTimeout(() => {
      apply();
      timer = setTimeout(apply, 500); // 2ª conferência: o tamanho pode chegar atrasado
    }, 200);
  };
  window.addEventListener('resize', schedule);
  window.addEventListener('orientationchange', schedule);
  window.visualViewport?.addEventListener('resize', schedule);
  screen.orientation?.addEventListener?.('change', schedule);
  const box = document.getElementById('game');
  if (box && 'ResizeObserver' in window) new ResizeObserver(schedule).observe(box);
}
