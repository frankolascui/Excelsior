// Apuntes de Academy contra un Supabase simulado: «Compruébalo» con su solución, recuadros, esquemas,
// Mermaid, título repetido, reimportar = actualizar (y deshacer), modos de estudio. Capturas en escritorio y móvil.
// Build: VITE_SUPABASE_URL=https://fake.supabase.co VITE_SUPABASE_ANON_KEY=x npx vite build --mode single --outDir dist-cloud
import { chromium } from 'playwright';
import { readFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';
import path from 'node:path';

const url = pathToFileURL(path.resolve('dist-cloud/index.html')).href;
const out = process.argv[2] ?? 'e2e';
const browser = await chromium.launch();
const errors = [];
const check = (cond, msg) => { if (!cond) { console.error('FALLO:', msg); process.exitCode = 1; } else console.log('ok:', msg); };
const ME = '11111111-1111-1111-1111-111111111111';
const USER = { id: ME, email: 'nico@test.com', aud: 'authenticated', role: 'authenticated', app_metadata: {}, user_metadata: {}, created_at: new Date().toISOString() };
const cors = { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*', 'access-control-allow-methods': '*', 'access-control-expose-headers': '*' };
const DAY = 86_400_000;
const now = Date.now();
const iso = (t) => new Date(t).toISOString();
const version = readFileSync('src/version.ts', 'utf8').match(/APP_VERSION = '([^']+)'/)[1];
const state = {
  version: 6, profile: { name: 'Nicolas', createdAt: now - 30 * DAY }, quests: [], habits: [], habitCompletions: [], sessions: [], activeTimer: null,
  kingdoms: [], goals: [], rewards: [], purchases: [], bosses: [], xp: [{ id: 'old', at: now - 5 * DAY, amount: 500, source: 'quest', sourceId: 'o', label: 'x', attributes: {} }],
  tours: ['intro', 'reinos', 'arena', 'gremios', 'v3'], newsSeen: version,
};
const card = (id, topic, front, back, st = 2) => ({
  id, topic_id: topic, front, back, due: iso(st ? now - DAY : now), stability: st ? 3 : 0, difficulty: st ? 5 : 0, elapsed_days: st ? 3 : 0, scheduled_days: st ? 3 : 0,
  learning_steps: 0, reps: st ? 2 : 0, lapses: 0, state: st, last_review: st ? iso(now - 4 * DAY) : null, created_at: iso(now - 10 * DAY), suspended: false, note_key: null,
});
const sheet = (f) => readFileSync(`e2e/hojas/${f}`, 'utf8');
const PAGES = [
  { id: 'p1', topic_id: 't1', title: 'Lengua · U9: las figuras literarias', content: sheet('lengua-2-figuras-literarias.md'), position: 0, updated_at: iso(now) },
  { id: 'p2', topic_id: 't1', title: 'Filosofía · Tema 2: el conocimiento', content: sheet('filosofia-tema-2-conocimiento.md'), position: 1, updated_at: iso(now) },
  { id: 'p3', topic_id: 't1', title: 'Prueba de recuadros', content: sheet('prueba-recuadros.md'), position: 2, updated_at: iso(now) },
];
const db = {
  saves: { user_id: ME, state, updated_at: iso(now) },
  study_subjects: [{ id: 's1', user_id: ME, name: 'Matemáticas', color: '#a855f7', position: 0, level: 'equilibrado' }],
  study_topics: [{ id: 't1', subject_id: 's1', title: 'Derivadas', position: 0, exam_date: null }],
  study_cards: [card('c1', 't1', '¿Derivada de $x^2$?', '$2x$'), card('c2', 't1', '¿Derivada de $\\sin x$?', '$\\cos x$'), card('c3', 't1', 'Regla de la cadena', "$(f\\circ g)' = f'(g)\\,g'$", 0)],
  study_reviews: [], study_exam_dates: [], study_settings: [], study_pages: PAGES, study_exams: [], nights: [], settings: [],
};

function filter(rows, params) {
  return rows.filter((r) => [...params].every(([k, v]) => {
    if (['select', 'on_conflict', 'order', 'limit', 'columns', 'offset'].includes(k)) return true;
    if (k === 'user_id' && !(k in r)) return true; // filas de prueba sin dueño: son tuyas
    const [op, ...rest] = v.split('.');
    const arg = rest.join('.');
    if (op === 'eq') return String(r[k]) === arg;
    if (op === 'neq') return String(r[k]) !== arg;
    if (op === 'lte') return String(r[k]) <= arg;
    if (op === 'gte' || op === 'gt') return String(r[k]) >= arg;
    if (op === 'in') return arg.slice(1, -1).split(',').map((x) => x.replace(/"/g, '')).includes(String(r[k]));
    return true;
  }));
}

async function fake(ctx) {
  await ctx.route('https://fake.supabase.co/**', async (route) => {
    const r = route.request();
    const u = new URL(r.url());
    if (r.method() === 'OPTIONS') return route.fulfill({ status: 204, headers: cors });
    const one = (r.headers().accept ?? '').includes('pgrst.object');
    const json = (status, body) => route.fulfill({ status, headers: { ...cors, 'content-type': 'application/json' }, body: JSON.stringify(body) });
    const out = (rows) => json(200, one ? rows[0] ?? null : rows);
    if (u.pathname === '/auth/v1/otp') return json(200, {});
    if (u.pathname === '/auth/v1/verify') return json(200, { access_token: 'at', token_type: 'bearer', expires_in: 3600, expires_at: Math.floor(Date.now() / 1000) + 3600, refresh_token: 'rt', user: USER });
    const table = u.pathname.replace('/rest/v1/', '');
    if (table === 'saves') {
      if (r.method() === 'GET') return out(db.saves ? [db.saves] : []);
      const b = r.postDataJSON();
      const row = Array.isArray(b) ? b[0] : b;
      db.saves = { ...db.saves, ...row };
      return json(200, [{ updated_at: db.saves.updated_at }]);
    }
    const rows = db[table];
    if (!rows) return r.method() === 'GET' ? out([]) : (table.startsWith('rpc/') ? json(200, []) : json(201, []));
    if (r.method() === 'GET') return out(filter(rows, u.searchParams));
    if (r.method() === 'POST') {
      const b = r.postDataJSON();
      const added = (Array.isArray(b) ? b : [b]).map((x) => {
        const fresh = { id: `${table}-${rows.length + 1}`, created_at: iso(Date.now()), ...(table === "study_subjects" ? { user_id: ME } : {}), ...x };
        if (table === 'study_cards') Object.assign(fresh, { ...card(fresh.id, x.topic_id, x.front, x.back, 0), ...x });
        if (table === 'nights' || table === 'settings') fresh.updated_at = iso(Date.now());
        const at = table === 'nights' ? rows.findIndex((y) => y.fecha === x.fecha) : -1;
        if (at >= 0) rows[at] = fresh; else rows.push(fresh);
        return fresh;
      });
      return json(201, one ? added[0] : added);
    }
    if (r.method() === 'PATCH') {
      filter(rows, u.searchParams).forEach((x) => Object.assign(x, r.postDataJSON()));
      return route.fulfill({ status: 204, headers: cors });
    }
    return route.fulfill({ status: 204, headers: cors });
  });
}

async function login(viewport) {
  const ctx = await browser.newContext({ viewport, deviceScaleFactor: 2 });
  await fake(ctx);
  const page = await ctx.newPage();
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('console', (m) => m.type() === 'error' && !/Failed to load resource|WebSocket/.test(m.text()) && errors.push(m.text()));
  await page.goto(url);
  await page.fill('#login-email', 'nico@test.com');
  await page.click('text=Enviarme un código');
  await page.fill('#login-code', '123456');
  await page.click('button:has-text("Entrar")');
  await page.waitForSelector('text=¿Qué hago ahora?', { timeout: 8000 });
  return page;
}
const game = (page) => page.evaluate(() => JSON.parse(localStorage.getItem('excelsior:v1')));

const hoja = (id, edit = false) => `#academy/a/s1/t/t1/h/${id}${edit ? '/editar' : ''}`;
async function openSheet(page, id) {
  await page.evaluate((h) => { location.hash = h; }, hoja(id));
  await page.waitForSelector('.paper .md', { timeout: 8000 });
}

// ---------- Escritorio ----------
const page = await login({ width: 1280, height: 900 });
await openSheet(page, 'p1');
const paper = page.locator('.paper');
check(await paper.locator('h1').count() === 1, 'el título sale una sola vez (el # del archivo no se repite)');
check(await page.locator('.checks').count() === 2, 'dos bloques «Compruébalo» interactivos');
check(!(await paper.innerText()).includes('Soluciones de'), 'la sección de soluciones ya no sale al final');
check(await page.locator('.check-answer').count() === 0, 'las soluciones empiezan tapadas');
check(await page.locator('pre.esquema').count() === 1, 'el esquema de flechas se ve como esquema, no como código');
check(await page.locator('h2 .exam-badge').count() === 1, 'el apartado con ★ lleva la insignia «Examen»');
check(await page.locator('blockquote.callout-examen .callout-title').innerText().then((t) => /examen/i.test(t)), 'recuadro [!EXAMEN] con su título');
check(await page.locator('.md mark').count() === 1, '==subrayado== pintado');
await page.screenshot({ path: `${out}/apuntes-01-hoja.png`, fullPage: true });

const block = page.locator('.checks').nth(1);
await block.locator('.check-show').first().click();
const ans = await block.locator('.check-answer').first().innerText();
check(/Prosopopeya/.test(ans), 'la solución 17 aparece justo debajo de su pregunta');
await block.getByRole('button', { name: 'La sabía', exact: true }).click();
check(await block.locator('.check-item.is-yes').count() === 1, '«La sabía» pinta la pregunta de verde');
await block.locator('button:has-text("Ver todas")').click();
check(await block.locator('.check-answer').count() === 2, '«Ver todas» abre las del bloque');
await block.scrollIntoViewIfNeeded();
await block.screenshot({ path: `${out}/apuntes-02-compruebalo.png` });

// Recuadros
await openSheet(page, 'p3');
for (const k of ['imagina', 'examen', 'modelo', 'ojo', 'correccion', 'curriculo']) check(await page.locator(`blockquote.callout-${k}`).count() === 1, `recuadro ${k}`);
check(await page.locator('blockquote.callout-plain').count() === 1, 'un > sin marca sigue siendo el recuadro de siempre');
await page.locator('.paper').screenshot({ path: `${out}/apuntes-03-recuadros.png` });

// Mermaid
await openSheet(page, 'p2');
await page.waitForFunction(() => document.querySelectorAll('.diagram-ok svg').length >= 3 && document.querySelectorAll('.diagram-error').length === 1, null, { timeout: 20000 }).catch(() => {});
check(await page.locator('.diagram-ok svg').count() === 3, 'flowchart, mindmap y timeline dibujados');
check(await page.locator('.diagram-error').count() === 1 && /Diagrama con error/.test(await page.locator('.diagram-error').innerText()), 'el diagrama roto se ve como texto con «Diagrama con error»');
check(await page.locator('.checks .check-show').count() === 2, 'soluciones en «### Soluciones» también se unen');
await page.screenshot({ path: `${out}/apuntes-04-mermaid.png`, fullPage: true });

// Editor: «Recuadro ▾» y vista previa
await page.evaluate((h) => { location.hash = h; }, hoja('p3', true));
await page.waitForSelector('.editor textarea');
await page.locator('.editor textarea').click();
await page.keyboard.press('Control+End');
await page.click('.callout-picker summary');
await page.click('.callout-picker button:has-text("Respuesta modelo")');
check((await page.inputValue('.editor textarea')).trimEnd().endsWith('> [!MODELO]\n>'), '«Recuadro ▾» mete la marca en el cursor');
await page.screenshot({ path: `${out}/apuntes-05-editor.png` });
page.once('dialog', (d) => d.accept());
await page.click('button:has-text("Ver")');
await page.click('.dialog button:has-text("Salir sin guardar")').catch(() => {});

// Reimportar = actualizar, y deshacer
await page.evaluate(() => { location.hash = '#academy/a/s1/t/t1'; });
await page.waitForSelector('.pages .page-row');
await page.click('button:has-text("Importar")');
const fixed = sheet('lengua-2-figuras-literarias.md').replace('## 9.3 Hipérbole e ironía', '## 9.3 Hipérbole, ironía y lítote');
await page.setInputFiles('.modal input[type=file]', { name: 'lengua-2-figuras-literarias.md', mimeType: 'text/markdown', buffer: Buffer.from(fixed) });
await page.waitForSelector('.dialog:has-text("¿La actualizo")');
check(await page.isVisible('.dialog button:has-text("Crear otra")'), 'pregunta Actualizar / Crear otra');
await page.click('.dialog button:has-text("Actualizar")');
await page.waitForTimeout(400);
check(db.study_pages.length === 3, 'no se crea una hoja duplicada');
check(db.study_pages[0].content.includes('lítote') && db.study_pages[0].prev_content?.includes('## 9.3 Hipérbole e ironía'), 'la hoja se actualiza y guarda la versión anterior');
await openSheet(page, 'p1');
await page.click('.paper-actions .menu button');
await page.click('button:has-text("Volver a la versión anterior")');
await page.waitForTimeout(300);
check(!db.study_pages[0].content.includes('lítote') && (await page.locator('.paper').innerText()).includes('Hipérbole e ironía'), '«Volver a la versión anterior» funciona');

// Modos de estudio (bloque 2)
await openSheet(page, 'p1');
await page.click('.study-modes button:has-text("Esquema en frío")');
check(await page.locator('.cold-item').count() === 3 && await page.locator('.paper .md').count() === 0, 'Esquema en frío: solo los títulos de los 3 apartados');
await page.locator('.paper').screenshot({ path: `${out}/apuntes-08-esquema-frio.png` });
for (let i = 0; i < 3; i++) await page.locator('.cold-item button:has-text("Mostrar")').first().click();
check(await page.isVisible('text=¿Cuántos apartados recordabas?'), 'al abrirlos todos pregunta cuántos recordabas');
await page.click('.recall-btns button:has-text("2")');
check(await page.isVisible('text=Anotado: 2 de 3'), 'se anota lo recordado');
await openSheet(page, 'p1');
check(await page.locator('.study-modes [aria-checked="true"]').innerText() === 'Esquema en frío', 'el modo elegido se recuerda en cada hoja');
check(await page.isVisible('text=La última vez recordabas 2 de 3'), 'y la última vez que lo intentaste');
await page.click('.study-modes button:has-text("Solo ★")');
const starText = await page.locator('.paper').innerText();
check(/LAS PAREJAS/i.test(starText) && /Esto cae en el examen/i.test(starText) && !/Hipérbole e ironía/i.test(starText), 'Solo ★: el apartado con ★ y nada más');
await page.locator('.paper').screenshot({ path: `${out}/apuntes-09-solo-estrella.png` });
await page.click('.study-modes button:has-text("Leer")');
await openSheet(page, 'p3');
check(await page.locator('.study-modes button:has-text("Solo ★")').isDisabled() === false, 'una hoja con [!EXAMEN] permite Solo ★');
await page.evaluate(() => { location.hash = '#academy/a/s1/t/t1/h/p2'; });
await page.waitForSelector('.paper .md');

// ---------- Móvil (390 px) ----------
const m = await login({ width: 390, height: 844 });
await openSheet(m, 'p1');
const overflow = await m.evaluate(() => document.documentElement.scrollWidth - innerWidth);
check(overflow <= 1, `sin desplazamiento lateral de la página en el móvil (${overflow}px)`);
await m.screenshot({ path: `${out}/apuntes-06-movil.png`, fullPage: true });
await openSheet(m, 'p2');
await m.waitForFunction(() => document.querySelectorAll('.diagram-ok svg').length >= 3, null, { timeout: 20000 }).catch(() => {});
check(await m.evaluate(() => document.documentElement.scrollWidth - innerWidth) <= 1, 'los diagramas no ensanchan la página en el móvil');
await m.screenshot({ path: `${out}/apuntes-07-movil-mermaid.png`, fullPage: true });

check(errors.length === 0, `sin errores en la consola${errors.length ? ': ' + errors.join(' | ') : ''}`);
await browser.close();
