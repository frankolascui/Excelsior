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
  { id: 'p5', topic_id: 't1', title: 'Dibujo Técnico · Global 1.ª evaluación', content: sheet('dibujo-tecnico-global.md'), position: 3, updated_at: iso(now) },
  { id: 'p6', topic_id: 't1', title: 'Dibujo roto', content: sheet('dibujo-roto.md'), position: 4, updated_at: iso(now) },
];
// Supabase Storage simulado: ruta → { bytes, type }.
const storage = new Map();
const db = {
  saves: { user_id: ME, state, updated_at: iso(now) },
  study_subjects: [{ id: 's1', user_id: ME, name: 'Matemáticas', color: '#a855f7', position: 0, level: 'equilibrado' }],
  study_topics: [{ id: 't1', subject_id: 's1', title: 'Derivadas', position: 0, exam_date: null }],
  study_cards: [card('c1', 't1', '¿Derivada de $x^2$?', '$2x$'), card('c2', 't1', '¿Derivada de $\\sin x$?', '$\\cos x$'), card('c3', 't1', 'Regla de la cadena', "$(f\\circ g)' = f'(g)\\,g'$", 0)],
  study_reviews: [], study_exam_dates: [], study_settings: [], study_pages: PAGES, study_exams: [], study_exercises: [], study_materials: [], study_boards: [], nights: [], settings: [],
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
    if (u.pathname.startsWith('/storage/v1/')) {
      const rest = decodeURIComponent(u.pathname.slice('/storage/v1/object/'.length)).replace(/^(sign\/)?(study-images|study-material)\//, '$1');
      if (rest.startsWith('sign/')) {
        const path = rest.slice(5);
        if (r.method() === 'GET') {
          const f = storage.get(path);
          return f ? route.fulfill({ status: 200, headers: { ...cors, 'content-type': f.type }, body: f.bytes }) : json(404, { message: 'not found' });
        }
        return storage.has(path) ? json(200, { signedURL: `/object/sign/${path}?token=t` }) : json(400, { message: 'Object not found' });
      }
      if (rest.startsWith('list/')) return json(200, []);
      if (r.method() === 'GET' && storage.has(rest)) { const f = storage.get(rest); return route.fulfill({ status: 200, headers: { ...cors, 'content-type': f.type }, body: f.bytes }); }
      if (r.method() === 'POST' || r.method() === 'PUT') {
        let bytes = r.postDataBuffer();
        let type = r.headers()['content-type'] ?? 'application/octet-stream';
        const mb = type.match(/boundary=(.+)$/);
        if (mb) { // supabase-js sube los Blob como multipart/form-data: se saca la parte del archivo
          const sep = Buffer.from(`--${mb[1]}`);
          let at = bytes.indexOf(sep);
          while (at >= 0) {
            const next = bytes.indexOf(sep, at + sep.length);
            const part = bytes.subarray(at + sep.length, next < 0 ? bytes.length : next);
            const headEnd = part.indexOf('\r\n\r\n');
            const head = part.subarray(0, headEnd).toString();
            if (/filename=/.test(head)) {
              type = head.match(/Content-Type:\s*(\S+)/i)?.[1] ?? type;
              bytes = part.subarray(headEnd + 4, part.length - 2);
              break;
            }
            at = next;
          }
        }
        storage.set(rest, { bytes, type });
        return json(200, { Key: rest });
      }
      return json(200, []);
    }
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
    if (table === 'study_boards') { // pizarras: PATCH condicional por updated_at y 409 si ya existe
      const rows = db.study_boards;
      if (r.method() === 'GET') return out(filter(rows, u.searchParams));
      if (r.method() === 'POST') {
        const b = r.postDataJSON();
        if (rows.some((x) => x.key === b.key)) return json(409, { code: '23505', message: 'duplicate key' });
        const row = { user_id: ME, created_at: iso(Date.now()), ...b };
        rows.push(row);
        return json(201, one ? row : [row]);
      }
      if (r.method() === 'PATCH') {
        const hit = filter(rows, u.searchParams);
        hit.forEach((x) => Object.assign(x, r.postDataJSON()));
        return json(200, one ? hit[0] : hit);
      }
      return route.fulfill({ status: 204, headers: cors });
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
check(db.study_pages.length === PAGES.length, 'no se crea una hoja duplicada');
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

// Dibujos e imágenes
await openSheet(page, 'p5');
check(await page.locator('.checks .check-show').count() === 2 && (await page.locator('.check-n').first().innerText()) === '1.1', '«Comprueba sin mirar:» con números 1.1. se une con sus soluciones');
check(!(await page.locator('.paper').innerText()).includes('Soluciones'), 'y la sección de soluciones desaparece');
check(await page.locator(".geo-board.claro svg").count() === 1, "geometría con fondo claro dibujada por la app");
await page.waitForSelector('.geo-board.claro svg', { timeout: 15000 });
await page.waitForTimeout(800);
check(await page.isVisible('text=Paso 1/4'), 'botones de pasos');
const shapes = () => page.locator('.geo-board.claro svg ellipse:visible').count();
check(await shapes() === 2, 'paso 1: solo el segmento AB (sus dos puntos)');
await page.locator('.geo-figure').first().screenshot({ path: `${out}/apuntes-10a-paso1.png` });
for (let i = 0; i < 3; i++) await page.locator('.geo-figure').first().locator('button[aria-label="Paso siguiente"]').click();
await page.waitForTimeout(300);
check(await page.isVisible('text=Paso 4/4') && await shapes() === 7, 'los pasos se acumulan (dos arcos y la mediatriz)');
check(await page.locator('.geo-board.claro svg text:has-text("Mediatriz")').count() === 1, 'con su nombre');
check(await page.locator('.geo-board:not(.claro) svg').count() === 2, 'gráficas de funciones con ejes');
check(await page.locator('.geo-board.claro svg text:has-text("AB = 6")').count() === 1, 'la medida del segmento sale (AB = 6)');
const ptBox = await page.locator('.geo-board.claro svg ellipse:visible').first().boundingBox();
await page.mouse.move(ptBox.x + ptBox.width / 2, ptBox.y + ptBox.height / 2);
await page.mouse.down();
await page.mouse.move(ptBox.x + 60, ptBox.y + 50, { steps: 6 });
await page.mouse.up();
await page.waitForTimeout(150);
const ptAfter = await page.locator('.geo-board.claro svg ellipse:visible').first().boundingBox();
check(Math.abs(ptAfter.x - ptBox.x) > 20, 'los puntos se arrastran');
check(await page.locator('.geo-board.claro svg text:has-text("AB = 6")').count() === 0 && await page.locator('.geo-board.claro svg text:has-text("AB = ")').count() === 1, 'y la medida se recalcula (estilo GeoGebra)');
await page.locator('.geo-figure').first().screenshot({ path: `${out}/apuntes-10c-arrastrado.png` });
await page.locator('.geo-figure').first().locator('button[aria-label="Restaurar"]').click();
await page.waitForTimeout(300);
check(await page.locator('.geo-board.claro svg text:has-text("AB = 6")').count() === 1, '«Restaurar» vuelve a los datos de la hoja');
await page.locator('.geo-figure').first().screenshot({ path: `${out}/apuntes-10-pasos.png` });
await page.locator('.geo-figure').nth(1).screenshot({ path: `${out}/apuntes-10b-funciones.png` });
// Al estilo Desmos: lista de funciones, puntos clave grises y recorrer la curva con el ratón
const fx = page.locator('.geo-figure').nth(1);
check(await fx.locator('.geo-fn').count() === 2 && /f\(x\) = x²\/2 − 2/.test(await fx.locator('.geo-fn').first().innerText()), 'lista de funciones con la fórmula bonita');
const keyCount = () => fx.locator('svg ellipse:visible').count();
const k0 = await keyCount();
check(k0 >= 8, `puntos clave de las curvas (${k0})`);
await fx.locator('.geo-fn').nth(1).click();
await page.waitForTimeout(250);
check(await fx.locator('.geo-fn').nth(1).getAttribute('aria-pressed') === 'false' && await keyCount() < k0, 'tocar una función la esconde (y sus puntos clave)');
await fx.locator('.geo-fn').nth(1).click();
await page.waitForTimeout(250);
const fb = await fx.locator('.geo-board').boundingBox();
for (let i = 0; i <= 40; i++) await page.mouse.move(fb.x + fb.width * (0.15 + i * 0.0175), fb.y + fb.height * 0.5);
await fx.locator('.geo-board').scrollIntoViewIfNeeded();
const onCurve = await fx.locator('svg path').evaluateAll((ps) => {
  const p = ps.filter((q) => /3b82f6/i.test(q.getAttribute('stroke') ?? ''))[0] ?? ps.sort((a, b) => b.getTotalLength() - a.getTotalLength())[0];
  const pt = p.getPointAtLength(p.getTotalLength() * 0.9);
  const m = p.getScreenCTM();
  return { x: pt.x * m.a + m.e, y: pt.y * m.d + m.f };
});
await page.mouse.move(onCurve.x - 3, onCurve.y + 2, { steps: 3 });
await page.waitForTimeout(150);
await fx.screenshot({ path: `${out}/apuntes-10f-recorrer.png` });
check(await fx.locator('svg text:visible').filter({ hasText: /^\(-?[\d,]+, -?[\d,]+\)$/ }).count() === 1, 'pasar el ratón por la curva enseña (x, y)');
// Deslizador, punto sobre la curva y tangente con su pendiente (estilo GeoGebra)
const der = page.locator('.geo-figure').nth(2);
await der.scrollIntoViewIfNeeded();
await page.waitForTimeout(300);
const slopeTxt = () => der.locator('svg text:has-text("pendiente")').textContent();
check(/pendiente en P = 2$/.test(await slopeTxt()), 'la tangente enseña su pendiente (f\'(1) = 2 con a = 1)');
await der.screenshot({ path: `${out}/apuntes-10d-derivada.png` });
await der.locator('input[type=range]').fill('2');
await page.waitForTimeout(200);
check(/pendiente en P = 4$/.test(await slopeTxt()), 'al mover el deslizador a = 2 la pendiente pasa a 4');
check(await der.locator('svg text:has-text("(1, 0)")').count() === 1, 'y el punto P sube a (1, 0)');
const glider = der.locator('svg ellipse:visible').first();
const gb = await glider.boundingBox();
await page.mouse.move(gb.x + gb.width / 2, gb.y + gb.height / 2);
await page.mouse.down();
await page.mouse.move(gb.x - 80, gb.y + 40, { steps: 8 });
await page.mouse.up();
await page.waitForTimeout(150);
check(!/pendiente en P = 4$/.test(await slopeTxt()), 'arrastrar P por la curva cambia la pendiente');
await der.screenshot({ path: `${out}/apuntes-10e-derivada-movida.png` });
const before = await der.locator('.geo-board svg text').first().boundingBox();
await der.locator('button[aria-label="Acercar"]').click();
await page.waitForTimeout(200);
check(await der.locator('button[aria-label="Encuadrar"]').isVisible(), 'acercar la vista ofrece «Encuadrar»');
await der.locator('button[aria-label="Encuadrar"]').click();
await page.waitForTimeout(200);
check(!(await der.locator('button[aria-label="Encuadrar"]').isVisible()), 'y «Encuadrar» vuelve al encuadre de la hoja');
void before;
await openSheet(page, 'p6');
check(await page.isVisible('text=Dibujo con error'), 'un svg roto se ve como texto con «Dibujo con error»');

// Importar .md + su imagen (y otra que nadie nombra)
await page.evaluate(() => { location.hash = '#academy/a/s1/t/t1'; });
await page.waitForSelector('.pages .page-row');
await page.click('button:has-text("Importar")');
await page.setInputFiles('.modal input[type=file]', [
  { name: 'anatomia-sistema-digestivo.md', mimeType: 'text/markdown', buffer: readFileSync('e2e/hojas/anatomia-sistema-digestivo.md') },
  { name: 'estomago.png', mimeType: 'image/png', buffer: readFileSync('e2e/hojas/estomago.png') },
  { name: 'sobra.png', mimeType: 'image/png', buffer: readFileSync('e2e/hojas/estomago.png') },
]);
await page.waitForSelector('.error:has-text("sobra.png")', { timeout: 8000 });
check(true, 'avisa de la imagen que ningún .md nombra');
const anat = db.study_pages.find((x) => x.title.startsWith('Anatomía'));
check(!!anat && storage.has(`${ME}/${anat.id}/estomago.png`) && ![...storage.keys()].some((k) => k.includes('sobra')), 'la imagen se sube a la carpeta de su hoja');
const stored = storage.get(`${ME}/${anat.id}/estomago.png`);
check(stored.type === 'image/webp' && stored.bytes.length < readFileSync('e2e/hojas/estomago.png').length, `se reduce a WebP (${stored.type}, ${stored.bytes.length} bytes)`);
await openSheet(page, anat.id);
await page.waitForSelector('.md-figure img', { timeout: 8000 });
await page.waitForFunction(() => { const i = document.querySelector('.md-figure img'); return i && i.complete && i.naturalWidth > 0; }, null, { timeout: 5000 }).catch(() => {});
check(await page.locator('.md-figure img').evaluate((i) => i.complete && i.naturalWidth > 0), 'la imagen se ve en la hoja');
check(await page.isVisible('.md-caption:has-text("Lámina del estómago")'), 'con su pie de foto');
const svgHtml = await page.locator('.svg-box').innerHTML();
check(!/script|onload|alert/.test(svgHtml), 'el SVG sale limpio (sin script ni onload)');
await page.click('button:has-text("Tapar nombres")');
check(await page.locator('.svg-box .etiqueta.tapada').count() === 3, '«Tapar nombres» tapa las tres etiquetas');
await page.locator('.svg-box .tapa').first().click();
check(await page.locator('.svg-box .etiqueta.tapada').count() === 2, 'tocar una etiqueta tapada la destapa');
await page.locator('.paper').screenshot({ path: `${out}/apuntes-11-anatomia.png` });
// Pizarra a mano
await page.waitForSelector('.sketch-board svg g path', { timeout: 8000 });
check(await page.isVisible('.sketch-figure .steps-n:has-text("Paso 1/3")'), 'la pizarra tiene 3 pasos');
check(await page.locator('.sketch-board svg > g').count() === 3, 'paso 1: dos cajas y una flecha');
check(await page.isVisible('.sketch-board text:has-text("deglución")'), 'la flecha lleva su texto');
await page.click('.sketch-figure button[aria-label="Paso siguiente"]');
await page.click('.sketch-figure button[aria-label="Paso siguiente"]');
check(await page.locator('.sketch-board svg > g').count() === 11, 'paso 3: se ve todo');
check(await page.isVisible('.sketch-board tspan:has-text("delgado")'), '«\\n» parte el texto en dos líneas');
await page.locator('.sketch-figure').screenshot({ path: `${out}/apuntes-13-pizarra.png` });
await page.locator('.md-figure img').click();
await page.waitForSelector('.acad-zoom');
await page.mouse.wheel(0, -400);
await page.waitForTimeout(100);
check(/scale\((?!1\))/.test(await page.locator('.zoom-stage').getAttribute('style')), 'la rueda acerca la imagen');
await page.screenshot({ path: `${out}/apuntes-12-zoom.png` });
await page.keyboard.press('Escape');
check(await page.locator('.acad-zoom').count() === 0, 'Esc cierra el zoom');
await page.click('.study-modes button:has-text("Esquema en frío")');
await page.locator('.cold-item button:has-text("Mostrar")').first().click();
check(await page.locator('.svg-box .etiqueta.tapada').count() === 3, 'en Esquema en frío los nombres salen tapados');
await page.click('.study-modes button:has-text("Leer")');

// Pegar una imagen en el editor
await page.evaluate((h) => { location.hash = h; }, hoja(anat.id, true));
await page.waitForSelector('.editor textarea');
await page.locator('.editor textarea').click();
await page.keyboard.press('Control+End');
const b64 = readFileSync('e2e/hojas/estomago.png').toString('base64');
await page.evaluate(async (data) => {
  const bytes = Uint8Array.from(atob(data), (c) => c.charCodeAt(0));
  const dt = new DataTransfer();
  dt.items.add(new File([bytes], 'image.png', { type: 'image/png' }));
  document.querySelector('.editor textarea').dispatchEvent(new ClipboardEvent('paste', { clipboardData: dt, bubbles: true, cancelable: true }));
}, b64);
await page.waitForFunction(() => /!\[\]\(pegada-\d{8}-\d{6}\.webp\)/.test(document.querySelector('.editor textarea').value), null, { timeout: 8000 }).catch(() => {});
const pasted = (await page.inputValue('.editor textarea')).match(/!\[\]\((pegada-[^)]+)\)/)?.[1];
check(!!pasted && storage.has(`${ME}/${anat.id}/${pasted}`), 'pegar una imagen la sube y escribe ![](nombre) en el cursor');
await page.waitForSelector('.preview .md-figure img');
check(true, 'y se ve en la vista previa');
await page.click('button:has-text("Guardar")');
await page.waitForTimeout(300);

// ---------- Ejercicios ----------
await page.evaluate(() => { location.hash = '#academy/a/s1/t/t1'; });
await page.waitForSelector('.mode-tabs');
await page.click('.mode-tabs button:has-text("Ejercicios")');
await page.waitForSelector('text=Sin ejercicios todavía');
check(true, 'pestaña «Ejercicios» junto a Tarjetas');
await page.click('button:has-text("Importar")');
await page.setInputFiles('.modal input[type=file]', [{ name: 'ejercicios-derivadas.md', mimeType: 'text/markdown', buffer: readFileSync('e2e/hojas/ejercicios-derivadas.md') }]);
await page.waitForSelector('.ex-row');
check(await page.isVisible('.ex-row:has-text("Ejercicios · Derivadas")') && await page.isVisible('.ex-row:has-text("4 preguntas")'), 'importar un .md crea la hoja de ejercicios con sus 4 preguntas');
await page.click('.ex-row a');
await page.waitForSelector('.ex-q');
check(await page.locator('.ex-q').count() === 4, 'cuatro preguntas');
check(await page.locator('text=Soluciones').count() === 0 && await page.locator('textarea').count() === 0 && await page.locator('text=/\\d+:\\d\\d/').count() === 0, 'sin reloj, sin panel de respuestas y sin la sección de soluciones');
await page.click('.ex-q[data-key="1"] .ex-mark.ok');
await page.click('.ex-q[data-key="2"] .ex-mark.fail');
await page.click('.ex-q[data-key="3"] .ex-mark.ok');
await page.waitForTimeout(200);
const exRow = () => db.study_exercises[0];
check(JSON.stringify(exRow().marks) === JSON.stringify({ 1: 'ok', 2: 'fail', 3: 'ok' }), 'las marcas se guardan en la nube');
check((await page.locator('.ex-bar .ex-score').innerText()).replace(/\s+/g, ' ').includes('2 1 1 sin hacer'), 'resumen: 2 bien, 1 mal, 1 sin hacer');
await page.click('.ex-q[data-key="2"] .ex-sol-btn');
check(await page.isVisible('.ex-q[data-key="2"] .ex-sol .katex'), '«Ver solución» enseña la suya');
await page.click('.ex-bar .toggle');
check(await page.locator('.ex-q').count() === 1, '«Solo los fallados» deja solo la 2');
await page.click('.ex-bar .toggle');
await page.screenshot({ path: `${out}/apuntes-15-ejercicios.png`, fullPage: true });
// Pizarra para escribir
await page.click('.ex-bar button:has-text("Pizarra")');
await page.waitForSelector('.write-board canvas');
const cv = await page.locator('.write-board canvas').boundingBox();
check(cv.width > 300 && cv.x > 600, 'la pizarra sale en un panel a la derecha');
await page.mouse.move(cv.x + 60, cv.y + 80);
await page.mouse.down();
for (let i = 1; i <= 12; i++) await page.mouse.move(cv.x + 60 + i * 15, cv.y + 80 + Math.sin(i / 2) * 30);
await page.mouse.up();
await page.mouse.move(cv.x + 70, cv.y + 160); await page.mouse.down(); await page.mouse.move(cv.x + 220, cv.y + 170, { steps: 8 }); await page.mouse.up();
const inked = () => page.locator('.write-board canvas').evaluate((c) => { const d = c.getContext('2d').getImageData(0, 0, c.width, c.height).data; let n = 0; for (let i = 3; i < d.length; i += 4) if (d[i] > 200) n++; return n; });
check(await inked() > 200, 'se puede escribir con el ratón o el dedo');
await page.waitForTimeout(500);
const savedBoard = await page.evaluate((k) => JSON.parse(localStorage.getItem(k)), `excelsior:pizarra:${exRow().id}`);
check(savedBoard?.strokes?.length === 2, 'lo escrito se guarda en este dispositivo (2 trazos)');
await page.screenshot({ path: `${out}/apuntes-16-pizarra-escribir.png` });
await page.click('.write-board button[aria-label="Deshacer"]');
await page.waitForTimeout(500);
check((await page.evaluate((k) => JSON.parse(localStorage.getItem(k)), `excelsior:pizarra:${exRow().id}`)).strokes.length === 1, 'deshacer quita el último trazo');
await page.click('.write-board button[aria-label="Goma (E)"]');
await page.mouse.move(cv.x + 60 + 6 * 15, cv.y + 80 + Math.sin(3) * 30); await page.mouse.down(); await page.mouse.up();
await page.waitForTimeout(500);
check(await inked() === 0, 'la goma borra el trazo que toca');
await page.click('.write-board button[aria-label="Cerrar pizarra"]');
// Otra vuelta
await page.click('.ex-bar button:has-text("Otra vuelta")');
await page.click('.modal button:has-text("Otra vuelta"), .dialog button:has-text("Otra vuelta")');
await page.waitForTimeout(200);
check(Object.keys(exRow().marks).length === 0 && exRow().attempts.length === 1 && exRow().attempts[0].ok === 2, '«Otra vuelta» guarda la vuelta (2 de 4) y deja las marcas en blanco');
check(await page.isVisible('text=Vueltas anteriores (1)'), 'con su historial');

// ---------- Pizarra libre en los apuntes ----------
// Pizarra de antes de la nube (sin cuenta dueña) en otra hoja: debe subirse sola.
await page.evaluate(() => localStorage.setItem('excelsior:pizarra:hoja:p2', JSON.stringify({ strokes: [{ c: 'tinta', w: 4, p: [[10, 10, 0.5], [90, 40, 0.5]] }], texts: [], light: false })));
await openSheet(page, 'p1');
await page.click('.paper-actions button:has-text("Pizarra")');
await page.waitForSelector('.wb-host canvas');
const hostBox = await page.locator('.wb-host').boundingBox();
const paperBox = await page.locator('.paper').boundingBox();
check(hostBox.x > 600 && paperBox.x + paperBox.width <= hostBox.x + 2, 'la pizarra sale a la derecha y la hoja le deja sitio');
const hc = await page.locator('.wb-host canvas').boundingBox();
await page.mouse.move(hc.x + 100, hc.y + 100); await page.mouse.down(); await page.mouse.move(hc.x + 260, hc.y + 160, { steps: 10 }); await page.mouse.up();
const pct = () => page.locator('.wb-pct').innerText();
check(await pct() === '100 %', 'empieza al 100 %');
await page.click('.wb-host button[aria-label="Acercar"]');
check(await pct() === '125 %', 'se puede ampliar');
await page.click('.wb-host button[aria-label="Mover el lienzo (H o espacio)"]');
await page.mouse.move(hc.x + 300, hc.y + 300); await page.mouse.down(); await page.mouse.move(hc.x + 200, hc.y + 250, { steps: 5 }); await page.mouse.up();
await page.waitForTimeout(500);
const sheetBoard = await page.evaluate(() => JSON.parse(localStorage.getItem('excelsior:pizarra:hoja:p1')));
check(sheetBoard.strokes.length === 1 && sheetBoard.view.z === 1.25 && sheetBoard.view.x < 0, 'el trazo, el zoom y el desplazamiento se guardan en este dispositivo');
// Formas: rectángulo, flecha y círculo; seleccionar y mover; PNG; nube.
const drawShape = async (label, x0, y0, x1, y1) => {
  await page.click(`.wb-host button[aria-label="${label}"]`);
  await page.mouse.move(hc.x + x0, hc.y + y0); await page.mouse.down(); await page.mouse.move(hc.x + x1, hc.y + y1, { steps: 6 }); await page.mouse.up();
};
await drawShape('Rectángulo (R)', 80, 300, 240, 400);
await drawShape('Flecha (A)', 260, 350, 400, 300);
await drawShape('Círculo o elipse (O)', 420, 280, 520, 380);
await page.waitForTimeout(500);
const withShapes = await page.evaluate(() => JSON.parse(localStorage.getItem('excelsior:pizarra:hoja:p1')));
check(withShapes.shapes?.map((f) => f.k).join() === 'rect,arrow,ellipse', 'rectángulo, flecha y círculo se dibujan y se guardan');
await page.click('.wb-host button[aria-label="Seleccionar y mover (V)"]');
await page.mouse.move(hc.x + 160, hc.y + 300); await page.mouse.down(); await page.mouse.move(hc.x + 160, hc.y + 340, { steps: 5 }); await page.mouse.up();
await page.waitForTimeout(500);
const moved = (await page.evaluate(() => JSON.parse(localStorage.getItem('excelsior:pizarra:hoja:p1')))).shapes[0];
check(Math.abs(moved.a[1] - withShapes.shapes[0].a[1] - 40 / 1.25) < 2, 'seleccionar y arrastrar mueve el rectángulo');
const [png] = await Promise.all([page.waitForEvent('download'), page.click('.wb-host button[aria-label="Descargar imagen PNG"]')]);
check(!!png, 'descarga la pizarra en PNG'); // con file:// Chromium no respeta el nombre del archivo
for (let i = 0; i < 40 && db.study_boards.find((x) => x.key === 'hoja:p1')?.data.shapes?.length !== 3; i++) await page.waitForTimeout(200);
const cloudP1 = db.study_boards.find((x) => x.key === 'hoja:p1');
check(await page.locator('.wb-status').innerText() === 'En la nube', 'la pizarra dice «En la nube»');
check(cloudP1?.data.strokes.length === 1 && cloudP1.data.shapes.length === 3, 'la pizarra sube a la nube (1 trazo y 3 formas)');
check(db.study_boards.find((x) => x.key === 'hoja:p2')?.data.strokes.length === 1, 'la pizarra antigua de este dispositivo se sube sola');
await page.screenshot({ path: `${out}/apuntes-19-pizarra-apuntes.png` });
await page.click('.wb-host button[aria-label="Cerrar pizarra"]');
check(await page.locator('.wb-host').count() === 0 && !(await page.evaluate(() => document.documentElement.classList.contains('wb-open'))), 'al cerrarla la hoja recupera el ancho');

// ---------- Material: archivos del profesor y documento tipo Docs ----------
await page.evaluate(() => { location.hash = '#academy/a/s1/t/t1'; });
await page.waitForSelector('.mode-tabs');
await page.click('.mode-tabs button:has-text("Material")');
await page.waitForSelector('text=Aquí va lo tuyo');
check(true, 'pestaña «Material»');
await page.click('button:has-text("Subir archivos")');
const pdf = Buffer.from('%PDF-1.4\n1 0 obj<</Type/Catalog/Pages 2 0 R>>endobj 2 0 obj<</Type/Pages/Kids[3 0 R]/Count 1>>endobj 3 0 obj<</Type/Page/Parent 2 0 R/MediaBox[0 0 200 200]>>endobj\ntrailer<</Root 1 0 R>>\n%%EOF');
await page.setInputFiles('.modal input[type=file]', [
  { name: 'Tema 3 del profe.pdf', mimeType: 'application/pdf', buffer: pdf },
  { name: 'pizarra-clase.png', mimeType: 'image/png', buffer: readFileSync('e2e/hojas/estomago.png') },
]);
await page.waitForFunction(() => document.querySelectorAll('.mat-row').length === 2, null, { timeout: 8000 }).catch(() => {});
check(await page.locator('.mat-row').count() === 2 && db.study_materials.every((m) => m.kind === 'file' && storage.has(m.path) && m.path.startsWith(`${ME}/t1/`)), 'sube el PDF y la foto a su carpeta');
await page.click('.mat-row[data-kind="pdf"] a');
await page.waitForSelector('.mat-pdf');
check(true, 'el PDF se ve dentro de la app');
await page.click('.dialog button:has-text("Cerrar")');
await page.click('.mat-row[data-kind="image"] a');
await page.waitForSelector('.acad-zoom .mat-img');
check(true, 'la foto se abre con zoom');
await page.keyboard.press('Escape');
await page.click('button:has-text("Documento nuevo")');
await page.waitForSelector('.doc-page .ProseMirror');
await page.fill('.doc-title', 'Mis apuntes del tema 3');
await page.click('.doc-page .ProseMirror');
await page.keyboard.type('Ideas clave');
await page.click('.doc-btn[aria-label="Apartado"]');
await page.keyboard.press('End'); await page.keyboard.press('Enter');
await page.click('.doc-btn[aria-label="Negrita"]');
await page.keyboard.type('Derivada');
await page.click('.doc-btn[aria-label="Negrita"]');
await page.keyboard.type(' = pendiente de la tangente.');
await page.waitForFunction(() => document.querySelector('.doc-state')?.textContent === 'Guardado', null, { timeout: 5000 }).catch(() => {});
await page.waitForTimeout(900);
const docRow = db.study_materials.find((m) => m.kind === 'doc');
check(!!docRow && /<h2>Ideas clave<\/h2>/.test(docRow.content) && /<strong>Derivada<\/strong>/.test(docRow.content), 'el documento se guarda solo con su formato (título y negrita)');
check(docRow?.title === 'Mis apuntes del tema 3', 'y con su título');
await page.screenshot({ path: `${out}/apuntes-20-docs.png` });
await page.click('button:has-text("Copiar a Hojas")');
await page.waitForTimeout(400);
const copied = db.study_pages.find((p) => p.title === 'Mis apuntes del tema 3');
check(!!copied && /## Ideas clave/.test(copied.content) && /\*\*Derivada\*\*/.test(copied.content), '«Copiar a Hojas» lo pasa a una hoja en Markdown');
await page.click('.back-btn:has-text("Material")');
await page.waitForSelector('.mat-row[data-kind="doc"]');
const [dl] = await Promise.all([page.waitForEvent('download'), page.click('button:has-text("Descargar todo")')]);
const zipPath = `${out}/material.zip`;
await dl.saveAs(zipPath);
const zipBytes = readFileSync(zipPath);
check(/material\.zip$/.test(dl.suggestedFilename()) && zipBytes.includes(Buffer.from('Tema 3 del profe.pdf')) && zipBytes.includes(Buffer.from('Mis apuntes del tema 3.md')), '«Descargar todo» junta archivos y documentos en un .zip');
await page.screenshot({ path: `${out}/apuntes-21-material.png`, fullPage: true });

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

// Zoom en el móvil: pellizco simulado con dos dedos
await openSheet(m, anat.id);
await m.waitForSelector('.md-figure img');
await m.locator('.md-figure img').click();
await m.waitForSelector('.acad-zoom');
await m.evaluate(() => {
  const el = document.querySelector('.acad-zoom');
  const ev = (type, id, x, y) => el.dispatchEvent(new PointerEvent(type, { pointerId: id, clientX: x, clientY: y, bubbles: true, pointerType: 'touch', isPrimary: id === 1 }));
  ev('pointerdown', 1, 180, 400); ev('pointerdown', 2, 210, 400);
  for (let i = 1; i <= 10; i++) { ev('pointermove', 1, 180 - i * 8, 400); ev('pointermove', 2, 210 + i * 8, 400); }
  ev('pointerup', 1, 100, 400); ev('pointerup', 2, 290, 400);
});
await m.waitForTimeout(100);
const sc = Number((await m.locator('.zoom-stage').getAttribute('style')).match(/scale\(([\d.]+)\)/)[1]);
check(sc > 2, `el pellizco acerca en el móvil (×${sc.toFixed(1)})`);
await m.screenshot({ path: `${out}/apuntes-13-zoom-movil.png` });
await m.click('.zoom-close');
await openSheet(m, anat.id);
check(await m.evaluate(() => document.documentElement.scrollWidth - innerWidth) <= 1, 'la hoja con dibujo e imagen cabe en 390 px');
await m.screenshot({ path: `${out}/apuntes-14-movil-dibujo.png`, fullPage: true });
// Ejercicios y pizarra en el móvil
await m.evaluate(() => { location.hash = '#academy/a/s1/t/t1'; });
await m.waitForSelector('.mode-tabs');
await m.click('.mode-tabs button:has-text("Ejercicios")');
await m.click('.ex-row a');
await m.waitForSelector('.ex-q');
check(await m.evaluate(() => document.documentElement.scrollWidth - innerWidth) <= 1, 'ejercicios caben en 390 px');
await m.screenshot({ path: `${out}/apuntes-17-movil-ejercicios.png`, fullPage: true });
await m.click('.ex-bar button:has-text("Pizarra")');
const mcv = await m.locator('.write-board canvas').boundingBox();
check(mcv.width >= 380 && mcv.height > 600, `en el móvil la pizarra ocupa la pantalla (${Math.round(mcv.width)}×${Math.round(mcv.height)})`);
await m.screenshot({ path: `${out}/apuntes-18-movil-pizarra.png` });
await m.click('.write-board button[aria-label="Cerrar pizarra"]');
// Otro dispositivo: la pizarra de la hoja p1 llega desde la nube.
await openSheet(m, 'p1');
await m.click('.paper-actions button:has-text("Pizarra")');
await m.waitForFunction(() => { const b = JSON.parse(localStorage.getItem('excelsior:pizarra:hoja:p1') || 'null'); return b?.shapes?.length === 3; }, null, { timeout: 8000 }).catch(() => {});
const mobileP1 = await m.evaluate(() => JSON.parse(localStorage.getItem('excelsior:pizarra:hoja:p1') || 'null'));
check(mobileP1?.shapes?.length === 3 && mobileP1.strokes.length === 1, 'en el móvil se ve lo dibujado en el PC');
await m.click('.wb-host button[aria-label="Centrar lo escrito"]');
await m.waitForTimeout(300);
await m.screenshot({ path: `${out}/apuntes-20-movil-pizarra-nube.png` });

check(errors.length === 0, `sin errores en la consola${errors.length ? ': ' + errors.join(' | ') : ''}`);
await browser.close();
