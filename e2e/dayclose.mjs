// Cierre del día: se abre solo a las 22:00 (franja por defecto), marca hábito, pasa a mañana, guarda y no vuelve a abrirse.
// Uso: npm run build:single && node e2e/dayclose.mjs [carpeta de capturas]
import { chromium } from 'playwright';
import { pathToFileURL } from 'node:url';
import path from 'node:path';
import { readFileSync } from 'node:fs';
const url = pathToFileURL(path.resolve('dist-single/index.html')).href;
const out = process.argv[2] ?? 'e2e';
const NOW = new Date('2026-12-09T22:00:00').getTime(); const DAY = 86_400_000;
const state = { version: 6, profile: { name: 'N', createdAt: NOW - 40 * DAY },
  quests: [
    { id: 'q1', title: 'Terminar el informe', type: 'main', impact: 'alto', createdAt: NOW - 3 * DAY, completedAt: null },
    { id: 'q2', title: 'Llamar a mamá', type: 'daily', impact: 'medio', createdAt: NOW - 2 * DAY, completedAt: null },
  ],
  habits: [
    { id: 'h1', name: 'Leer 20 minutos', frequency: 'daily', createdAt: NOW - 30 * DAY, rewards: { sabiduria: 1 } },
    { id: 'h2', name: 'Meditar', frequency: 'daily', createdAt: NOW - 30 * DAY, rewards: { voluntad: 1 } },
  ],
  priorities: [{ day: '2026-12-09', ids: ['q1', 'q2'] }],
  events: [{ id: 'e1', title: 'Examen de mates', kind: 'examen', day: '2026-12-10', time: '09:00' }],
  habitCompletions: [], sessions: [], activeTimer: null, kingdoms: [], goals: [], rewards: [], purchases: [], bosses: [],
  xp: [{ id: 'x', at: NOW - 20 * DAY, amount: 3000, source: 'quest', sourceId: 'old', label: 'Antes', attributes: { voluntad: 2 } }],
  tours: ['intro', 'reinos', 'arena', 'gremios', 'v3'], newsSeen: readFileSync('src/version.ts', 'utf8').match(/APP_VERSION = '([^']+)'/)[1], ascended: [] };
const b = await chromium.launch();
const errs = [];
const check = (cond, msg) => { if (!cond) { console.error('FALLO:', msg); process.exitCode = 1; } else console.log('ok:', msg); };
for (const [name, vp] of [['pc', { width: 1440, height: 900 }], ['movil', { width: 390, height: 844 }]]) {
  const p = await (await b.newContext({ viewport: vp, deviceScaleFactor: 1 })).newPage();
  p.on('pageerror', (e) => errs.push(e.message));
  await p.clock.install({ time: NOW });
  await p.goto(url);
  await p.evaluate(([st]) => { localStorage.setItem('excelsior:v1', st); localStorage.setItem('excelsior:guest', '1'); }, [JSON.stringify(state)]);
  await p.reload();
  const panel = p.locator('[data-testid=dayclose-panel]');
  await p.clock.runFor(2000);
  check(await panel.isVisible(), `${name}: se abre solo a las 22:00 (franja por defecto)`);
  check(await panel.getByRole('button', { name: 'Ahora no' }).count() === 0, `${name}: abierto solo, sin salida`);
  await p.screenshot({ path: `${out}/dayclose-${name}-1.png` });
  await panel.getByRole('button', { name: /Marcar Leer/ }).click();
  await panel.getByRole('button', { name: '→ mañana' }).first().click();
  await panel.getByTestId('dayclose-next').click();
  check((await panel.getByTestId('dayclose-calendar').innerText()).includes('Examen de mates'), `${name}: enseña el calendario de mañana por horas`);
  check((await panel.innerText()).includes('Terminar el informe'), `${name}: lo pasado a mañana está en Las 3 de mañana`);
  await panel.locator('input[type=time]').first().fill('10:00');
  await panel.getByRole('button', { name: 'Bloque' }).first().click();
  check((await panel.innerText()).includes('10:00'), `${name}: crea el bloque en el calendario de mañana`);
  const ev = await p.evaluate(() => JSON.parse(localStorage.getItem('excelsior:v1')).events.find((e) => e.day === '2026-12-10' && e.tasks?.length));
  check(ev?.time === '10:00' && ev.tasks[0].id === 'q1', `${name}: el bloque lleva la misión`);
  const top = await p.evaluate(() => { const r = document.querySelector('[data-testid=dayclose-panel]').getBoundingClientRect(); return document.elementFromPoint(5, 5)?.closest('[data-testid=dayclose-panel]') !== null; });
  check(top, `${name}: tapa el resto de la app`);
  await p.screenshot({ path: `${out}/dayclose-${name}-2.png` });
  await panel.getByTestId('dayclose-next').click();
  await panel.locator('#dc-thanks').fill('Mi familia');
  await p.screenshot({ path: `${out}/dayclose-${name}-3.png` });
  await panel.getByTestId('dayclose-finish').click();
  const g = await p.evaluate(() => JSON.parse(localStorage.getItem('excelsior:v1')));
  const log = g.dayLogs?.find((l) => l.day === '2026-12-09');
  check(log?.closedAt && log.thanks === 'Mi familia', `${name}: guarda agradecimiento y cierre`);
  check(g.habitCompletions.some((c) => c.habitId === 'h1'), `${name}: marcó el hábito`);
  const lock = p.getByTestId('dayclose-lock');
  check(await lock.isVisible(), `${name}: cerrado el día, queda el reloj en grande`);
  await p.screenshot({ path: `${out}/dayclose-${name}-lock.png` });
  await p.getByTestId('dayclose-unlock').click();
  check(!(await lock.isVisible()), `${name}: el botón temporal vuelve a la app`);
  await p.clock.runFor(120_000);
  check(!(await panel.isVisible()), `${name}: no vuelve a abrirse`);
}
check(errs.length === 0, `sin errores de página ${errs.join(' | ')}`);
await b.close();
