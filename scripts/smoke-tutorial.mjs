/**
 * Teste de fumaça do TUTORIAL do Berçário (balão que não trava a tela).
 * Reproduz o bug relatado: ligar 2 neurônios a 2 sensores gasta todas as moedas e o jogador
 * não consegue ligar o neurônio ao buraco. O balão precisa avisar, apontar a borracha e a
 * tela precisa continuar clicável para o jogador apagar e seguir.
 *
 * Uso: npm run build && npx vite preview --port 4173 &  node scripts/smoke-tutorial.mjs
 */
import { chromium } from 'playwright-core';

const URL = process.env.URL ?? 'http://localhost:4173/';
const browser = await chromium.launch({ executablePath: process.env.CHROME ?? '/usr/bin/google-chrome', args: ['--no-sandbox', '--autoplay-policy=no-user-gesture-required'] });
const errors = [];
const page = await browser.newPage({ viewport: { width: 1280, height: 720 }, locale: 'pt-BR' });
page.on('console', (m) => m.type() === 'error' && !/firebase|googleapis|ERR_/i.test(m.text()) && errors.push(m.text()));
page.on('pageerror', (e) => errors.push(String(e)));
await page.goto(URL);
await page.waitForFunction(() => window.__game?.scene.isActive('Trail'), null, { timeout: 15000 });
const sleep = (ms) => page.waitForTimeout(ms);
const fail = (m) => { throw new Error(m); };
// Pula a trilha e abre o tutorial do Berçário.
await page.evaluate(() => { const st = window.__neuro.state; st.markTip('trail_seen'); st.startTour(); window.__game.scene.getScene('Trail').go('Design', { missionId: 'bercario' }); });
await page.waitForFunction(() => window.__game.scene.isActive('Design') && window.__game.scene.getScene('Design').data.get('tourOk'), null, { timeout: 15000 });
const tap = async (x, y) => {
  const m = await page.evaluate(() => { const g = window.__game; const r = g.canvas.getBoundingClientRect(); return { l: r.left, t: r.top, sx: r.width / g.scale.gameSize.width, sy: r.height / g.scale.gameSize.height }; });
  await page.mouse.click(m.l + x * m.sx, m.t + y * m.sy);
};
const D = (fn, arg) => page.evaluate(`(() => { const s = window.__game.scene.getScene('Design'); return (${fn.toString()})(s, ${JSON.stringify(arg ?? null)}); })()`);
const step = () => page.evaluate(() => window.__neuro.state.tourStep);
const balloonText = () => D((s) => { const out = []; const walk = (o) => { if (o.type === 'Text') out.push(o.text); (o.list ?? []).forEach(walk); }; s.children.list.forEach(walk); return out.join(' | '); });
const next = async () => { const ok = await D((s) => s.data.get('tourOk')); await tap(ok.x, ok.y); await sleep(500); };

// 1) passos informativos: ENTENDI avança
await next(); await next(); // missão, sensores
if ((await step()) !== 2) fail('deveria estar no passo 2 (ferramenta neurônio), está no ' + (await step()));
// 2) NÃO trava: tocar no sensor (fora do alvo do passo) explica o que ele é
const cantos = await D((s) => s.view.posOf('cantos'));
await tap(cantos.x, cantos.y); await sleep(300);
let txt = await balloonText();
if (!/"cantos": o sensor que conta/.test(txt)) fail('o balão não explicou o sensor: ' + txt.slice(-700));
// 3) tocar numa ferramenta fora do alvo explica o que ela faz
const eraserRect = await D((s) => s.toolButtons.eraser.rect());
await tap(eraserRect.x + eraserRect.w / 2, eraserRect.y + eraserRect.h / 2); await sleep(400);
txt = await balloonText();
if (!/BORRACHA: toque num cabo/.test(txt)) fail('o balão não explicou a borracha: ' + txt.slice(0, 300));
// 4) segue o roteiro: pega o neurônio e coloca 2 neurônios (o 2º gera aviso)
const nBtn = await D((s) => s.toolButtons.neuron.rect()); await tap(nBtn.x + nBtn.w / 2, nBtn.y + nBtn.h / 2); await sleep(300);
let h = await D((s) => s.view.posOf('h0_0')); await tap(h.x, h.y); await sleep(500);
const h1 = await D((s) => s.view.posOf('h0_1')); await tap(h1.x, h1.y); await sleep(400);
txt = await balloonText();
if (!/um neurônio só já resolve/.test(txt)) fail('sem aviso do 2º neurônio: ' + txt.slice(0, 300));
// 5) liga 2 sensores aos 2 neurônios até acabar as moedas
await page.evaluate(() => { const s = window.__game.scene.getScene('Design'); s.events.emit('tour:tool_cable'); });
await sleep(300);
const drag = async (a, b) => {
  const pa = await D((s, id) => s.view.posOf(id), a), pb = await D((s, id) => s.view.posOf(id), b);
  await tap(pa.x, pa.y); await tap(pb.x, pb.y); await sleep(250);
  if (process.env.DEBUG) console.log(a, '→', b, JSON.stringify(await D((s) => ({ l: s.board.links.length, h: s.board.hidden[0], c: s.cost(), armed: s.armed, tool: s.tool }))));
};
const cbtn = await D((s) => s.toolButtons.cable.rect()); await tap(cbtn.x + cbtn.w / 2, cbtn.y + cbtn.h / 2); await sleep(300);
for (const [a, b] of [['cantos', 'h0_0'], ['grande', 'h0_1'], ['cor', 'h0_0'], ['cantos', 'h0_1'], ['h0_0', 'buraco_b'], ['h0_1', 'buraco_b']]) await drag(a, b);
await sleep(400);
const links = await D((s) => s.board.links.length);
console.log('estado:', JSON.stringify(await D((s) => ({ links: s.board.links, hidden: s.board.hidden, cost: s.cost(), ceiling: s.ceiling, tool: s.tool }))));
txt = await balloonText();
console.log('cabos feitos:', links, '| aviso de moedas no balão:', /Acabaram as moedas/.test(txt));
if (!/Acabaram as moedas/.test(txt) && !/não ajuda a separar/.test(txt)) fail('o balão não avisou sobre as moedas/sensor: ' + txt.slice(0, 400));
// 6) a tela continua clicável: usa a borracha para apagar o neurônio sobrando e segue
const er = await D((s) => s.toolButtons.eraser.rect()); await tap(er.x + er.w / 2, er.y + er.h / 2); await sleep(200);
const before = await D((s) => s.board.hidden.flat().filter(Boolean).length);
const p1 = await D((s) => s.view.posOf('h0_1')); await tap(p1.x, p1.y); await sleep(300);
const after = await D((s) => s.board.hidden.flat().filter(Boolean).length);
if (after !== before - 1) fail(`a borracha não apagou o neurônio (${before} → ${after})`);
// 7) o botão PULAR PASSO sempre existe nos passos com ação
txt = await balloonText();
if (!/PULAR PASSO|ENTENDI/.test(txt)) fail('sem botão para avançar o passo');
await browser.close();
if (errors.length) { console.error('ERROS NO CONSOLE:\n' + errors.join('\n')); process.exit(1); }
console.log('OK');
