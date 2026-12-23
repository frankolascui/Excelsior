// «Ajustar hoy»: atrasar, pasar a mañana, quitar y deshacer bloques; desde Hoy y desde Deep Work.
// Uso: npm run build:single && node e2e/adjust-today.mjs [carpeta de capturas]
import { chromium } from 'playwright';
import { pathToFileURL } from 'node:url';
import { readFileSync } from 'node:fs';
import path from 'node:path';

const url = pathToFileURL(path.resolve('dist-single/index.html')).href;
const out = process.argv[2];
const browser = await chromium.launch();
const errors = [];
const check = (cond, msg) => { if (!cond) { console.error('FALLO:', msg); process.exitCode = 1; } else console.log('ok:', msg); };
const NOW = new Date('2026-11-09T12:00:00').getTime();
const DAY = 86_400_000;
const ev = (id, title, time, end, extra = {}) => ({ id, title, day: '2026-11-09', time, end, kind: 'bloque', createdAt: NOW - DAY, ...extra });
const state = {
  version: 5, profile: { name: 'Nicolas', createdAt: NOW - 40 * DAY },
  quests: [], habits: [], habitCompletions: [], sessions: [], activeTimer: null, kingdoms: [], goals: [], rewards: [], purchases: [], bosses: [],
  events: [ev('a', 'Estudiar Física', '11:30', '12:30'), ev('b', 'Mates', '17:00', '18:00', { repeat: 'daily' }), ev('c', 'Inglés', '19:00', '19:30')],
  xp: [1, 2, 3, 4].map((d) => ({ id: `x${d}`, at: NOW - d * DAY, amount: 60, source: 'quest', sourceId: `old${d}`, label: 'Antes' })),
  tours: ['intro', 'reinos', 'arena', 'gremios', 'v3'], newsSeen: readFileSync('src/version.ts', 'utf8').match(/APP_VERSION = '([^']+)'/)[1], balance: 2, ascended: [],
};

for (const [name, viewport, mode] of [['pc', { width: 1440, height: 900 }, 'dark'], ['movil', { width: 390, height: 844 }, 'light']]) {
  const ctx = await browser.newContext({ viewport });
  const page = await ctx.newPage();
  page.on('pageerror', (e) => errors.push(e.message));
  await page.clock.install({ time: NOW });
  await page.goto(url);
  await page.evaluate(([st, m]) => { localStorage.setItem('excelsior:v1', st); localStorage.setItem('excelsior:guest', '1'); localStorage.setItem('excelsior:mode', m); }, [JSON.stringify(state), mode]);
  await page.reload();
  await page.waitForSelector('[data-testid="on-time"]');
  const shot = async (s) => { if (out) { await page.waitForTimeout(600); await page.screenshot({ path: `${out}/${name}-${s}.png` }); } };
  const times = () => page.$$eval('.adjust-list li p b', (els) => els.map((e) => e.textContent));
  await shot('1-hoy');
  await page.click('[data-testid="on-time"] button:has-text("Ajustar hoy")');
  check((await times()).join() === '11:30,17:00,19:00', `${name}: lista los pendientes`);
  await shot('2-ajustar');
  await page.click('button[aria-label="Atrasar Mates 30 minutos"]');
  check((await times()).join() === '11:30,17:30,19:00', `${name}: atrasa solo ese bloque`);
  await page.click('.adjust-undo button');
  check((await times()).join() === '11:30,17:00,19:00', `${name}: deshacer`);
  await page.click('button:has-text("Atrasar todo 30 min")');
  check((await times()).join() === '12:30,17:30,19:30', `${name}: atrasa todo (${await times()})`);
  await page.locator('.adjust-list li', { hasText: 'Inglés' }).locator('button:has-text("Mañana")').click();
  await page.locator('.adjust-list li', { hasText: 'Mates' }).locator('button:has-text("Quitar")').click();
  check((await times()).join() === '12:30', `${name}: mañana y quitar`);
  // tocar un bloque en el día por horas abre su ficha; Escape cierra solo la ficha
  await page.locator('.adjust [class*="tg-"]').getByText('Estudiar Física').first().click();
  await page.waitForTimeout(300);
  check((await page.$$('.sheet-bg')).length === 2, `${name}: la ficha del bloque se abre encima`);
  await shot('3-ficha');
  await page.keyboard.press('Escape');
  await page.waitForTimeout(300);
  check((await page.$$('.sheet-bg')).length === 1, `${name}: Escape cierra solo la ficha`);
  await page.click('.sheet-bg .sheet-x');
  // Deep Work: el mismo panel, y en la sesión en marcha se puede ajustar
  await page.click('.nav-item:has-text("Deep Work")');
  await page.waitForSelector('[data-testid="on-time"]');
  await shot('4-deepwork');
  await page.click('[data-testid="on-time"] button:has-text("Ajustar hoy")');
  await page.click('.adjust-actions button:has-text("Empezar")');
  await page.waitForSelector('.focus-screen');
  check(await page.getByText('Estudiar Física').count() > 0, `${name}: la sesión lleva el nombre del bloque`);
  await shot('5-sesion');
  await page.click('button.adjust-open');
  check(await page.isVisible('[data-testid="adjust-today"]'), `${name}: ajustar durante la sesión`);
  const wide = await page.evaluate(() => document.documentElement.scrollWidth > innerWidth);
  check(!wide, `${name}: sin scroll horizontal`);
  await ctx.close();
}
check(errors.length === 0, `sin errores (${errors.join('; ')})`);
await browser.close();
