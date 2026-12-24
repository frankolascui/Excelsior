// Modo descanso: se activa desde Hoy, deja Hoy en calma, guarda la pausa y se puede terminar.
// Uso: npm run build:single && node e2e/rest.mjs [carpeta de capturas]
import { chromium } from 'playwright';
import { pathToFileURL } from 'node:url';
import path from 'node:path';
import { readFileSync } from 'node:fs';
const url = pathToFileURL(path.resolve('dist-single/index.html')).href;
const out = process.argv[2] ?? 'e2e';
const NOW = new Date('2026-12-24T11:00:00').getTime(); const DAY = 86_400_000;
const state = { version: 6, profile: { name: 'N', createdAt: NOW - 40 * DAY },
  quests: [{ id: 'q1', title: 'Terminar el informe', type: 'main', impact: 'alto', createdAt: NOW - 3 * DAY, completedAt: null }],
  habits: [{ id: 'h1', name: 'Leer 20 minutos', frequency: 'daily', createdAt: NOW - 30 * DAY, rewards: { sabiduria: 1 } }],
  events: [{ id: 'e1', title: 'Cena con la familia', kind: 'evento', day: '2026-12-24', time: '21:00' }],
  habitCompletions: [-3, -2, -1].map((n) => ({ id: `c${n}`, habitId: 'h1', day: `2026-12-${24 + n}`, at: NOW + n * DAY })),
  sessions: [], activeTimer: null, kingdoms: [], goals: [], rewards: [], purchases: [], bosses: [],
  xp: [{ id: 'x', at: NOW - DAY, amount: 3000, source: 'quest', sourceId: 'old', label: 'Antes', attributes: {} }],
  tours: ['intro', 'reinos', 'arena', 'gremios', 'v3'], newsSeen: readFileSync('src/version.ts', 'utf8').match(/APP_VERSION = '([^']+)'/)[1], ascended: [] };
const b = await chromium.launch();
const errs = [];
const check = (cond, msg) => { if (!cond) { console.error('FALLO:', msg); process.exitCode = 1; } else console.log('ok:', msg); };
for (const theme of ['dark', 'light']) for (const [name, vp] of [['pc', { width: 1440, height: 900 }], ['movil', { width: 390, height: 844 }]]) {
  const tag = `${name}-${theme}`;
  const p = await (await b.newContext({ viewport: vp, deviceScaleFactor: 1, colorScheme: theme })).newPage();
  p.on('pageerror', (e) => errs.push(e.message));
  await p.clock.install({ time: NOW });
  await p.goto(url);
  await p.evaluate(([st, th]) => { localStorage.setItem('excelsior:v1', st); localStorage.setItem('excelsior:guest', '1'); localStorage.setItem('excelsior:mode', th); }, [JSON.stringify(state), theme]);
  await p.reload();
  await p.clock.runFor(2000);
  await p.getByRole('button', { name: 'Descanso', exact: true }).click();
  await p.waitForTimeout(1500); await p.screenshot({ path: `${out}/descanso-${tag}-1.png` });
  await p.getByRole('button', { name: 'Empezar descanso' }).click();
  await p.clock.runFor(2000);
  const card = p.getByTestId('rest-card');
  check(await card.isVisible(), `${tag}: sale la tarjeta de descanso`);
  check(!(await p.locator('main').innerText()).includes('Terminar el informe'), `${tag}: sin misiones`);
  check((await p.locator('main').innerText()).includes('Cena con la familia'), `${tag}: conserva la agenda`);
  const overflow = await p.evaluate(() => document.documentElement.scrollWidth - innerWidth);
  check(overflow <= 0, `${tag}: sin scroll lateral`);
  await p.waitForTimeout(1500); await p.screenshot({ path: `${out}/descanso-${tag}-2.png` });
  const saved = await p.evaluate(() => JSON.parse(localStorage.getItem('excelsior:v1')).studyPauses);
  check(saved?.[0]?.all === true && saved[0].from === '2026-12-24', `${tag}: guarda el descanso`);
  await p.clock.setSystemTime(new Date('2026-12-24T23:30:00'));
  await p.clock.runFor(120_000);
  check(await p.getByTestId('dayclose-panel').count() === 0, `${tag}: el cierre del día no se abre solo`);
  await p.getByRole('button', { name: 'Terminar descanso' }).click();
  await p.clock.runFor(2000);
  check(!(await card.isVisible()) && (await p.locator('main').innerText()).includes('Terminar el informe'), `${tag}: vuelve el Hoy normal`);
  await p.context().close();
}
check(errs.length === 0, `sin errores ${errs.join(' | ')}`);
await b.close();
