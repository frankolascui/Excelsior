// Arena: elegir huevo, retar a tu Reflejo, cargar un golpe, ganar el asalto y ver las órdenes en Hoy y Misiones.
// Uso: npm run build:single && node e2e/arena.mjs [carpeta de capturas]
import { chromium } from 'playwright';
import { pathToFileURL } from 'node:url';
import path from 'node:path';
import { readFileSync } from 'node:fs';
const url = pathToFileURL(path.resolve('dist-single/index.html')).href;
const out = process.argv[2] ?? 'e2e';
const NOW = new Date('2026-12-24T11:00:00').getTime(); const DAY = 86_400_000;
const day = (t) => { const d = new Date(t); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };
const past = Array.from({ length: 30 }, (_, i) => NOW - (i + 1) * DAY);
const habits = ['Leer', 'Entrenar', 'Dormir a las 22:00'].map((name, i) => ({ id: `h${i}`, name, frequency: 'daily', createdAt: NOW - 40 * DAY, rewards: { sabiduria: 1 } }));
const state = { version: 6, profile: { name: 'Nico', createdAt: NOW - 40 * DAY },
  quests: [{ id: 'q1', title: 'Terminar el informe', type: 'main', impact: 'alto', createdAt: NOW - 3 * DAY, completedAt: null }, ...past.map((t, i) => ({ id: `d${i}`, title: `Tarea ${i}`, type: 'main', impact: 'medio', createdAt: t - DAY, completedAt: t }))],
  habits, events: [], habitCompletions: past.flatMap((t, i) => habits.slice(0, 1 + (i % 3)).map((h) => ({ id: `c${i}${h.id}`, habitId: h.id, day: day(t), at: t }))),
  sessions: past.map((t, i) => ({ id: `s${i}`, startedAt: t - 3_000_000, endedAt: t, minutes: 25 + (i % 4) * 25, questId: null })),
  activeTimer: null, kingdoms: [], goals: [], rewards: [], purchases: [],
  bosses: [
    { id: 'b0', name: 'La Hidra de Lerna', templateId: 'hidra', icon: 'hydra', source: 'xp', hp: 10, reward: 20, createdAt: NOW - 10 * DAY, deadline: NOW - 5 * DAY, rules: 2 },
    { id: 'b1', name: 'Medusa', templateId: 'medusa', icon: 'medusa', source: 'xp', hp: 400, reward: 40, createdAt: NOW - DAY, deadline: NOW + 5 * DAY, rules: 3, moves: ['foco', 'habitos'] },
  ],
  xp: [{ id: 'x', at: NOW - 35 * DAY, amount: 3000, source: 'quest', sourceId: 'old', label: 'Antes', attributes: {} }, ...past.map((t, i) => ({ id: `x${i}`, at: t, amount: 40, source: 'quest', sourceId: `d${i}`, label: 'Tarea', attributes: {} }))],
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
  await p.getByRole('button', { name: 'Elegir Búho de Atenea' }).click();
  await p.locator('.title-card:not(.locked)').first().click(); await p.locator('.relic:not(.locked)').first().click(); await p.clock.runFor(3500);
  await shot('2-equipo');
  let s = await read();
  check(s.pets?.[0]?.id === 'buho' && s.title && s.loadout?.relic === 'hidra', `${tag}: guarda mascota, título y reliquia`);
  await tabTo('Duelo');
  await p.getByRole('button', { name: 'Luchar' }).click(); await p.clock.runFor(300);
  await p.waitForTimeout(3400); await p.screenshot({ path: `${out}/arena-${tag}-0-entrada.png` });
  check(await p.locator('.duel-intro-cine').isVisible(), `${tag}: sale la entrada del duelo`);
  await p.keyboard.press('Escape'); await p.clock.runFor(500);
  check(await p.locator('.duel-intro-cine').count() === 0, `${tag}: la entrada se salta`);
  await p.getByRole('button', { name: 'Cargar golpe' }).first().click(); await p.clock.runFor(4000);
  await shot('3-duelo');
  s = await read();
  const d = s.duels[0];
  check(d.relic === 'hidra' && d.bets?.[0]?.stat === 'foco', `${tag}: el duelo empieza con el equipo y el golpe cargado`);
  await tabTo('Bosses'); await shot('4-bosses');
  await p.evaluate(() => { location.hash = '#hoy'; }); await p.clock.runFor(800); await shot('5-hoy');
  check(await p.locator('.arena-order').count() === 1, `${tag}: Hoy enseña una orden`);
  await p.evaluate(() => { location.hash = '#misiones'; }); await p.clock.runFor(800); await shot('6-misiones', '.arena-orders');
  await p.evaluate(() => { location.hash = '#personaje'; }); await p.clock.runFor(800); await shot('7-camino', '.hero-path');
  // Supera las tres marcas: el asalto se gana con golpe crítico.
  s.sessions.push({ id: 'win', startedAt: NOW, endedAt: NOW + 60_000, minutes: 240, questId: null });
  s.xp.push({ id: 'wx', at: NOW + 60_000, amount: 200, source: 'quest', sourceId: 'q1', label: 'x', attributes: {} });
  await load(s); await p.evaluate(() => { location.hash = '#arena'; }); await p.clock.runFor(3000);
  await p.getByRole('button', { name: 'Reclamar botín' }).click(); await p.clock.runFor(3000);
  check(await p.getByRole('dialog').getByText('¡Golpe crítico!').isVisible(), `${tag}: sale el golpe crítico`);
  await shot('8-critico', '.app');
  await p.context().close();
})));
check(errs.length === 0, `sin errores ${errs.join(' | ')}`);
await b.close();
