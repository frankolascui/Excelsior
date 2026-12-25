// Arena: Daimon, título y reliquia; retar a tu Reflejo, lanzar golpes hasta la tríada, eco, ganar y ver las órdenes en Hoy y Misiones.
// Uso: npm run build:single && node e2e/arena.mjs [carpeta de capturas]
import { chromium } from 'playwright';
import { pathToFileURL } from 'node:url';
import path from 'node:path';
import { readFileSync } from 'node:fs';
const url = pathToFileURL(path.resolve('dist-single/index.html')).href;
const out = process.argv[2] ?? 'e2e';
const NOW = new Date('2026-12-24T11:00:00').getTime(); const DAY = 86_400_000;
const day = (t) => { const d = new Date(t); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };
const at = (t, i, h) => { const d = new Date(t); d.setHours(h, (i * 17) % 60, 0, 0); return d.getTime(); };
const past = Array.from({ length: 30 }, (_, i) => NOW - (i + 1) * DAY);
const habits = ['Leer', 'Entrenar', 'Dormir a las 22:00'].map((name, i) => ({ id: `h${i}`, name, frequency: 'daily', createdAt: NOW - 40 * DAY, rewards: { sabiduria: 1 } }));
const state = { version: 6, profile: { name: 'Nico', createdAt: NOW - 40 * DAY },
  quests: [{ id: 'q1', title: 'Terminar el informe', type: 'main', impact: 'alto', createdAt: NOW - 3 * DAY, completedAt: null }, ...past.map((t, i) => ({ id: `d${i}`, title: `Tarea ${i}`, type: 'main', impact: 'medio', createdAt: t - DAY, completedAt: t }))],
  habits, events: [], habitCompletions: past.flatMap((t, i) => habits.slice(0, 1 + (i % 3)).map((h) => ({ id: `c${i}${h.id}`, habitId: h.id, day: day(t), at: at(t, i, 8 + 6 * habits.indexOf(h)) }))),
  sessions: past.flatMap((t, i) => [[9, 25 + (i % 4) * 15], [17, 30 + (i % 3) * 20]].map(([h, minutes]) => ({ id: `s${i}${h}`, startedAt: at(t, i, h) - 3_000_000, endedAt: at(t, i, h), minutes, questId: null, label: h === 9 ? 'Matemáticas' : 'Programar' }))),
  activeTimer: null, kingdoms: [], goals: [], rewards: [], purchases: [],
  bosses: [
    { id: 'b0', name: 'La Hidra de Lerna', templateId: 'hidra', icon: 'hydra', source: 'xp', hp: 10, reward: 20, createdAt: NOW - 10 * DAY, deadline: NOW - 5 * DAY, rules: 2 },
    { id: 'b1', name: 'Medusa', templateId: 'medusa', icon: 'medusa', source: 'xp', hp: 400, reward: 40, createdAt: NOW - DAY, deadline: NOW + 5 * DAY, rules: 3, moves: ['foco', 'habitos'] },
  ],
  xp: [{ id: 'x', at: NOW - 35 * DAY, amount: 3000, source: 'quest', sourceId: 'old', label: 'Antes', attributes: {} }, ...past.map((t, i) => ({ id: `x${i}`, at: at(t, i, 13), amount: 40, source: 'quest', sourceId: `d${i}`, label: 'Tarea', attributes: {} }))],
  tours: ['intro', 'reinos', 'arena', 'gremios', 'v3'], newsSeen: readFileSync('src/version.ts', 'utf8').match(/APP_VERSION = '([^']+)'/)[1], ascended: [] };
const b = await chromium.launch();
const errs = [];
const check = (cond, msg) => { if (!cond) { console.error('FALLO:', msg); process.exitCode = 1; } else console.log('ok:', msg); };
await Promise.all(['dark', 'light'].flatMap((theme) => [['pc', { width: 1440, height: 900 }], ['movil', { width: 390, height: 844 }]].map(async ([name, vp]) => {
  const tag = `${name}-${theme}`;
  const p = await (await b.newContext({ viewport: vp, deviceScaleFactor: 1, colorScheme: theme })).newPage();
  p.on('pageerror', (e) => errs.push(e.message));
  await p.clock.install({ time: NOW });
  const load = async (st) => { await p.evaluate(([s, th]) => { localStorage.setItem('excelsior:v1', s); localStorage.setItem('excelsior:guest', '1'); localStorage.setItem('excelsior:mode', th); }, [JSON.stringify(st), theme]); await p.reload(); await p.clock.runFor(1500); };
  const read = () => p.evaluate(() => JSON.parse(localStorage.getItem('excelsior:v1')));
  const shot = async (n, sel) => { await p.waitForTimeout(500); await p.clock.runFor(1200); await (sel ? p.locator(sel) : p).screenshot({ path: `${out}/arena-${tag}-${n}.png`, ...(sel ? {} : { fullPage: name === 'movil' }) });
    check(await p.evaluate(() => document.documentElement.scrollWidth - innerWidth) <= 0, `${tag}: ${n} sin scroll lateral`); };
  const tabTo = async (t) => { await p.getByRole('tab', { name: t }).click(); await p.clock.runFor(600); };
  await p.goto(url); await load(state);
  await p.evaluate(() => { location.hash = '#arena'; }); await p.clock.runFor(4000);
  await shot('1-reto');
  await tabTo('Equipo');
  await p.getByRole('button', { name: 'Cambiar el nombre' }).click(); await p.getByLabel('Nombre de tu Daimon').fill('Sun'); await p.getByRole('button', { name: 'Guardar' }).click();
  await p.locator('.title-card:not(.locked)').first().click(); await p.locator('.relic:not(.locked)').first().click(); await p.clock.runFor(3500);
  await shot('2-equipo');
  let s = await read();
  check(s.pets?.[0]?.name === 'Sun' && s.title && s.loadout?.relic === 'hidra', `${tag}: guarda Daimon, título y reliquia`);
  await tabTo('Duelo');
  await p.getByRole('button', { name: 'Luchar' }).click(); await p.clock.runFor(300);
  await p.waitForTimeout(2300); await p.screenshot({ path: `${out}/arena-${tag}-0-entrada.png` });
  check(await p.locator('.duel-intro-cine').isVisible(), `${tag}: sale la entrada del duelo`);
  await p.keyboard.press('Escape'); await p.clock.runFor(500);
  check(await p.locator('.duel-intro-cine').count() === 0, `${tag}: la entrada se salta`);
  // Lo hecho hoy: 90 min de foco, dos misiones y un hábito → tres montones de golpes.
  s = await read(); const t0 = NOW - 60_000;
  s.sessions.push({ id: 'hoy1', startedAt: t0, endedAt: t0, minutes: 90, questId: null, label: 'Matemáticas' });
  s.xp.push({ id: 'hm1', at: t0, amount: 50, source: 'quest', sourceId: 'q1', label: 'Terminar el informe', attributes: {} }, { id: 'hm2', at: t0, amount: 20, source: 'quest', sourceId: 'q2', label: 'Llamar al dentista', attributes: {} });
  s.habitCompletions.push({ id: 'hh1', habitId: 'h0', day: day(NOW), at: t0 });
  await load(s); await p.evaluate(() => { location.hash = '#arena'; }); await p.clock.runFor(9000);
  await shot('3-duelo');
  const hit = async (n) => { await p.getByRole('button', { name: n }).first().click(); await p.clock.runFor(30); };
  await hit(/^Tajo de/); await p.clock.runFor(1500); await hit(/^Escudo de/); await p.clock.runFor(1500);
  check(await p.locator('.move.triad').count() === 1, `${tag}: avisa de la tríada`);
  await shot('3b-triada');
  await hit(/^Lanza de/); await p.waitForTimeout(520); await p.screenshot({ path: `${out}/arena-${tag}-3c-golpe.png` }); await p.clock.runFor(1500);
  await hit(/Eco/); await p.clock.runFor(4000);
  s = await read();
  const d = s.duels[0];
  check(d.relic === 'hidra' && d.plays.length === 4, `${tag}: el duelo guarda el equipo y los 4 golpes (${d.plays?.length})`);
  await shot('3d-despues');
  await tabTo('Bosses'); await shot('4-bosses');
  await p.evaluate(() => { location.hash = '#hoy'; }); await p.clock.runFor(800); await shot('5-hoy');
  check(await p.locator('.arena-order').count() === 1, `${tag}: Hoy enseña una orden`);
  await p.evaluate(() => { location.hash = '#misiones'; }); await p.clock.runFor(800); await shot('6-misiones', '.arena-orders');
  await p.evaluate(() => { location.hash = '#personaje'; }); await p.clock.runFor(800); await shot('7-camino', '.hero-path');
  // Una misión enorme le deja sin vida: victoria.
  s.xp.push({ id: 'wx', at: NOW, amount: 900, source: 'quest', sourceId: 'q1', label: 'Final', attributes: {} });
  await load(s); await p.evaluate(() => { location.hash = '#arena'; }); await p.clock.runFor(3000);
  await p.getByRole('button', { name: 'Reclamar botín' }).click(); await p.clock.runFor(5000);
  await hit(/^Tajo de/); await p.clock.runFor(2000); await p.waitForTimeout(3000);
  check(await p.getByRole('dialog').getByText('¡Victoria!').isVisible(), `${tag}: sale la victoria`);
  await shot('8-victoria', '.app');
  await p.context().close();
})));
check(errs.length === 0, `sin errores ${errs.join(' | ')}`);
await b.close();
