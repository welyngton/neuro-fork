/**
 * @module ui/Tour
 *
 * TOUR GUIADO da missão-tutorial (Berçário). Aparece no primeiro acesso, depois de
 * PRIMEIROS PASSOS (com botão para pular), e dá para refazer pela Academia.
 *
 * O roteiro {@link TOUR} tem só passos PRÁTICOS na interface (os conceitos ficam em
 * PRIMEIROS PASSOS). Uma moldura pulsante e uma seta apontam o elemento da vez e um
 * balão (arrastável) explica o que fazer. A tela NUNCA fica travada: se o jogador
 * toca em outro lugar, o balão corrige e explica o que aquele item faz. Tipos de passo:
 *  - `coach` sem `wait`: aponta um elemento e espera o OK;
 *  - `coach` com `wait`: espera o jogador FAZER a ação — a cena avisa emitindo
 *    `tour:<wait>` (ex.: `tour:neuron` ao pôr um neurônio). Sempre há PULAR PASSO;
 *  - `event`: espera em silêncio um `tour:<event>` (ex.: o fim da simulação);
 *  - `lesson`: abre a lição n em tela cheia (não usado no roteiro atual).
 *
 * Recados do balão (ver `coach`): `tour:fix` (erro ou explicação do item tocado),
 * `tour:nocoins` (acabaram as moedas: aponta a borracha), textos `tour.<passo>.miss`
 * (tocou fora do alvo) e `tour.<passo>.idle` (ficou parado).
 *
 * O passo atual fica salvo (`GameState.tourStep`), então o tour sobrevive a
 * girar a tela, trocar de fase ou sair para o mapa: cada cena chama
 * {@link runTour} ao montar e retoma do ponto em que parou.
 *
 * Para mudar o roteiro, edite {@link TOUR} e os textos `tour.<id>.t/.d`; a cena
 * precisa expor o retângulo de cada `target` usado.
 */
import Phaser from 'phaser';
import { audio, state } from '../app/services';
import { t } from '../services/i18n';
import { NeonButton } from './NeonButton';
import { NetworkView } from './NetworkView';
import { showToast } from './Toast';
import { LessonHost, animateLessonViews, buildLesson } from './lessons';
import { C, Rect, body, css, title } from './theme';
import { addPanel } from './widgets';

import { TOUR, TourSceneKey } from './tourScript';

export { TOUR };
export type { TourSceneKey };

/** Passos que contam no "n de N" mostrado ao jogador (os eventos silenciosos não). */
const VISIBLE = TOUR.filter((s) => !('event' in s)).length;

export interface TourOptions {
  /** Retângulo (em coordenadas da tela) de cada alvo que a cena oferece. */
  targets: Record<string, () => Rect>;
  /** Condições já cumpridas ao retomar (ex.: a rede já está válida) — pulam a espera. */
  already?: Record<string, () => boolean>;
}

const DEPTH = 3000;
const PAD = 8;

/** Chave em `scene.data` com o "buraco" aceso do véu (cliques fora dele são ignorados). */
export const TOUR_HOLE = 'tourHole';

/** Chave em `scene.data` com o retângulo atual do balão (toques nele não chegam ao tabuleiro). */
const TOUR_BALLOON = 'tourBalloon';

/**
 * O toque em (x, y) deve ser ignorado pela cena? Só nas LIÇÕES em tela cheia (modal) e em cima
 * do próprio balão (para o botão ENTENDI não criar um neurônio no tabuleiro por baixo). Fora disso
 * a tela NÃO trava: o jogador mexe onde quiser e o balão corrige e explica (ver `coach`).
 */
export function tourBlocks(scene: Phaser.Scene, x: number, y: number): boolean {
  if (scene.data.get('tourModal')) return true;
  const b = scene.data.get(TOUR_BALLOON) as Rect | null | undefined;
  return !!b && x >= b.x && x <= b.x + b.w && y >= b.y && y <= b.y + b.h;
}

/** O tour está em andamento NESTA missão? (as cenas desligam cartas e dicas soltas durante ele) */
export function touring(missionId: string): boolean {
  return missionId === 'bercario' && state.tourActive;
}

/** Retoma o tour na cena `key`, se o passo atual pertence a ela. */
export function runTour(scene: Phaser.Scene & { go(key: string, data?: object): void }, key: TourSceneKey, opts: TourOptions): void {
  if (!state.tourActive) return;
  new TourRunner(scene, key, opts).start();
}

/** Encerra o tour pelo botão PULAR. */
function skipTour(scene: Phaser.Scene): void {
  state.endTour();
  audio.sfx('whoosh');
  showToast(scene, { title: t('tour.skipped.t'), text: t('tour.skipped.d'), color: C.orange, life: 6000 });
}

class TourRunner {
  private layer: Phaser.GameObjects.Container | null = null;
  private offs: (() => void)[] = [];
  private host: LessonHost;

  constructor(
    private scene: Phaser.Scene & { go(key: string, data?: object): void },
    private key: TourSceneKey,
    private opts: TourOptions,
  ) {
    this.host = scene as unknown as LessonHost;
  }

  start(): void {
    this.scene.events.once(Phaser.Scenes.Events.SHUTDOWN, () => this.clear());
    // Deixa a cena terminar de montar (botões, rede) antes de medir os alvos.
    this.scene.time.delayedCall(250, () => this.step());
  }

  private clear(): void {
    this.offs.forEach((f) => f());
    this.offs = [];
    this.layer?.destroy();
    this.layer = null;
    this.scene.data?.set(TOUR_HOLE, undefined);
    this.scene.data?.set(TOUR_BALLOON, null);
    this.scene.data?.set('tourModal', false);
    this.scene.data?.set('tourOk', null);
  }

  private step(): void {
    this.clear();
    if (!state.tourActive) return;
    const i = state.tourStep;
    if (i >= TOUR.length) return this.finish();
    const s = TOUR[i];
    if (s.scene !== this.key) return;
    if ('lesson' in s) this.lesson(s.lesson);
    else if ('event' in s) this.waitFor(s.event);
    else this.coach(s.coach, s.target, s.wait, s.at);
  }

  private next(): void {
    this.clear();
    const n = state.tourStep + 1;
    if (n >= TOUR.length) return this.finish();
    state.setTourStep(n);
    this.step();
  }

  private finish(): void {
    this.clear();
    state.endTour();
    audio.sfx('win');
    showToast(this.scene, { title: t('tour.done.t'), text: t('tour.done.d'), color: C.green, life: 9000 });
  }

  /** Número do passo entre os visíveis (1..N). */
  private get visibleIndex(): number {
    return TOUR.slice(0, state.tourStep + 1).filter((s) => !('event' in s)).length;
  }

  private waitFor(ev: string): void {
    if (this.opts.already?.[ev]?.()) {
      this.scene.time.delayedCall(0, () => this.next());
      return;
    }
    const handler = () => this.next();
    this.scene.events.once(`tour:${ev}`, handler);
    this.offs.push(() => this.scene.events.off(`tour:${ev}`, handler));
  }

  /* ------------------------------------------------------------------ lição */

  private lesson(index: number): void {
    const s = this.scene;
    const W = s.scale.width;
    const H = s.scale.height;
    const layer = s.add.container(0, 0).setDepth(DEPTH);
    this.layer = layer;
    s.data.set('tourModal', true);
    layer.add(s.add.rectangle(W / 2, H / 2, W, H, 0x07060f, 0.94).setInteractive());
    layer.add(title(s, 24, 22, t('tour.badge', { n: this.visibleIndex, max: VISIBLE }), 18, C.magenta));
    this.host.views = [];
    layer.add(buildLesson(this.host, index, { x: 20, y: 60, w: W - 40, h: H - 150 }));
    const views: NetworkView[] = this.host.views;
    const tick = (time: number) => animateLessonViews(views, time);
    s.events.on(Phaser.Scenes.Events.UPDATE, tick);
    this.offs.push(() => s.events.off(Phaser.Scenes.Events.UPDATE, tick));
    layer.add(new NeonButton(s, 130, H - 46, 220, 58, t('tour.skip'), () => {
      this.clear();
      skipTour(s);
    }, { color: C.orange, size: 15 }));
    layer.add(new NeonButton(s, W - 170, H - 46, 300, 62, t('tour.continue'), () => this.next(), { color: C.green, size: 20 }));
    // Onde fica o botão de avançar (usado pelo teste de fumaça).
    s.data.set('tourOk', { x: W - 170, y: H - 46 });
    layer.setAlpha(0);
    s.tweens.add({ targets: layer, alpha: 1, duration: 220 });
    audio.sfx('whoosh');
  }

  /* ------------------------------------------------------------------ balão com foco */

  /**
   * Passo prático: uma moldura pulsante e uma seta apontam o alvo, e um balão
   * (que dá para ARRASTAR para fora do caminho) explica o que fazer. A tela NÃO
   * fica bloqueada: o jogador pode tocar em qualquer coisa. Em vez de impedir, o
   * tour CORRIGE e ENSINA, mostrando no balão um recado quando:
   *  - a cena avisa `tour:fix` (chave de texto, tipo): erro ou explicação do item tocado;
   *  - as moedas acabam (`tour:nocoins`): aponta a BORRACHA para apagar algo;
   *  - o jogador toca fora do alvo (texto `tour.<passo>.miss`);
   *  - fica parado um tempo (texto `tour.<passo>.idle`).
   */
  private coach(id: string, target: string, wait?: string, at?: 'bottom'): void {
    const s = this.scene;
    const W = s.scale.width;
    const H = s.scale.height;
    const get = this.opts.targets[target];
    if (!get) return this.next();
    const raw = get();
    const r: Rect = { x: raw.x - PAD, y: raw.y - PAD, w: raw.w + PAD * 2, h: raw.h + PAD * 2 };
    const layer = s.add.container(0, 0).setDepth(DEPTH);
    this.layer = layer;
    s.data.set(TOUR_HOLE, undefined);

    // Moldura pulsante no alvo (sem véu: a tela continua clicável).
    const frame = s.add.graphics();
    const drawFrame = (rr: Rect) => frame.clear().lineStyle(4, C.yellow).strokeRect(rr.x, rr.y, rr.w, rr.h);
    drawFrame(r);
    layer.add(frame);
    s.tweens.add({ targets: frame, alpha: 0.35, duration: 520, yoyo: true, repeat: -1 });

    // Balão: textos primeiro (para medir), painel atrás. Tudo dentro de um contêiner arrastável.
    const pw = Math.min(at === 'bottom' ? 520 : 480, W - 40);
    const head = body(s, 0, 0, t('tour.badge', { n: this.visibleIndex, max: VISIBLE }), 14, C.magenta);
    const ttl = title(s, 0, 0, t(`tour.${id}.t`), 21, C.yellow).setWordWrapWidth(pw - 40);
    const txt = body(s, 0, 0, t(`tour.${id}.d`), 19, C.text).setWordWrapWidth(pw - 40).setLineSpacing(3);
    const doIt = wait ? body(s, 0, 0, t('tour.doIt'), 17, C.yellow) : null;
    const fix = body(s, 0, 0, '', 17, C.orange).setWordWrapWidth(pw - 40).setLineSpacing(2);
    const FIX_H = 58;
    const footH = 64;
    const ph = 20 + head.height + 8 + ttl.height + 10 + txt.height + (doIt ? doIt.height + 8 : 0) + 6 + FIX_H + footH;
    // 'bottom' = alvo enorme (o tabuleiro): o balão fica no meio da parte de baixo, longe dos sensores e das ações das pontas.
    const spot = at === 'bottom' ? { x: (W - pw) / 2, y: Math.max(14, H - ph - 104) } : this.place(r, pw, ph, W, H);
    const bal = s.add.container(spot.x, spot.y);
    const shield = s.add.rectangle(pw / 2, ph / 2, pw, ph, 0x000000, 0.001).setInteractive({ cursor: 'move' });
    const panel = addPanel(s, { x: 0, y: 0, w: pw, h: ph }, C.yellow, 0.98);
    head.setPosition(20, 14);
    ttl.setPosition(20, head.y + head.height + 8);
    txt.setPosition(20, ttl.y + ttl.height + 10);
    let y = txt.y + txt.height + 8;
    if (doIt) {
      doIt.setPosition(20, y);
      y += doIt.height + 8;
    }
    fix.setPosition(20, y);
    bal.add([panel, shield, head, ttl, txt, fix]);
    if (doIt) bal.add(doIt);
    layer.add(bal);
    const by = ph - footH / 2 - 2;
    bal.add(new NeonButton(s, 92, by, 150, 44, t('tour.skip'), () => {
      this.clear();
      skipTour(s);
    }, { color: C.orange, size: 12 }));
    const rightLabel = wait ? t('tour.skipStep') : t('tour.ok');
    const rightBtn = new NeonButton(s, pw - 92, by, 152, 46, rightLabel, () => this.next(), { color: wait ? C.dim : C.green, size: wait ? 14 : 17 });
    bal.add(rightBtn);
    if (wait) this.waitFor(wait);
    const report = () => {
      s.data.set('tourOk', { x: bal.x + pw - 92, y: bal.y + by });
      s.data.set(TOUR_BALLOON, { x: bal.x, y: bal.y, w: pw, h: ph });
    };
    report();

    // Arrastar o balão para fora do caminho.
    let grab = { x: 0, y: 0 };
    shield.on('pointerdown', (p: Phaser.Input.Pointer) => (grab = { x: p.x - bal.x, y: p.y - bal.y }));
    shield.on('pointermove', (p: Phaser.Input.Pointer) => {
      if (!p.isDown) return;
      bal.setPosition(Phaser.Math.Clamp(p.x - grab.x, 8, W - pw - 8), Phaser.Math.Clamp(p.y - grab.y, 8, H - ph - 8));
      report();
    });

    // Seta do balão até o alvo.
    let arrow: Phaser.GameObjects.Graphics | null = null;
    if (spot.arrow) {
      const a = spot.arrow;
      // Ponta em (0, 0) apontando para baixo; o ângulo gira para o lado certo.
      arrow = s.add.graphics({ x: a.x, y: a.y }).fillStyle(C.yellow).fillTriangle(-14, -22, 14, -22, 0, 0).setAngle(a.angle);
      layer.add(arrow);
      const rad = (a.angle * Math.PI) / 180;
      s.tweens.add({ targets: arrow, x: a.x + Math.sin(rad) * 10, y: a.y - Math.cos(rad) * 10, duration: 420, yoyo: true, repeat: -1 });
    }

    // ---- recados de correção e explicação (no balão)
    let restore: Phaser.Time.TimerEvent | null = null;
    let idle: Phaser.Time.TimerEvent | null = null;
    const has = (k: string) => t(k) !== k;
    let lastSay = -1000;
    const say = (key: string, kind: 'warn' | 'info' = 'warn') => {
      if (!has(key)) return;
      lastSay = s.time.now;
      fix.setText(`${kind === 'warn' ? '⚠' : 'ℹ'} ${t(key)}`).setColor(css(kind === 'warn' ? C.orange : C.cyan));
      s.tweens.add({ targets: fix, alpha: { from: 0.2, to: 1 }, duration: 260 });
      if (kind === 'warn') audio.sfx('tick', 2);
      armIdle();
    };
    const armIdle = () => {
      idle?.remove();
      if (!has(`tour.${id}.idle`)) return;
      idle = s.time.delayedCall(18000, () => {
        say(`tour.${id}.idle`, 'info');
      });
    };
    armIdle();
    const onFix = (key: string, kind?: 'warn' | 'info') => say(key, kind ?? 'warn');
    s.events.on('tour:fix', onFix);
    const onNoCoins = () => {
      say('tour.fix.noCoins', 'warn');
      // Aponta a borracha por alguns segundos: é a saída quando acabam as moedas.
      const er = this.opts.targets.tool_eraser;
      if (!er) return;
      const e = er();
      drawFrame({ x: e.x - PAD, y: e.y - PAD, w: e.w + PAD * 2, h: e.h + PAD * 2 });
      arrow?.setVisible(false);
      restore?.remove();
      restore = s.time.delayedCall(9000, () => {
        drawFrame(r);
        arrow?.setVisible(true);
      });
    };
    s.events.on('tour:nocoins', onNoCoins);
    // Tocou fora do alvo (e fora de botões e do balão): lembra onde é.
    const onDown = (p: Phaser.Input.Pointer) => {
      if (!wait) return;
      const inside = p.x >= r.x && p.x <= r.x + r.w && p.y >= r.y && p.y <= r.y + r.h;
      // O toque pode ter sido num sensor/ferramenta que a cena acabou de explicar: não sobrescreve o recado.
      if (inside || s.input.hitTestPointer(p).length > 0 || s.time.now - lastSay < 300) return;
      say(`tour.${id}.miss`, 'warn');
    };
    s.input.on('pointerdown', onDown);
    this.offs.push(() => {
      s.events.off('tour:fix', onFix);
      s.events.off('tour:nocoins', onNoCoins);
      s.input?.off('pointerdown', onDown);
      idle?.remove();
      restore?.remove();
    });

    layer.setAlpha(0);
    s.tweens.add({ targets: layer, alpha: 1, duration: 200 });
    audio.sfx('tick', 9);
  }

  /** Escolhe onde o balão cabe: abaixo, acima, à direita, à esquerda — ou dentro do alvo, se ele for enorme. */
  private place(r: Rect, pw: number, ph: number, W: number, H: number): { x: number; y: number; arrow?: { x: number; y: number; angle: number } } {
    const gap = 30;
    const clampX = (x: number) => Phaser.Math.Clamp(x, 14, W - pw - 14);
    const clampY = (y: number) => Phaser.Math.Clamp(y, 14, H - ph - 14);
    const cx = r.x + r.w / 2;
    const cy = r.y + r.h / 2;
    if (H - (r.y + r.h) >= ph + gap) return { x: clampX(cx - pw / 2), y: r.y + r.h + gap, arrow: { x: cx, y: r.y + r.h + 2, angle: 180 } };
    if (r.y >= ph + gap) return { x: clampX(cx - pw / 2), y: r.y - gap - ph, arrow: { x: cx, y: r.y - 2, angle: 0 } };
    if (W - (r.x + r.w) >= pw + gap) return { x: r.x + r.w + gap, y: clampY(cy - ph / 2), arrow: { x: r.x + r.w + 2, y: cy, angle: 90 } };
    if (r.x >= pw + gap) return { x: r.x - gap - pw, y: clampY(cy - ph / 2), arrow: { x: r.x - 2, y: cy, angle: -90 } };
    return { x: r.x + r.w - pw - 16, y: r.y + 16 };
  }
}
