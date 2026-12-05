// Espacio y fallos visuales (dic. 2026): menú «⋯» de la última hoja hacia arriba, subir/bajar temas, hoja nueva con nombre
// del tema y número romano, miga de «Volver» pegada al bajar, barra lateral plegable y Social (gremio + amigos). Supabase simulado.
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
    if (u.pathname.startsWith('/storage/v1/')) {
      const rest = decodeURIComponent(u.pathname.slice('/storage/v1/object/'.length)).replace(/^(sign\/)?study-images\//, '$1');
      if (rest.startsWith('sign/')) {
        const path = rest.slice(5);
        if (r.method() === 'GET') {
          const f = storage.get(path);
          return f ? route.fulfill({ status: 200, headers: { ...cors, 'content-type': f.type }, body: f.bytes }) : json(404, { message: 'not found' });
        }
        return storage.has(path) ? json(200, { signedURL: `/object/sign/${path}?token=t` }) : json(400, { message: 'Object not found' });
      }
      if (rest.startsWith('list/')) return json(200, []);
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
const out2 = process.argv[2];
const shot = (p, name, full = false) => out2 && p.screenshot({ path: `${out2}/${name}.png`, fullPage: full });
for (const [name, vp] of [['pc', { width: 1280, height: 800 }], ['movil', { width: 390, height: 844 }]]) {
  const page = await login(vp);
  await page.evaluate(() => { location.hash = '#academy/a/s1/t/t1'; });
  await page.waitForSelector('.page-row');
  await page.evaluate(() => window.scrollTo(0, document.body.scrollHeight));
  await page.locator('.page-row').last().locator('.menu .icon-btn').click();
  await page.waitForTimeout(200);
  const del = page.locator('.menu-list button:has-text("Borrar")');
  const box = await del.boundingBox();
  const navTop = name === 'movil' ? (await page.locator('.nav').boundingBox()).y : vp.height;
  check(box && box.y + box.height <= navTop, `${name}: «Borrar» de la última hoja se ve (el menú se abre hacia arriba)`);
  await shot(page, `${name}-menu`);
  await page.keyboard.press('Escape');
  if (name === 'pc') {
    // Temas: añadir uno y subirlo con su flecha
    await page.fill('.add-tab input', 'Integrales');
    await page.click('.add-tab button');
    await page.waitForSelector('.tab:has-text("Integrales")');
    check(await page.locator('.tab-move').count() === 2, 'cada tema lleva flechas para subir y bajar');
    await page.locator('.tab:has-text("Integrales") .tab-move button[title="Subir tema"]').click();
    await page.waitForFunction(() => document.querySelector('.tabs .tab .tab-title')?.textContent === 'Integrales');
    check(true, 'subir el tema lo pone el primero');
    await page.locator('.tab:has-text("Derivadas") a').click();
    await page.waitForSelector('.page-row');
    // Hoja nueva: nombre del tema + número romano (es la sexta)
    await page.click('button:has-text("Hoja nueva")');
    await page.waitForSelector('.title-input');
    check(await page.inputValue('.title-input') === 'Derivadas VI', 'la hoja nueva se llama «Derivadas VI»');
  }
  // Miga de «Volver» pegada arriba al bajar por una hoja
  await openSheet(page, 'p1');
  await page.evaluate(() => window.scrollTo(0, 1500));
  await page.waitForTimeout(200);
  const back = await page.locator('.back-btn').first().boundingBox();
  check(back && back.y >= 0 && back.y < 40, `${name}: «Volver al tema» sigue arriba al bajar (y=${back && Math.round(back.y)})`);
  check(await page.isVisible('.crumbs.stuck') && !(await page.isVisible('.crumbs.stuck a:not(.back-btn)')), `${name}: al bajar solo se ve «Volver»; la ruta no tapa`);
  await page.evaluate(() => window.scrollTo(0, 0));
  await page.waitForTimeout(150);
  check(!(await page.isVisible('.crumbs.stuck')) && await page.isVisible('.crumbs a:not(.back-btn) >> nth=-1'), `${name}: arriba del todo vuelve la ruta`);
  await page.evaluate(() => window.scrollTo(0, 1500));
  await page.waitForTimeout(150);
  await shot(page, `${name}-volver`);
  // Social: gremio y amigos juntos
  await page.evaluate(() => { location.hash = '#amigos'; });
  await page.waitForSelector('.social-screen');
  check(await page.locator('.nav-item:has-text("Amigos"), .nav-item:has-text("Gremios")').count() === 0, `${name}: Amigos y Gremios ya no son dos secciones`);
  check(await page.isVisible('.social-side'), `${name}: la barra de amigos se ve (en el móvil, al abrir #amigos)`);
  await shot(page, `${name}-social`);
  if (name === 'pc') {
    const fs = await page.evaluate(() => parseFloat(getComputedStyle(document.querySelector('.nav-item .nav-label')).fontSize));
    check(fs >= 17, `las secciones de la barra lateral se leen grandes (${fs}px)`);
    await page.evaluate(() => { location.hash = '#hoy'; document.activeElement?.blur(); });
    await page.waitForTimeout(150);
    await page.keyboard.press('Control+ArrowDown');
    await page.waitForTimeout(150);
    check(await page.evaluate(() => location.hash) === '#misiones', 'Ctrl + ↓ pasa a la sección siguiente');
    await page.keyboard.press('Control+ArrowUp');
    await page.keyboard.press('Control+ArrowUp');
    await page.waitForTimeout(150);
    { const h = await page.evaluate(() => location.hash); check(h === '#personaje', `Ctrl + ↑ va a la anterior (y da la vuelta: ${h})`); }
    await page.evaluate(() => { location.hash = '#amigos'; });
    await page.waitForSelector('.social-screen');
    await page.click('.nav-fold');
    await page.waitForTimeout(350);
    { const r = await page.evaluate(() => document.querySelector('.nav').getBoundingClientRect().right);
      check(r <= 1, `al cerrarla con el ratón encima se va igualmente (borde ${Math.round(r)})`); }
    await page.waitForTimeout(300);
    const navRight = async () => page.evaluate(() => document.querySelector('.nav').getBoundingClientRect().right);
    await page.mouse.move(900, 400); await page.waitForTimeout(350);
    check(await navRight() <= 1, `cerrada, la barra lateral desaparece del todo (borde ${Math.round(await navRight())})`);
    await page.mouse.move(3, 400); await page.waitForTimeout(350);
    check(await navRight() > 200, 'al llevar el cursor al borde izquierdo asoma');
    await shot(page, 'pc-asoma');
    await page.mouse.move(120, 300, { steps: 5 }); await page.waitForTimeout(400);
    check(await navRight() > 200, 'al pasar del borde a la barra sigue abierta');
    await page.mouse.move(900, 400, { steps: 5 }); await page.waitForTimeout(500);
    check(await navRight() <= 1, 'al quitar el cursor se vuelve a esconder');
    await page.mouse.move(3, 400); await page.waitForTimeout(350);
    await page.locator('.nav-fold').click(); await page.waitForTimeout(350);
    check(!(await page.evaluate(() => document.querySelector('.app').classList.contains('nav-folded'))) && await navRight() > 200, 'el botón de panel la deja fija');
    await page.keyboard.press('Control+b'); await page.waitForTimeout(350);
    await shot(page, 'pc-plegada');
    await page.keyboard.press('Control+b');
    await page.waitForTimeout(300);
    check((await navRight()) > 200, 'Ctrl+B la vuelve a abrir');
    await shot(page, 'pc-abierta');
    await page.keyboard.press('Control+b');
    await page.waitForTimeout(300);
    await page.reload(); await page.waitForSelector('.nav', { state: 'attached' });
    await page.mouse.move(900, 400); await page.waitForTimeout(350);
    check((await page.evaluate(() => document.querySelector('.nav').getBoundingClientRect().right)) <= 1, 'se recuerda cerrada al recargar');
  }
}
check(errors.length === 0, `sin errores de la app ${errors.join(' | ')}`);
await browser.close();
