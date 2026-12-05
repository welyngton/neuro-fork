/**
 * Teste de fumaça da PRIMEIROS PASSOS: joga as 8 fases como um jogador (toques nos
 * botões e controles de cada brinquedo), passa em cada teste, confere o progresso e
 * a tela final. Salva capturas em ./screenshots/trilha e falha se houver erro no console.
 *
 * Uso: npm run build && npx vite preview --port 4173 &  node scripts/smoke-trilha.mjs
 */
import { chromium } from 'playwright-core';
import { mkdirSync } from 'node:fs';

const URL = process.env.URL ?? 'http://localhost:4173/';
const OUT = process.env.OUT ?? 'screenshots/trilha';
mkdirSync(OUT, { recursive: true });
const browser = await chromium.launch({ executablePath: process.env.CHROME ?? '/usr/bin/google-chrome', args: ['--no-sandbox', '--autoplay-policy=no-user-gesture-required'] });
const errors = [];
const W = Number(process.env.W ?? 1280), H = Number(process.env.H ?? 720);
const page = await browser.newPage({ viewport: { width: W, height: H }, locale: 'pt-BR' });
page.on('console', (m) => m.type() === 'error' && !/firebase|googleapis|ERR_/i.test(m.text()) && errors.push(m.text()));
page.on('pageerror', (e) => errors.push(String(e)));
await page.goto(URL);
await page.waitForFunction(() => window.__game?.scene.isActive('Trail'), null, { timeout: 15000 });
const shot = (n) => page.screenshot({ path: `${OUT}/${n}.png` });
const sleep = (ms) => page.waitForTimeout(ms);
/** Clica em coordenadas LÓGICAS do jogo (converte para a tela, que pode estar reduzida no celular). */
async function tap(x, y) {
  const m = await page.evaluate(() => { const g = window.__game; const r = g.canvas.getBoundingClientRect(); return { l: r.left, t: r.top, sx: r.width / g.scale.gameSize.width, sy: r.height / g.scale.gameSize.height }; });
  await page.mouse.click(m.l + x * m.sx, m.t + y * m.sy);
}
const scene = () => page.evaluate(() => { const s = window.__game.scene.getScene('Trail'); return { n: s.phase.n, page: s.page, goal: s.goalDone, quiz: s.quizDone }; });

/** Clica no botão (NeonButton) de rótulo `text` da cena de trilha (o último visível, que é o mais novo). */
async function clickBtn(text) {
  const r = await page.evaluate((txt) => {
    const s = window.__game.scene.getScene('Trail');
    const all = s.children.list.flatMap((o) => (o.list ? [o, ...o.list] : [o]));
    const b = all.filter((o) => typeof o.rect === 'function' && o.label?.text === txt && o.visible !== false && o.active).pop();
    return b ? b.rect() : null;
  }, text);
  if (!r) throw new Error('botão não encontrado: ' + text);
  await tap(r.x + r.w / 2, r.y + r.h / 2);
  await sleep(120);
}
/** Toca num StepSlider (por rótulo) na posição `ratio` (0..1). */
async function slide(label, ratio) {
  const p = await page.evaluate(([lab, rt]) => {
    const s = window.__game.scene.getScene('Trail');
    const all = s.children.list.flatMap((o) => (o.list ? [o, ...o.list] : [o]));
    const sl = all.find((o) => o.values && o.boxW && o.list?.some((c) => c.text === lab));
    return sl ? { x: sl.x + rt * sl.boxW, y: sl.y + 54 } : null;
  }, [label, ratio]);
  if (!p) throw new Error('controle não encontrado: ' + label);
  await tap(p.x, p.y);
  await sleep(150);
}
/** Espera o treino do brinquedo terminar (o botão TREINAR volta a ficar ativo). */
const waitTrained = () => page.waitForFunction(() => {
  const s = window.__game.scene.getScene('Trail');
  const all = s.children.list.flatMap((o) => (o.list ? [o, ...o.list] : [o]));
  const b = all.find((o) => typeof o.rect === 'function' && o.label?.text === 'TREINAR');
  return !!b && b.enabled === true;
}, null, { timeout: 90000 });
const waitGoal = () => page.waitForFunction(() => window.__game.scene.getScene('Trail').goalDone, null, { timeout: 90000 });

const drivers = {
  1: async () => { for (let i = 0; i < 3; i++) await clickBtn('MOSTRAR EXEMPLO'); await sleep(300); await shot('1b-exemplos'); await clickBtn('buraco B'); },
  2: async () => { for (let i = 0; i < 4; i++) { await clickBtn('TROCAR PEÇA'); if (i === 1) await shot('2b-sensores'); } },
  3: async () => { await slide('PESO', 0.75); await slide('VIÉS', 0.25); await shot('3b-neuronio'); },
  4: async () => { await clickBtn('SIGMOIDE'); await sleep(200); await shot('4b-ativacao'); await clickBtn('RELU'); },
  5: async () => { await clickBtn('1'); await clickBtn('TREINAR'); await waitTrained(); await shot('5b-um-neuronio'); await clickBtn('2'); await clickBtn('TREINAR'); },
  6: async () => { await slide('TAXA DE APRENDIZADO', 0.0); await clickBtn('TREINAR'); await waitTrained(); await shot('6b-passo-curto'); await slide('TAXA DE APRENDIZADO', 0.5); await clickBtn('TREINAR'); },
  7: async () => {
    await clickBtn('ESTUDAR');
    await page.waitForFunction(() => window.__game.scene.getScene('Trail').children.list.flatMap((o) => (o.list ? [o, ...o.list] : [o])).some((o) => o.values && o.boxW && o.visible), null, { timeout: 90000 });
    await sleep(300); await shot('7b-overfit');
    await slide('PARAR NA ÉPOCA', 0.15);
  },
  8: async () => { await clickBtn('+ CAMADA'); await clickBtn('+ CAMADA'); await shot('8b-deep'); },
};

for (let n = 1; n <= 8; n++) {
  const st = await scene();
  if (st.n !== n) throw new Error(`esperava a fase ${n}, está na ${st.n}`);
  await sleep(500); await shot(`${n}a-fase`);
  await drivers[n]();
  await waitGoal();
  await sleep(300);
  // dicas -> teste
  await clickBtn('PRÓXIMA ▶'); await clickBtn('PRÓXIMA ▶');
  await clickBtn('BORA PRO TESTE ▶');
  await sleep(400);
  const idx = await page.evaluate(() => window.__game.scene.getScene('Trail').phase.correct);
  // erra de propósito uma vez (a alternativa errada fica desligada) e depois acerta
  const kind = await page.evaluate(() => window.__game.scene.getScene('Trail').phase.kind);
  const wrong = idx === 0 ? 1 : 0;
  const rects = await page.evaluate(() => {
    const s = window.__game.scene.getScene('Trail');
    return s.left.list.filter((o) => typeof o.rect === 'function').map((o) => o.rect());
  });
  const expected = kind === 'tf' ? 2 : 3;
  if (rects.length !== expected) throw new Error(`o teste (${kind}) deveria ter ${expected} alternativas, tem ${rects.length}`);
  // O recado de erro/acerto nunca pode ficar por trás dos botões de navegação da esquerda.
  const overlap = async (label) => {
    const o = await page.evaluate(() => {
      const s = window.__game.scene.getScene('Trail');
      const texts = s.left.list.filter((c) => c.type === 'Text' && /^[✓✗]/.test(c.text));
      const btns = s.left.scene.children.list.filter((c) => typeof c.rect === 'function' && c.visible !== false && /VOLTAR|PRÓXIMA|BORA/.test(c.label?.text ?? ''));
      return texts.some((t) => btns.some((b) => { const r = b.rect(); return t.y + t.height > r.y && t.y < r.y + r.h && t.x < r.x + r.w && t.x + t.width > r.x; }));
    });
    if (o) throw new Error('recado do teste sobreposto ao botão (' + label + ') na fase ' + n);
  };
  await tap(rects[wrong].x + rects[wrong].w / 2, rects[wrong].y + rects[wrong].h / 2); await sleep(300);
  if ((await scene()).quiz) throw new Error('resposta errada concluiu a fase ' + n);
  await shot(`${n}c-teste-errado`); await overlap('errado');
  await tap(rects[idx].x + rects[idx].w / 2, rects[idx].y + rects[idx].h / 2); await sleep(400);
  await shot(`${n}c-teste-certo`); await overlap('certo');
  if (!(await scene()).quiz) throw new Error('resposta certa não concluiu a fase ' + n);
  const tip = await page.evaluate((k) => window.__neuro.state.hasTip(k), `trail_${n}`);
  if (!tip) throw new Error('fase não ficou salva: ' + n);
  await clickBtn(n === 8 ? 'CONCLUIR ▶' : 'PRÓXIMA PARADA ▶');
  if (n < 8) await page.waitForFunction((k) => window.__game.scene.getScene('Trail').phase.n === k && window.__game.scene.isActive('Trail'), n + 1, { timeout: 10000 });
  console.log(`fase ${n} ok`);
}
await sleep(600); await shot('9-final');
await clickBtn('IR PRO BERÇÁRIO ▶');
await page.waitForFunction(() => window.__game.scene.isActive('Design') && window.__neuro.state.tourActive, null, { timeout: 15000 });
console.log('trilha concluída, tour curto aberto no Berçário');
await browser.close();
if (errors.length) { console.error('ERROS NO CONSOLE:\n' + errors.join('\n')); process.exit(1); }
console.log('OK');
