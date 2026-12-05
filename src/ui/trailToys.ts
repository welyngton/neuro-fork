/**
 * @module ui/trailToys
 *
 * Os BRINQUEDOS da trilha iniciante: um por fase, cada um mostra UMA ideia e
 * pede uma ação curta ("missão-relâmpago"). Usam a rede real do jogo
 * (`core/trail/toys.ts`); aqui só há desenho e toque.
 *
 * Contrato: `buildToy(id, scene, rect, done)` devolve um Container com o
 * brinquedo; ele chama `done()` (uma vez) quando o objetivo é cumprido.
 * Destrua o container para trocar de fase — os ouvintes de quadro se limpam sozinhos.
 */
import Phaser from 'phaser';
import { audio } from '../app/services';
import { Blueprint, autoWire, emptyBoard } from '../core/missions/board';
import { Trainer } from '../core/nn/Trainer';
import { activate } from '../core/nn/network';
import { ToyId } from '../core/trail/phases';
import {
  BIAS_VALUES,
  DEEP_MAX_LAYERS,
  OVERFIT_EPOCHS,
  PIECES,
  POINTY_CANTOS,
  Piece,
  RATE_VALUES,
  ROUND_CANTOS,
  SUM_VALUES,
  TEAM_POINTS,
  TEAM_SIZES,
  TRAIL_ACTS,
  TrailShape,
  WEIGHT_VALUES,
  fieldPoints,
  neuronSaysB,
  neuronSum,
  neuronSolved,
  overfitRun,
  rateTrainer,
  rateVerdict,
  sensorReadings,
  signalAt,
  stoppedWell,
  teamCorrect,
  teamTrainer,
  predictAt,
} from '../core/trail/toys';
import { Robot } from '../entities/Robot';
import { getLocale, t } from '../services/i18n';
import { NetworkView } from './NetworkView';
import { NeonButton } from './NeonButton';
import { animateLessonViews, LessonHost } from './lessons';
import { burst } from './fx';
import { C, Rect, body, regularPoly, title } from './theme';
import { StepSlider, addPanel } from './widgets';

type Container = Phaser.GameObjects.Container;

/** Número com vírgula no português. */
const num = (x: number, d = 2) => (getLocale() === 'en' ? x.toFixed(d) : x.toFixed(d).replace('.', ','));
const signed = (x: number) => (x < 0 ? `(${num(x, 0)})` : num(x, 0));

/** Desenha uma peça (círculo, triângulo, quadrado ou pentágono) centrada em (0,0) do Graphics. */
function drawShape(g: Phaser.GameObjects.Graphics, shape: TrailShape | 'pentagon', r: number, color: number): void {
  g.fillStyle(color, 0.28).lineStyle(4, color);
  if (shape === 'circle') {
    g.fillCircle(0, 0, r).strokeCircle(0, 0, r);
    return;
  }
  const sides = shape === 'triangle' ? 3 : shape === 'square' ? 4 : 5;
  const pts = regularPoly(sides, r * 1.15, shape === 'square' ? Math.PI / 4 : -Math.PI / 2);
  g.fillPoints(pts, true).strokePoints(pts, true, true);
}

const pieceGraphics = (s: Phaser.Scene, x: number, y: number, p: Piece, scale = 1): Phaser.GameObjects.Graphics => {
  const g = s.add.graphics({ x, y });
  drawShape(g, p.shape, (p.big ? 46 : 28) * scale, p.alt ? C.magenta : C.cyan);
  return g;
};

/** Texto com quebra de linha dentro de `w`. */
const wrapped = (s: Phaser.Scene, x: number, y: number, str: string, w: number, size = 19, color: number = C.text) =>
  body(s, x, y, str, size, color).setWordWrapWidth(w).setLineSpacing(3);

/** Liga um ouvinte de quadro ao container (e o desliga quando ele for destruído). */
function onFrame(scene: Phaser.Scene, layer: Container, fn: (time: number, delta: number) => void): void {
  scene.events.on(Phaser.Scenes.Events.UPDATE, fn);
  layer.once(Phaser.GameObjects.Events.DESTROY, () => scene.events.off(Phaser.Scenes.Events.UPDATE, fn));
}

/** Uma vez só. */
const once = (fn: () => void) => {
  let called = false;
  return () => {
    if (called) return;
    called = true;
    fn();
  };
};

/* ------------------------------------------------------------------ mapa de regiões (fases 5 e 6) */

/** Quadrado com o "mapa de cores" da rede (ciano = classe 0, magenta = classe 1) e os pontos de treino. */
class RegionPlot extends Phaser.GameObjects.Container {
  private g: Phaser.GameObjects.Graphics;
  constructor(scene: Phaser.Scene, x: number, y: number, private size: number, private points: [number, number, number][]) {
    super(scene, x, y);
    this.g = scene.add.graphics();
    this.add(this.g);
    scene.add.existing(this);
  }
  /** Redesenha com o estado atual do treinador (`null` = só os pontos, sem cores). */
  draw(tr: Trainer | null): void {
    const g = this.g;
    const S = this.size;
    const cells = 18;
    const cs = S / cells;
    g.clear();
    g.fillStyle(C.bg, 0.8).fillRect(0, 0, S, S);
    if (tr) {
      for (let i = 0; i < cells; i++)
        for (let j = 0; j < cells; j++) {
          const x = ((i + 0.5) / cells) * 2 - 1;
          const y = 1 - ((j + 0.5) / cells) * 2;
          const v = signalAt(tr, x, y);
          const col = Phaser.Display.Color.Interpolate.ColorWithColor(Phaser.Display.Color.IntegerToColor(C.cyan), Phaser.Display.Color.IntegerToColor(C.magenta), 100, Math.round(v * 100));
          g.fillStyle(Phaser.Display.Color.GetColor(col.r, col.g, col.b), 0.4).fillRect(i * cs, j * cs, cs + 0.5, cs + 0.5);
        }
    }
    g.lineStyle(2, C.panelEdge).strokeRect(0, 0, S, S);
    for (const [px, py, cls] of this.points) {
      const sx = ((px + 1) / 2) * S;
      const sy = ((1 - py) / 2) * S;
      const ok = tr ? predictAt(tr, px, py) === cls : true;
      g.fillStyle(cls ? C.magenta : C.cyan).fillCircle(sx, sy, 7);
      g.lineStyle(3, tr ? (ok ? C.green : C.orange) : C.text).strokeCircle(sx, sy, 11);
    }
  }
}

/* ------------------------------------------------------------------ 1 · aprender com exemplos */

function examplesToy(s: Phaser.Scene, r: Rect, done: () => void): Container {
  const layer = s.add.container(0, 0);
  const finish = once(done);
  const ex: [TrailShape, 0 | 1][] = [['circle', 0], ['triangle', 1], ['square', 1]];
  let shown = 0;
  const cardW = Math.min(300, r.w * 0.48);
  const cardH = Math.min(96, (r.h - 130) / 3 - 10);
  const cards: { cover: Phaser.GameObjects.Container }[] = [];
  ex.forEach(([shape, ans], i) => {
    const cx = r.x + 20 + cardW / 2;
    const cy = r.y + 30 + cardH / 2 + i * (cardH + 12);
    const bg = addPanel(s, { x: cx - cardW / 2, y: cy - cardH / 2, w: cardW, h: cardH }, C.panelEdge, 0.95);
    const g = s.add.graphics({ x: cx - cardW / 2 + 48, y: cy });
    drawShape(g, shape, 24, C.cyan);
    const a = body(s, cx - cardW / 2 + 92, cy - 14, t('tut.1.answer'), 15, C.dim);
    const b = title(s, cx - cardW / 2 + 92, cy + 4, t(ans ? 'tut.1.holeB' : 'tut.1.holeA'), 20, ans ? C.magenta : C.cyan);
    const cover = s.add.container(0, 0);
    cover.add(s.add.rectangle(cx, cy, cardW - 4, cardH - 4, C.bg, 0.97));
    cover.add(title(s, cx, cy, '?', 40, C.dim).setOrigin(0.5));
    layer.add([bg, g, a, b, cover]);
    cards.push({ cover });
  });
  const status = body(s, r.x + 20, r.y + 6, '', 18, C.yellow);
  layer.add(status);
  const refresh = () => status.setText(t('tt.ex.learned', { n: shown }));
  refresh();
  const robot = new Robot(s, r.x + r.w * 0.72, r.y + r.h * 0.34, 1.3).setMood('idle');
  layer.add(robot);
  const show = new NeonButton(s, r.x + 20 + cardW / 2, r.y + r.h - 44, cardW, 52, t('tt.ex.show'), () => {
    if (shown >= 3) return;
    cards[shown].cover.destroy();
    shown++;
    audio.sfx('tick', shown * 3);
    robot.setMood('think').hop();
    refresh();
    if (shown === 3) {
      show.setEnabled(false);
      askNew();
    }
  }, { color: C.cyan, size: 17 });
  layer.add(show);
  const askNew = () => {
    const x = r.x + r.w * 0.72;
    const y = r.y + r.h * 0.54;
    const g = s.add.graphics({ x, y: y - 6 });
    drawShape(g, 'pentagon', 30, C.yellow);
    const q = wrapped(s, x - 110, y + 36, t('tt.ex.new'), 220, 17, C.yellow).setAlign('center');
    q.setX(x - q.width / 2);
    const A = new NeonButton(s, x - 70, y + 104, 130, 44, t('tut.1.holeA'), () => guess(0), { color: C.cyan, size: 15 });
    const B = new NeonButton(s, x + 70, y + 104, 130, 44, t('tut.1.holeB'), () => guess(1), { color: C.magenta, size: 15 });
    layer.add([g, q, A, B]);
    const guess = (mine: number) => {
      A.setEnabled(false);
      B.setEnabled(false);
      robot.setMood('happy').hop();
      audio.sfx('win');
      burst(s, x, y, C.green, 14, 200);
      const res = wrapped(s, x - 120, y + 142, mine === 1 ? t('tt.ex.right') : t('tt.ex.wrong'), 240, 16, C.green).setAlign('center');
      res.setX(x - res.width / 2);
      layer.add(res);
      finish();
    };
  };
  return layer;
}

/* ------------------------------------------------------------------ 2 · sensores */

function sensorsToy(s: Phaser.Scene, r: Rect, done: () => void): Container {
  const layer = s.add.container(0, 0);
  const finish = once(done);
  const seen = new Set<number>();
  let index = 0;
  const midX = r.x + r.w * 0.3;
  const cy = r.y + r.h * 0.38;
  const stage = addPanel(s, { x: r.x + 14, y: r.y + 16, w: r.w * 0.52, h: r.h * 0.62 }, C.panelEdge, 0.7);
  layer.add(stage);
  let piece: Phaser.GameObjects.Graphics | null = null;
  const rows = ['cantos', 'grande', 'cor'].map((id, i) => {
    const gx = r.x + r.w * 0.58;
    const gy = r.y + 56 + i * 96;
    const lab = title(s, gx, gy - 8, t(`io.${id}`), 20, C.yellow);
    const bar = s.add.graphics({ x: gx, y: gy + 30 });
    const val = body(s, gx + r.w * 0.36, gy - 6, '', 22, C.text).setOrigin(1, 0);
    layer.add([lab, bar, val]);
    return { id, bar, val, w: r.w * 0.36 };
  });
  const count = body(s, r.x + 22, r.y + r.h * 0.69 + 22, '', 18, C.dim);
  layer.add(count);
  const render = () => {
    piece?.destroy();
    const p = PIECES[index % PIECES.length];
    piece = pieceGraphics(s, midX, cy, p, 1.2);
    layer.add(piece);
    const read = sensorReadings(p);
    for (const row of rows) {
      const v = read[row.id as keyof typeof read];
      const max = row.id === 'cantos' ? POINTY_CANTOS : 1;
      row.bar.clear();
      row.bar.fillStyle(C.bg, 0.9).fillRect(0, 0, row.w, 18).lineStyle(2, C.panelEdge).strokeRect(0, 0, row.w, 18);
      row.bar.fillStyle(C.yellow).fillRect(2, 2, Math.max(0, (row.w - 4) * (v / max)), 14);
      row.val.setText(num(v));
    }
    seen.add(index % PIECES.length);
    count.setText(t('tt.se.count', { n: Math.min(seen.size, 4) }));
    if (seen.size >= 4) finish();
  };
  const swap = new NeonButton(s, midX, r.y + r.h - 44, Math.min(260, r.w * 0.48), 52, t('tt.se.swap'), () => {
    index++;
    audio.sfx('tick', index);
    render();
  }, { color: C.yellow, size: 17 });
  layer.add(swap);
  render();
  return layer;
}

/* ------------------------------------------------------------------ 3 · o neurônio */

function neuronToy(s: Phaser.Scene, r: Rect, done: () => void): Container {
  const layer = s.add.container(0, 0);
  const finish = once(done);
  let weight = 0;
  let bias = 0;
  const sw = (r.w - 70) / 2;
  const sliders = [
    new StepSlider(s, r.x + 20, r.y + 8, sw, t('tt.ne.peso'), WEIGHT_VALUES, 0, (v) => num(v, 0), (v) => { weight = v; refresh(); }, C.violet),
    new StepSlider(s, r.x + 50 + sw, r.y + 8, sw, t('tt.ne.vies'), BIAS_VALUES, 0, (v) => num(v, 0), (v) => { bias = v; refresh(); }, C.yellow),
  ];
  layer.add(sliders);
  layer.add(title(s, r.x + r.w / 2, r.y + 112, t('tt.ne.formula'), 22, C.cyan).setOrigin(0.5));
  const rowH = Math.min(120, (r.h - 190) / 2);
  const rows = [ROUND_CANTOS, POINTY_CANTOS].map((cantos, i) => {
    const y = r.y + 150 + i * (rowH + 10);
    const bg = addPanel(s, { x: r.x + 14, y, w: r.w - 28, h: rowH }, C.panelEdge, 0.85);
    const g = s.add.graphics({ x: r.x + 70, y: y + rowH / 2 });
    drawShape(g, i === 0 ? 'circle' : 'square', 26, i === 0 ? C.cyan : C.magenta);
    const name = body(s, r.x + 120, y + 12, t(i === 0 ? 'tt.ne.round' : 'tt.ne.pointy'), 17, C.dim);
    const calc = body(s, r.x + 120, y + 38, '', 21, C.text);
    const says = title(s, r.x + 120, y + 70, '', 22, C.text);
    layer.add([bg, g, name, calc, says]);
    return { cantos, calc, says, g };
  });
  const refresh = () => {
    let ok = 0;
    for (const [i, row] of rows.entries()) {
      const sum = neuronSum(row.cantos, weight, bias);
      row.calc.setText(`${num(row.cantos)} × ${signed(weight)} + ${signed(bias)} = ${num(sum)}`);
      const b = neuronSaysB(row.cantos, weight, bias);
      const right = b === (i === 1);
      if (right) ok++;
      row.says.setText(`→ ${t(b ? 'tut.1.holeB' : 'tut.1.holeA')}  ${right ? '✓' : '✗'}`).setColor(right ? '#7dff9e' : '#ff9a3c');
    }
    if (ok === 2 && neuronSolved(weight, bias)) {
      audio.sfx('win');
      finish();
    }
  };
  refresh();
  return layer;
}

/* ------------------------------------------------------------------ 4 · função de ativação */

function activationToy(s: Phaser.Scene, r: Rect, done: () => void): Container {
  const layer = s.add.container(0, 0);
  const finish = once(done);
  const tried = new Set<string>(['tanh']);
  let act = 'tanh' as (typeof TRAIL_ACTS)[number];
  let sum = 0;
  const plot: Rect = { x: r.x + 30, y: r.y + 16, w: r.w - 60, h: r.h - 262 };
  layer.add(addPanel(s, { x: plot.x - 10, y: plot.y - 8, w: plot.w + 20, h: plot.h + 16 }, C.panelEdge, 0.7));
  const g = s.add.graphics();
  layer.add(g);
  const X0 = -4;
  const X1 = 4;
  const Y0 = -1.5;
  const Y1 = 2.5;
  const px = (x: number) => plot.x + ((x - X0) / (X1 - X0)) * plot.w;
  const py = (y: number) => plot.y + plot.h - ((y - Y0) / (Y1 - Y0)) * plot.h;
  const readout = title(s, r.x + r.w / 2, plot.y + plot.h + 22, '', 22, C.yellow).setOrigin(0.5, 0);
  const count = body(s, r.x + r.w - 22, plot.y + plot.h + 28, '', 16, C.dim).setOrigin(1, 0);
  layer.add([readout, count]);
  const draw = () => {
    g.clear();
    g.lineStyle(1, C.panelEdge, 0.9);
    for (const y of [-1, 0, 1, 2]) g.lineBetween(plot.x, py(y), plot.x + plot.w, py(y));
    g.lineStyle(2, C.text, 0.5).lineBetween(px(0), plot.y, px(0), plot.y + plot.h);
    g.lineStyle(5, C.magenta);
    g.beginPath();
    for (let i = 0; i <= 120; i++) {
      const x = X0 + ((X1 - X0) * i) / 120;
      const y = Math.min(Y1, activate(x, act));
      if (i === 0) g.moveTo(px(x), py(y));
      else g.lineTo(px(x), py(y));
    }
    g.strokePath();
    const out = activate(sum, act);
    g.lineStyle(2, C.yellow, 0.8).lineBetween(px(sum), py(0), px(sum), py(Math.min(Y1, out)));
    g.fillStyle(C.yellow).fillCircle(px(sum), py(Math.min(Y1, out)), 9);
    readout.setText(t('tt.ac.readout', { a: num(sum, 0), b: num(out) }));
    count.setText(t('tt.ac.tried', { n: tried.size }));
  };
  const by = r.y + r.h - 146;
  const slider = new StepSlider(s, r.x + 20, by, r.w - 40, t('tt.ac.in'), SUM_VALUES, 0, (v) => num(v, 0), (v) => { sum = v; draw(); }, C.yellow);
  layer.add(slider);
  const bw = Math.min(190, (r.w - 60) / 3);
  const btns = TRAIL_ACTS.map((a, i) => {
    const b = new NeonButton(s, r.x + r.w / 2 + (i - 1) * (bw + 14), r.y + r.h - 54, bw, 46, t(`tt.ac.${a}`), () => {
      act = a;
      tried.add(a);
      audio.sfx('tick', i * 3);
      btns.forEach((x, k) => x.setSelected(k === i));
      draw();
      if (tried.size >= 3) finish();
    }, { color: C.magenta, size: 16 });
    b.setSelected(i === 0);
    layer.add(b);
    return b;
  });
  draw();
  return layer;
}

/* ------------------------------------------------------------------ 5 e 6 · treino animado (equipe e taxa) */

interface TrainToyCfg {
  points: [number, number, number][];
  makeTrainer: (n: number) => Trainer;
  /** Controle à direita: devolve o valor escolhido a cada toque em TREINAR. */
  control: (layer: Container, area: Rect, set: (v: number) => void) => void;
  initial: number;
  /** Fim do treino: texto e se cumpriu o objetivo. */
  verdict: (tr: Trainer, value: number) => { text: string; ok: boolean };
  stepsPerFrame: number;
  /** Ao menos quantos acertos (fração). */
  scoreOf: (tr: Trainer) => { n: number; max: number };
}

function trainToy(s: Phaser.Scene, r: Rect, done: () => void, cfg: TrainToyCfg): Container {
  const layer = s.add.container(0, 0);
  const finish = once(done);
  let value = cfg.initial;
  let tr: Trainer | null = null;
  const size = Math.min(r.h - 70, r.w * 0.5);
  const plot = new RegionPlot(s, r.x + 16, r.y + 10, size, cfg.points);
  layer.add(plot);
  plot.draw(cfg.makeTrainer(value));
  const rx = r.x + size + 40;
  const rw = r.x + r.w - rx - 14;
  const chartH = Math.min(120, r.h * 0.22);
  const chart = s.add.graphics({ x: rx, y: r.y + 10 });
  layer.add(chart);
  layer.add(body(s, rx, r.y + 10 + chartH + 2, t('tt.loss'), 15, C.magenta));
  const score = title(s, rx, r.y + chartH + 38, '', 19, C.yellow);
  const msg = wrapped(s, rx, r.y + chartH + 68, '', rw, 17, C.text);
  layer.add([score, msg]);
  const drawChart = () => {
    chart.clear();
    chart.fillStyle(C.bg, 0.8).fillRect(0, 0, rw, chartH).lineStyle(2, C.panelEdge).strokeRect(0, 0, rw, chartH);
    const h = tr?.history ?? [];
    if (h.length < 2) return;
    const top = Math.max(0.3, h[0]);
    chart.lineStyle(3, C.magenta).beginPath();
    h.forEach((v, i) => {
      const x = (i / (tr!.hyper.epochs - 1)) * rw;
      const y = chartH - Math.min(1, Math.max(0, v) / top) * (chartH - 6) - 3;
      if (i === 0) chart.moveTo(x, y);
      else chart.lineTo(x, y);
    });
    chart.strokePath();
  };
  drawChart();
  cfg.control(layer, { x: rx, y: r.y + r.h - 150, w: rw, h: 150 }, (v) => (value = v));
  const go = new NeonButton(s, rx + rw / 2, r.y + r.h - 34, Math.min(240, rw), 50, t('tt.train'), () => {
    tr = cfg.makeTrainer(value);
    msg.setText('');
    go.setEnabled(false);
    audio.sfx('tick', 5);
  }, { color: C.green, size: 18 });
  layer.add(go);
  onFrame(s, layer, () => {
    if (!tr || tr.done) return;
    tr.step(cfg.stepsPerFrame);
    plot.draw(tr);
    drawChart();
    const sc = cfg.scoreOf(tr);
    score.setText(t('tt.score', { n: sc.n, max: sc.max }));
    if (tr.done) {
      const v = cfg.verdict(tr, value);
      msg.setText(v.text).setColor(v.ok ? '#7dff9e' : '#ff9a3c');
      go.setEnabled(true);
      if (v.ok) {
        audio.sfx('win');
        burst(s, rx + rw / 2, r.y + r.h - 34, C.green, 14, 200);
        finish();
      } else audio.sfx('lose');
    }
  });
  return layer;
}

function teamToy(s: Phaser.Scene, r: Rect, done: () => void): Container {
  return trainToy(s, r, done, {
    points: TEAM_POINTS,
    makeTrainer: (n) => teamTrainer(n),
    initial: 1,
    stepsPerFrame: 8,
    scoreOf: (tr) => ({ n: teamCorrect(tr), max: 4 }),
    control: (layer, a, set) => {
      layer.add(title(s, a.x, a.y + 4, t('tt.te.pick'), 17, C.green));
      const bw = Math.min(70, (a.w - 20) / 3);
      const btns = TEAM_SIZES.map((n, i) => {
        const b = new NeonButton(s, a.x + bw / 2 + i * (bw + 10), a.y + 52, bw, 44, String(n), () => {
          set(n);
          btns.forEach((x, k) => x.setSelected(k === i));
          audio.sfx('tick', i * 3);
        }, { color: C.green, size: 20 });
        b.setSelected(i === 0);
        layer.add(b);
        return b;
      });
    },
    verdict: (tr, n) => {
      const c = teamCorrect(tr);
      if (c === 4) return { ok: true, text: t('tt.te.ok', { n }) };
      return { ok: false, text: t('tt.te.fail', { n }) };
    },
  });
}

function rateToy(s: Phaser.Scene, r: Rect, done: () => void): Container {
  return trainToy(s, r, done, {
    points: fieldPoints(),
    makeTrainer: (rate) => rateTrainer(rate),
    initial: RATE_VALUES[2],
    stepsPerFrame: 4,
    scoreOf: (tr) => ({ n: Math.round(tr.trainAccuracy * tr.dataset.length), max: tr.dataset.length }),
    control: (layer, a, set) => {
      layer.add(new StepSlider(s, a.x, a.y - 2, a.w, t('tt.ra.rate'), RATE_VALUES, RATE_VALUES[2], String, (v) => set(v), C.orange));
    },
    verdict: (tr) => {
      const v = rateVerdict(tr.history, tr.trainAccuracy);
      return { ok: v === 'bom', text: t(`tt.ra.${v}`) };
    },
  });
}

/* ------------------------------------------------------------------ 7 · decorar × entender */

function overfitToy(s: Phaser.Scene, r: Rect, done: () => void): Container {
  const layer = s.add.container(0, 0);
  const finish = once(done);
  const run = overfitRun();
  let shown = 0;
  let playing = false;
  let picked = OVERFIT_EPOCHS;
  const chart: Rect = { x: r.x + 20, y: r.y + 14, w: r.w - 40, h: r.h - 196 };
  layer.add(addPanel(s, { x: chart.x - 6, y: chart.y - 6, w: chart.w + 12, h: chart.h + 12 }, C.panelEdge, 0.7));
  const g = s.add.graphics();
  layer.add(g);
  const top = Math.max(...run.val, ...run.train) * 1.05;
  const X = (e: number) => chart.x + (e / OVERFIT_EPOCHS) * chart.w;
  const Y = (v: number) => chart.y + chart.h - (v / top) * chart.h;
  const legend = body(s, chart.x + 8, chart.y + 4, `■ ${t('tt.of.train')}`, 15, C.magenta);
  const legend2 = body(s, chart.x + 8, chart.y + 24, `■ ${t('tt.of.val')}`, 15, C.yellow);
  layer.add([legend, legend2]);
  const msg = wrapped(s, r.x + 22, r.y + r.h - 66, '', r.w - 44, 18, C.text);
  layer.add(msg);
  const curve = (data: number[], upto: number, color: number) => {
    g.lineStyle(3, color).beginPath();
    for (let i = 0; i < upto; i++) {
      if (i === 0) g.moveTo(X(i + 1), Y(data[i]));
      else g.lineTo(X(i + 1), Y(data[i]));
    }
    g.strokePath();
  };
  const draw = () => {
    g.clear();
    curve(run.train, shown, C.magenta);
    curve(run.val, shown, C.yellow);
    if (shown >= OVERFIT_EPOCHS) {
      g.lineStyle(3, C.green).lineBetween(X(picked), chart.y, X(picked), chart.y + chart.h);
      g.fillStyle(C.green).fillCircle(X(picked), Y(run.val[Math.min(picked, OVERFIT_EPOCHS) - 1] ?? run.val[0]), 7);
    }
  };
  const values = Array.from({ length: OVERFIT_EPOCHS / 20 + 1 }, (_, i) => i * 20);
  const slider = new StepSlider(s, r.x + 20, r.y + r.h - 150, r.w * 0.52, t('tt.of.pick'), values, OVERFIT_EPOCHS, String, (v) => {
    picked = v;
    draw();
    if (v < 10) return msg.setText('').setColor('#ffffff');
    if (stoppedWell(run, v)) {
      msg.setText(t('tt.of.good')).setColor('#7dff9e');
      audio.sfx('win');
      finish();
    } else msg.setText(t(v < run.best ? 'tt.of.early' : 'tt.of.late')).setColor('#ff9a3c');
  }, C.green);
  slider.setVisible(false);
  layer.add(slider);
  const study = new NeonButton(s, r.x + r.w - 150, r.y + r.h - 108, 240, 52, t('tt.of.study'), () => {
    playing = true;
    shown = 0;
    study.setEnabled(false);
    slider.setVisible(false);
    msg.setText('');
    audio.sfx('tick', 4);
  }, { color: C.yellow, size: 18 });
  layer.add(study);
  onFrame(s, layer, () => {
    if (!playing) return;
    shown = Math.min(OVERFIT_EPOCHS, shown + 4);
    draw();
    if (shown >= OVERFIT_EPOCHS) {
      playing = false;
      study.setEnabled(true);
      slider.setVisible(true);
      msg.setText(t('tt.of.hint'));
      draw();
    }
  });
  draw();
  return layer;
}

/* ------------------------------------------------------------------ 8 · deep learning */

function deepToy(s: Phaser.Scene, r: Rect, done: () => void): Container {
  const layer = s.add.container(0, 0);
  const finish = once(done);
  let layers = 1;
  let view: NetworkView | null = null;
  const views: NetworkView[] = [];
  const netRect: Rect = { x: r.x + 10, y: r.y + 10, w: r.w * 0.62, h: r.h - 90 };
  const notes = [1, 2, 3].map((n) => wrapped(s, r.x + r.w * 0.66, r.y + 30 + (n - 1) * 100, t(`tt.de.l${n}`), r.w * 0.32, 18, [C.yellow, C.violet, C.green][n - 1]));
  layer.add(notes);
  const count = title(s, r.x + 16, r.y + r.h - 88, '', 18, C.cyan);
  layer.add(count);
  const render = () => {
    view?.destroy();
    views.length = 0;
    const bp: Blueprint = { inputs: ['cantos', 'grande', 'cor'], outputs: ['buraco_b'], layers, slots: 3 };
    const board = emptyBoard(bp);
    board.hidden = board.hidden.map((col) => col.map(() => true));
    board.links = autoWire(bp, board);
    const weights: Record<string, number> = {};
    board.links.forEach(([a, b], i) => (weights[`${a}->${b}`] = Math.sin(i * 1.7) * 1.6));
    view = new NetworkView(s, bp, board, netRect, { labelPad: 70, nodeRadius: 20, showHeaders: false });
    view.params = { weights, biases: {} };
    layer.add(view);
    layer.sendToBack(view);
    views.push(view);
    notes.forEach((n, i) => n.setAlpha(i < layers ? 1 : 0.2));
    count.setText(t('tt.de.layers', { n: layers }));
    add.setEnabled(layers < DEEP_MAX_LAYERS);
    rem.setEnabled(layers > 1);
    if (layers >= DEEP_MAX_LAYERS) {
      audio.sfx('win');
      finish();
    }
  };
  const add = new NeonButton(s, r.x + r.w * 0.22, r.y + r.h - 32, 190, 48, t('tt.de.add'), () => {
    if (layers >= DEEP_MAX_LAYERS) return;
    layers++;
    audio.sfx('place');
    render();
  }, { color: C.cyan, size: 17 });
  const rem = new NeonButton(s, r.x + r.w * 0.5, r.y + r.h - 32, 190, 48, t('tt.de.rem'), () => {
    if (layers <= 1) return;
    layers--;
    audio.sfx('tick', 2);
    render();
  }, { color: C.orange, size: 17 });
  layer.add([add, rem]);
  onFrame(s, layer, (time) => animateLessonViews(views, time));
  render();
  return layer;
}

/* ------------------------------------------------------------------ fábrica */

export function buildToy(id: ToyId, scene: Phaser.Scene, rect: Rect, done: () => void): Container {
  switch (id) {
    case 'examples':
      return examplesToy(scene, rect, done);
    case 'sensors':
      return sensorsToy(scene, rect, done);
    case 'neuron':
      return neuronToy(scene, rect, done);
    case 'activation':
      return activationToy(scene, rect, done);
    case 'team':
      return teamToy(scene, rect, done);
    case 'rate':
      return rateToy(scene, rect, done);
    case 'overfit':
      return overfitToy(scene, rect, done);
    case 'deep':
      return deepToy(scene, rect, done);
  }
}

export type { LessonHost };
