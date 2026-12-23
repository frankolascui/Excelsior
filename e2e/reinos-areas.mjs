// Reinos por ámbitos y áreas (2026-12-23) contra un Supabase simulado: conversión de los reinos por camino, mapa, subreinos y cambiar de área.
// Build: VITE_SUPABASE_URL=https://fake.supabase.co VITE_SUPABASE_ANON_KEY=x npx vite build --mode single --outDir dist-cloud
// Uso: node e2e/reinos-areas.mjs [carpeta de capturas]
import { chromium } from 'playwright';
import { readFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';
import path from 'node:path';

const url = pathToFileURL(path.resolve('dist-cloud/index.html')).href;
const out = process.argv[2] ?? 'e2e';
const ME = '11111111-1111-1111-1111-111111111111';
const USER = { id: ME, email: 'a@test.com', aud: 'authenticated', role: 'authenticated', app_metadata: {}, user_metadata: {}, created_at: new Date().toISOString() };
const cors = { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*', 'access-control-allow-methods': '*', 'access-control-expose-headers': '*' };
const DAY = 86_400_000, now = Date.now();
const version = readFileSync('src/version.ts', 'utf8').match(/APP_VERSION = '([^']+)'/)[1];
const PATHS = [
  ['a', 'Sueño 22:00-7:00', 'salud', 4, 6], ['b', 'Volumen limpio', 'salud', 7, 8], ['c', 'PAU 11,5-12', 'inteligencia', 11, 14], ['d', 'Arrancar sin ganas', 'mente', 2, 6],
  ['e', 'La versión real', 'mente', 1, 6], ['f', 'Presencia', 'mente', 3, 6], ['g', 'Un amigo de verdad', 'relaciones', 1, 5], ['h', 'Terminar la app', 'proposito', 4, 7],
  ['i', 'Marca personal', 'proposito', 2, 6], ['j', '20 libros en 2027', 'hobbies', 3, 6],
];
const goals = PATHS.map(([id, title, areaId], i) => ({ id, title, areaId, path: true, status: i < 3 ? 'activa' : 'pausada', pinned: i < 3, createdAt: i }));
const steps = PATHS.flatMap(([g, , , done, n]) => Array.from({ length: n }, (_, i) => ({ id: `${g}${i}`, goalId: g, title: `Paso ${i + 1}`, order: i, done: i < done, doneAt: i < done ? now - (n - i) * DAY : undefined })));
// partida con el formato del 20-dic: un reino por camino; más un reino propio que no debe cambiar
const state = {
  version: 6, profile: { name: 'Prueba', createdAt: now - 30 * DAY }, habits: [], habitCompletions: [], sessions: [], activeTimer: null,
  kingdoms: [{ id: 'mio', name: 'Reino del Juego', createdAt: now - 9 * DAY }, { id: 'pz:c', name: 'PAU 11,5-12', createdAt: now - 9 * DAY, sss: { goalId: 'c' } }],
  quests: [
    { id: 'm1', title: 'Motor', type: 'daily', impact: 'medio', kingdomId: 'mio', createdAt: now - 9 * DAY, completedAt: now - 8 * DAY },
    ...[0, 1, 2].map((i) => ({ id: `pz:built:c${i}`, title: `Paso ${i + 1}`, type: 'daily', impact: 'medio', kingdomId: 'pz:c', createdAt: now - 8 * DAY, completedAt: now - 8 * DAY })),
  ],
  goals: [], rewards: [], purchases: [], bosses: [], xp: [{ id: 'old', at: now - 5 * DAY, amount: 6000, source: 'quest', sourceId: 'o', label: 'x', attributes: {} }],
  tours: ['intro', 'reinos', 'arena', 'gremios', 'v3'], newsSeen: version, newsLatest: version,
};
const errors = [];
const check = (cond, msg) => { if (!cond) { console.error('FALLO:', msg); process.exitCode = 1; } else console.log('ok:', msg); };
const browser = await chromium.launch();

async function run(name, viewport, mode) {
  const saved = { row: { user_id: ME, state, updated_at: new Date(now).toISOString() } };
  const ctx = await browser.newContext({ viewport, deviceScaleFactor: 1 });
  await ctx.addInitScript((m) => localStorage.setItem('excelsior:mode', m), mode);
  await ctx.route('https://fake.supabase.co/**', (route) => {
    const r = route.request(), u = new URL(r.url());
    if (r.method() === 'OPTIONS') return route.fulfill({ status: 204, headers: cors });
    const json = (body) => route.fulfill({ status: 200, headers: { ...cors, 'content-type': 'application/json' }, body: JSON.stringify(body) });
    const one = (r.headers().accept ?? '').includes('pgrst.object');
    if (u.pathname === '/auth/v1/otp') return json({});
    if (u.pathname === '/auth/v1/verify') return json({ access_token: 'at', token_type: 'bearer', expires_in: 3600, expires_at: Math.floor(Date.now() / 1000) + 3600, refresh_token: 'rt', user: USER });
    const table = u.pathname.replace('/rest/v1/', '');
    if (table === 'saves') {
      if (r.method() === 'GET') return json(one ? saved.row : [saved.row]);
      const b = r.postDataJSON();
      Object.assign(saved.row, Array.isArray(b) ? b[0] : b);
      return json([{ updated_at: saved.row.updated_at }]);
    }
    if (table === 'sss_plan') return json(one ? { goals, steps } : [{ goals, steps }]);
    return json(one ? null : []);
  });
  const p = await ctx.newPage();
  p.on('pageerror', (e) => errors.push(`${name}: ${e.message}`));
  await p.goto(url);
  await p.fill('#login-email', 'a@test.com');
  await p.click('text=Enviarme un código');
  await p.fill('#login-code', '123456');
  await p.click('button:has-text("Entrar")');
  await p.waitForSelector('text=¿Qué hago ahora?', { timeout: 8000 });
  await p.evaluate(() => { location.hash = 'reinos'; });
  const chip = (t) => p.locator('.kingdom-pick .chip-btn', { hasText: t });
  await chip('Cuerpo').waitFor({ timeout: 8000 });
  const chips = (await p.locator('.kingdom-pick .chip-btn').allInnerTexts()).map((t) => t.trim());
  check(['Cuerpo', 'Dinero', 'Mente', 'Relaciones', 'Espíritu', 'Vida', 'Reino del Juego'].every((n) => chips.includes(n)) && !chips.some((c) => c.startsWith('PAU')), `${name}: seis reinos, el propio sigue y el reino por camino se convirtió`);
  await p.waitForTimeout(500);
  const shot = (n) => p.screenshot({ path: `${out}/areas-${name}-${n}.png`, fullPage: true });
  await shot('1-mapa');
  await chip('Mente').click();
  check(await p.locator('.district').count() === 4, `${name}: Mente tiene 4 subreinos`);
  check(await p.locator('#new-city').count() === 0, `${name}: no se fundan ciudades a mano`);
  await p.waitForTimeout(500);
  await shot('2-mente');
  await p.locator('.district[aria-label^="Conocimiento"]').press('Enter');
  const box = p.locator('[data-testid="area-paths"]');
  check((await box.innerText()).includes('11 de 14 pasos'), `${name}: Conocimiento enseña sus caminos`);
  check((await p.locator('.kingdom-pct').innerText()) === '14', `${name}: 14 construcciones en Conocimiento (11 + 3)`);
  await p.waitForTimeout(500);
  await shot('3-conocimiento');
  await box.locator('.select-btn').last().click();
  await p.locator('.pop-select [data-value="libertad"]').click();
  await p.waitForFunction(() => document.querySelector('.kingdom-pct')?.textContent === '11');
  check(!(await box.innerText()).includes('20 libros'), `${name}: el camino cambia de subreino con lo construido`);
  check(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth), `${name}: sin desborde a los lados`);
  await p.waitForTimeout(4000); // guardado en la nube
  check(saved.row.state.pathAreas?.j === 'libertad', `${name}: el área elegida se guarda en la nube`);
  await ctx.close();
}
await Promise.all([
  run('pc-oscuro', { width: 1440, height: 900 }, 'dark'), run('pc-claro', { width: 1440, height: 900 }, 'light'),
  run('movil-oscuro', { width: 390, height: 844 }, 'dark'), run('movil-claro', { width: 390, height: 844 }, 'light'),
]);
check(errors.length === 0, `sin errores de página ${errors.join(' | ')}`);
await browser.close();
