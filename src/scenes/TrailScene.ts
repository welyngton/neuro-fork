/**
 * @module scenes/TrailScene
 *
 * TRILHA INICIANTE — 8 fases curtas, de "o que é machine learning" até "deep
 * learning", antes das missões do mapa. Cada fase tem uma ideia só:
 *  - à esquerda, 3 dicas em linguagem simples (com a "palavra nova" da fase)
 *    e, no fim, um teste de uma pergunta;
 *  - à direita, um brinquedo para mexer (`ui/trailToys.ts`) com uma
 *    missão-relâmpago que libera o teste.
 *
 * Passar no teste conclui a fase (dica `trail_<n>` no save) e libera a próxima.
 * Dá para pular a trilha a qualquer momento; ela continua no menu.
 */
import Phaser from 'phaser';
import { audio, state } from '../app/services';
import { PHASES, TrailPhase, firstOpenPhase, phaseTip, phaseUnlocked } from '../core/trail/phases';
import { t } from '../services/i18n';
import { NeonButton } from '../ui/NeonButton';
import { Robot } from '../entities/Robot';
import { burst } from '../ui/fx';
import { buildToy } from '../ui/trailToys';
import { C, Rect, body, title } from '../ui/theme';
import { addPanel } from '../ui/widgets';
import { BaseScene } from './BaseScene';

export interface TrailSceneData {
  phase?: number;
}

const doneFn = (n: number) => state.hasTip(phaseTip(n));

export class TrailScene extends BaseScene {
  protected accent: number = C.green;
  protected music = 'menu' as const;

  private phase!: TrailPhase;
  private page = 0;
  private goalDone = false;
  private quizDone = false;
  private left!: Phaser.GameObjects.Container;
  private nextBtn!: NeonButton;
  private prevBtn!: NeonButton;
  private goalMark!: Phaser.GameObjects.Text;

  constructor() {
    super('Trail');
  }

  init(data?: TrailSceneData): void {
    const n = data?.phase ?? firstOpenPhase(doneFn);
    this.phase = PHASES.find((p) => p.n === n) ?? PHASES[0];
    this.page = 0;
    this.goalDone = false;
    this.quizDone = doneFn(this.phase.n);
  }

  protected build(): void {
    const { W, H } = this;
    const p = this.phase;
    const color = C[p.color];
    this.accent = color;

    // ---- cabeçalho
    this.add.graphics().fillStyle(C.bg, 0.75).fillRect(0, 0, W, 64).lineStyle(2, C.panelEdge).lineBetween(0, 64, W, 64);
    new NeonButton(this, 90, 32, 150, 46, `◀ ${t('nav.back')}`, () => this.go('Menu'), { color: C.orange, size: 16 });
    title(this, 190, 32, t('trail.title'), 24, C.green).setOrigin(0, 0.5);
    this.buildDots();

    // ---- painéis
    const lw = Math.min(520, Math.round(W * 0.4));
    const L: Rect = { x: 16, y: 76, w: lw, h: H - 76 - 88 };
    const R: Rect = { x: L.x + lw + 14, y: 76, w: W - lw - 46, h: H - 76 - 88 };
    addPanel(this, L, color, 0.92);
    addPanel(this, R, C.panelEdge, 0.8);
    this.left = this.add.container(0, 0);

    // ---- missão-relâmpago + brinquedo
    body(this, R.x + 18, R.y + 12, t('trail.mission'), 15, C.dim);
    this.goalMark = title(this, R.x + R.w - 18, R.y + 10, '', 20, C.green).setOrigin(1, 0);
    body(this, R.x + 18, R.y + 30, t(`trail.${p.n}.goal`), 20, C.yellow).setWordWrapWidth(R.w - 60);
    const toyRect: Rect = { x: R.x + 8, y: R.y + 74, w: R.w - 16, h: R.h - 82 };
    buildToy(p.toy, this, toyRect, () => this.onGoal());

    // ---- navegação das dicas
    this.prevBtn = new NeonButton(this, L.x + 80, L.y + L.h - 36, 130, 46, `◀ ${t('trail.prev')}`, () => this.show(this.page - 1), { color: C.text, size: 15 });
    this.nextBtn = new NeonButton(this, L.x + L.w - 100, L.y + L.h - 36, 170, 46, `${t('trail.nextTip')} ▶`, () => this.show(this.page + 1), { color: color, size: 15 });

    // ---- rodapé
    new NeonButton(this, 120, H - 40, 210, 52, t('trail.skip'), () => this.skip(), { color: C.orange, size: 15 });
    const last = p.n === PHASES.length;
    this.footNext = new NeonButton(this, W - 190, H - 40, 340, 60, t(last ? 'trail.finish' : 'trail.next'), () => this.advance(), { color: C.green, size: 20 });
    this.footNext.setEnabled(this.quizDone);
    if (this.quizDone) this.markGoal();
    this.show(0);
  }

  private footNext!: NeonButton;

  /** Bolinhas de progresso: concluídas em verde, a atual destacada. */
  private buildDots(): void {
    const { W } = this;
    const gap = 34;
    const x0 = W - 24 - gap * (PHASES.length - 1);
    PHASES.forEach((ph, i) => {
      const x = x0 + i * gap;
      const open = phaseUnlocked(ph.n, doneFn);
      const g = this.add.graphics({ x, y: 32 });
      const cur = ph.n === this.phase.n;
      g.fillStyle(doneFn(ph.n) ? C.green : cur ? C[ph.color] : C.bg, doneFn(ph.n) || cur ? 0.9 : 1).fillCircle(0, 0, 11);
      g.lineStyle(3, open ? C[ph.color] : C.dim).strokeCircle(0, 0, 11);
      if (doneFn(ph.n)) title(this, x, 32, '✓', 14, C.bg).setOrigin(0.5);
      else title(this, x, 32, String(ph.n), 13, cur ? C.bg : open ? C.text : C.dim).setOrigin(0.5);
      if (open && !cur) {
        const zone = this.add.zone(x, 32, 28, 28).setInteractive({ useHandCursor: true });
        zone.on('pointerdown', () => this.go('Trail', { phase: ph.n }));
      }
    });
    body(this, x0 - 26, 32, t('trail.phase', { n: this.phase.n, max: PHASES.length }), 16, C.dim).setOrigin(1, 0.5);
  }

  /* ------------------------------------------------------------------ dicas e teste */

  /** Páginas: 0..2 = dicas; 3 = teste. */
  private show(i: number): void {
    const p = this.phase;
    if (i < 0 || i > 3) return;
    if (i === 3 && !this.goalDone && !this.quizDone) return;
    this.page = i;
    audio.sfx('tick', i * 2);
    this.left.removeAll(true);
    const { H } = this;
    const lw = Math.min(520, Math.round(this.W * 0.4));
    const L: Rect = { x: 16, y: 76, w: lw, h: H - 76 - 88 };
    const inner = lw - 44;
    const color = C[p.color];
    const add = <T extends Phaser.GameObjects.GameObject>(o: T): T => {
      this.left.add(o);
      return o;
    };
    add(body(this, L.x + 22, L.y + 14, t('trail.phase', { n: p.n, max: PHASES.length }), 15, C.dim));
    add(title(this, L.x + 22, L.y + 34, t(`trail.${p.n}.title`), 23, color)).setWordWrapWidth(inner);
    // palavra nova (some no teste, para sobrar espaço para a pergunta, as respostas e o recado)
    const wordY = L.y + 100;
    let cy = L.y + 96;
    if (i < 3) {
      add(this.add.rectangle(L.x + L.w / 2, wordY + 30, inner, 60, color, 0.12).setStrokeStyle(2, color, 0.7));
      add(title(this, L.x + 34, wordY + 6, `${t('trail.word')}: ${t(`trail.${p.n}.word`)}`, 17, color)).setWordWrapWidth(inner - 24);
      add(body(this, L.x + 34, wordY + 30, t(`trail.${p.n}.meaning`), 16, C.text)).setWordWrapWidth(inner - 24);
      cy = wordY + 76;
    }
    if (i < 3) {
      add(title(this, L.x + 22, cy, t(`trail.${p.n}.c${i + 1}.t`), 22, C.yellow)).setWordWrapWidth(inner);
      add(body(this, L.x + 22, cy + 56, t(`trail.${p.n}.c${i + 1}.d`), 22, C.text)).setWordWrapWidth(inner).setLineSpacing(5);
      add(body(this, L.x + L.w / 2, L.y + L.h - 36, `${i + 1} / 3`, 18, C.dim)).setOrigin(0.5);
    } else this.buildQuiz(L, cy, inner, add);
    this.prevBtn.setEnabled(i > 0).setVisible(true);
    const lastTip = i === 2;
    this.nextBtn.setLabel(lastTip ? `${t('trail.quizGo')} ▶` : `${t('trail.nextTip')} ▶`);
    this.nextBtn.setVisible(i < 3);
    this.nextBtn.setEnabled(!(lastTip && !this.goalDone && !this.quizDone));
    if (lastTip && !this.goalDone && !this.quizDone) {
      add(body(this, L.x + 22, L.y + L.h - 82, `🔒 ${t('trail.quizLock')}`, 16, C.orange)).setWordWrapWidth(inner);
    }
  }

  private buildQuiz(L: Rect, y: number, inner: number, add: <T extends Phaser.GameObjects.GameObject>(o: T) => T): void {
    const p = this.phase;
    add(title(this, L.x + 22, y, t(p.kind === 'tf' ? 'trail.quizTf' : 'trail.quiz'), 20, C.magenta));
    add(body(this, L.x + 22, y + 32, t(`trail.${p.n}.q`), 21, C.text)).setWordWrapWidth(inner).setLineSpacing(4);
    const labels = p.kind === 'tf' ? [t('trail.tf.true'), t('trail.tf.false')] : [1, 2, 3].map((k) => t(`trail.${p.n}.a${k}`));
    const optY = y + 120;
    const step = 58;
    // O recado fica logo abaixo das respostas e acima dos botões de navegação (nunca por trás deles).
    const fb = add(body(this, L.x + 22, optY + labels.length * step + 6, '', 18, C.text)).setWordWrapWidth(inner);
    labels.forEach((label, idx) => {
      const right = idx === p.correct;
      const btn = new NeonButton(this, L.x + L.w / 2, optY + idx * step + 25, inner, 50, label, () => {
        if (this.quizDone) return;
        if (right) {
          this.quizDone = true;
          state.markTip(phaseTip(p.n));
          fb.setText(`✓ ${t(`trail.${p.n}.ok`)}`).setColor('#7dff9e');
          audio.sfx('win');
          burst(this, L.x + L.w / 2, optY + idx * step + 25, C.green, 18, 240);
          this.footNext.setEnabled(true);
          this.markGoal();
        } else {
          fb.setText(`✗ ${t('trail.wrong')}`).setColor('#ff9a3c');
          audio.sfx('lose');
          btn.setEnabled(false);
        }
      }, { color: C.cyan, size: 15 });
      add(btn);
      if (this.quizDone && right) btn.setSelected(true);
    });
    if (this.quizDone) fb.setText(`✓ ${t(`trail.${p.n}.ok`)}`).setColor('#7dff9e');
    // mascote comemora
    if (this.quizDone) add(new Robot(this, L.x + L.w - 56, L.y + 52, 0.6).setMood('happy'));
  }

  /* ------------------------------------------------------------------ progresso */

  private onGoal(): void {
    if (this.goalDone) return;
    this.goalDone = true;
    this.markGoal();
    audio.sfx('star');
    if (this.page === 2) this.nextBtn.setEnabled(true);
    if (this.page === 2 || this.page === 3) this.show(this.page);
  }

  private markGoal(): void {
    this.goalMark.setText(`✓ ${t('trail.goalDone')}`);
  }

  private advance(): void {
    if (!this.quizDone) return;
    if (this.phase.n < PHASES.length) {
      this.go('Trail', { phase: this.phase.n + 1 });
      return;
    }
    this.finishTrail();
  }

  /** Fim da trilha: vai para o Berçário (com o tour curto) ou volta ao mapa. */
  private finishTrail(): void {
    state.markTip('trail_seen');
    state.markTip('trail_done');
    state.bump('trail_done');
    const layer = this.add.container(0, 0).setDepth(2000);
    layer.add(this.add.rectangle(this.W / 2, this.H / 2, this.W, this.H, 0x000000, 0.85).setInteractive());
    const pw = Math.min(760, this.W - 60);
    const box: Rect = { x: (this.W - pw) / 2, y: this.H / 2 - 190, w: pw, h: 380 };
    layer.add(addPanel(this, box, C.green, 0.98));
    layer.add(new Robot(this, this.W / 2, box.y + 70, 1).setMood('happy'));
    layer.add(title(this, this.W / 2, box.y + 130, t('trail.done.t'), 30, C.green).setOrigin(0.5));
    layer.add(body(this, this.W / 2, box.y + 168, t('trail.done.d'), 21, C.text).setWordWrapWidth(pw - 70).setAlign('center').setOrigin(0.5, 0));
    const fresh = state.stars('bercario') === 0;
    layer.add(new NeonButton(this, this.W / 2 - 170, box.y + box.h - 48, 300, 56, t('trail.done.map'), () => this.go('Menu'), { color: C.cyan, size: 17 }));
    layer.add(
      new NeonButton(this, this.W / 2 + 170, box.y + box.h - 48, 300, 56, t(fresh ? 'trail.done.go' : 'trail.done.again'), () => {
        if (fresh) {
          state.startTour();
          this.go('Design', { missionId: 'bercario' });
        } else this.go('Menu');
      }, { color: C.green, size: 17 }),
    );
    audio.sfx('win');
    burst(this, this.W / 2, box.y + 60, C.yellow, 30, 320);
  }

  /** Pula a trilha (ela continua no menu). */
  private skip(): void {
    state.markTip('trail_seen');
    this.go('Menu');
  }
}
