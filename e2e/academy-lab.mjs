// Banco de pruebas de Academy: un Supabase simulado con una cuenta que ya estudia (3 asignaturas, exámenes, ejercicios…).
// Lo usan academy-rework.mjs y las capturas. Build previo: el mismo que e2e/academy.mjs (dist-cloud).
import { chromium } from 'playwright';
import { readFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';
import path from 'node:path';

export const ME = '11111111-1111-1111-1111-111111111111';
const USER = { id: ME, email: 'nico@test.com', aud: 'authenticated', role: 'authenticated', app_metadata: {}, user_metadata: {}, created_at: new Date().toISOString() };
export const cors = { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*', 'access-control-allow-methods': '*', 'access-control-expose-headers': '*' };
const DAY = 86_400_000;
const now = Date.now();
const iso = (t) => new Date(t).toISOString();
const ymd = (t) => { const d = new Date(t); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };
const version = readFileSync('src/version.ts', 'utf8').match(/APP_VERSION = '([^']+)'/)[1];

export function makeDb({ empty = false } = {}) {
  const state = {
    version: 6, profile: { name: 'Nicolas', createdAt: now - 30 * DAY }, quests: [], habits: [], habitCompletions: [], sessions: [], activeTimer: null,
    kingdoms: [], goals: [], rewards: [], purchases: [], bosses: [], xp: [{ id: 'old', at: now - 5 * DAY, amount: 500, source: 'quest', sourceId: 'o', label: 'x', attributes: {} }],
    tours: ['intro', 'reinos', 'arena', 'gremios', 'v3'], newsSeen: version, academyBudgetMin: 30,
  };
  const base = { saves: { user_id: ME, state, updated_at: iso(now) }, study_subjects: [], study_topics: [], study_pages: [], study_cards: [], study_reviews: [], study_exercises: [], study_materials: [], study_exams: [], study_exam_dates: [], study_settings: [], nights: [], settings: [] };
  if (empty) return base;
  const S = [['s1', 'Matemáticas', '#a54dff'], ['s2', 'Física y Química', '#3fb6ff'], ['s3', 'Lengua', '#2fd2a1']];
  base.study_subjects = S.map(([id, name, color], position) => ({ id, user_id: ME, name, color, position, level: 'equilibrado' }));
  const T = { s1: ['Límites y continuidad', 'Derivadas', 'Aplicaciones de la derivada'], s2: ['Cinemática', 'Leyes de Newton'], s3: ['Oraciones subordinadas', 'El Romanticismo'] };
  let n = 0;
  for (const [sid, list] of Object.entries(T)) list.forEach((title, position) => base.study_topics.push({ id: `${sid}t${position + 1}`, subject_id: sid, title, position, exam_date: null }));
  const card = (topic, front, back, st, stab, lapses = 0, dueIn = 1) => ({
    id: `c${++n}`, topic_id: topic, front, back, due: iso(now + dueIn * DAY), stability: st ? stab : 0, difficulty: st ? 5 : 0, elapsed_days: 3, scheduled_days: st ? 3 : 0,
    learning_steps: 0, reps: st ? 4 : 0, lapses, state: st, last_review: st ? iso(now - 4 * DAY) : null, created_at: iso(now - 20 * DAY), suspended: false, note_key: null, user_id: ME,
  });
  const fill = (t, qs, st, stab, due) => qs.forEach(([q, a], i) => base.study_cards.push(card(t, q, a, st, stab, i === 0 && st ? 4 : 0, i % 2 ? due : due + 3)));
  fill('s1t1', [['¿Cuándo es continua $f$ en $a$?', 'Si $\\lim_{x\\to a} f(x)=f(a)$'], ['¿Qué es una asíntota vertical?', 'Recta $x=a$ donde el límite es infinito'], ['Límite de $\\frac{\\sin x}{x}$ en 0', '1']], 2, 30, 6);
  fill('s1t2', [['¿Derivada de $x^2$?', '$2x$'], ['¿Derivada de $\\sin x$?', '$\\cos x$'], ['Regla de la cadena', "$f'(g)\\,g'$"], ['¿Derivada de $e^x$?', '$e^x$']], 2, 5, -1);
  fill('s1t3', [['¿Qué es un punto crítico?', "Donde $f'(x)=0$"], ['Criterio de la segunda derivada', "$f''>0$ mínimo, $f''<0$ máximo"]], 0, 0, 0);
  fill('s2t1', [['Ecuación del MRUA', '$x=x_0+v_0t+\\tfrac12at^2$'], ['¿Qué mide la aceleración?', 'Cambio de velocidad por tiempo']], 2, 12, -1);
  fill('s2t2', [['Segunda ley de Newton', '$F=ma$']], 0, 0, 0);
  fill('s3t1', [['¿Qué es una subordinada sustantiva?', 'La que hace la función de un sustantivo']], 2, 9, -1);
  const page = (id, topic_id, title, content, position = 0) => ({ id, user_id: ME, topic_id, title, content, position, updated_at: iso(now - 2 * DAY), prev_content: null });
  base.study_pages = [
    page('p1', 's1t2', 'Derivadas I', '# Derivadas I\n\n## Idea central ★\n\nLa derivada mide **cuánto cambia** una función en un punto.\n\n$$f\'(x)=\\lim_{h\\to0}\\frac{f(x+h)-f(x)}{h}$$\n\n## Reglas\n\n| Función | Derivada |\n|---|---|\n| $x^n$ | $nx^{n-1}$ |\n| $\\sin x$ | $\\cos x$ |\n\n> [!OJO] No olvides multiplicar por la derivada de dentro.\n\n**Compruébalo**\n\n1. ¿Qué mide la derivada?\n2. Deriva $x^3$.\n\n## Soluciones\n\n1. El ritmo de cambio.\n2. $3x^2$\n'),
    page('p2', 's1t2', 'Regla de la cadena', '## Regla de la cadena\n\nSe deriva por fuera y por dentro.\n', 1),
    page('p3', 's1t1', 'Límites I', '## Límite\n\nValor al que se acerca la función.\n'),
    page('p4', 's2t1', 'Cinemática I', '## MRUA\n\nMovimiento con aceleración constante.\n'),
  ];
  base.study_exercises = [{ id: 'e1', user_id: ME, topic_id: 's1t2', title: 'Derivadas básicas', content: '1. Deriva $x^4$.\n2. Deriva $\\sin(2x)$.\n3. Deriva $e^{x^2}$.\n4. Deriva $\\ln x$.\n5. Deriva $5x$.\n6. Deriva $x\\cos x$.\n\n## Soluciones\n\n1. $4x^3$\n2. $2\\cos 2x$\n3. $2xe^{x^2}$\n4. $1/x$\n5. $5$\n6. $\\cos x - x\\sin x$\n', marks: { 1: 'ok', 2: 'fail', 3: 'fail', 4: 'ok', 5: 'ok' }, attempts: [], position: 0, updated_at: iso(now - DAY) }];
  base.study_materials = [{ id: 'm1', user_id: ME, topic_id: 's1t2', kind: 'doc', title: 'Apuntes de clase', content: '<p>La derivada es la pendiente de la recta tangente.</p>', path: null, mime: null, size: null, position: 0, updated_at: iso(now - 3 * DAY) }];
  const exam = (id, title, grade, daysAgo, over = {}) => ({ id, user_id: ME, subject_id: 's1', title, statement: '1. Deriva $x^3+2x$. (5 puntos)\n2. Calcula el máximo de $-x^2+4x$. (5 puntos)\n', topic_ids: ['s1t2', 's1t3'], time_limit_min: 40, answers: '1. 3x^2+2\n2. x=2', started_at: iso(now - daysAgo * DAY), finished_at: iso(now - daysAgo * DAY + 2_000_000), duration_sec: 2000, correction: grade === null ? '' : `Nota: ${grade} / 10\n\nFallo: el máximo es el punto (2, 4), no solo x=2.`, grade, created_at: iso(now - (daysAgo + 1) * DAY), ...over });
  base.study_exams = [exam('x1', 'Simulacro 1', 6, 6), exam('x2', 'Simulacro 2', null, 1)];
  base.study_exam_dates = [
    { id: 'd1', user_id: ME, subject_id: 's1', title: 'Parcial de derivadas', date: ymd(now + 9 * DAY), topic_ids: ['s1t1', 's1t2', 's1t3'], created_at: iso(now - 15 * DAY) },
    { id: 'd2', user_id: ME, subject_id: 's2', title: 'Examen de dinámica', date: ymd(now + 20 * DAY), topic_ids: [], created_at: iso(now - 15 * DAY) },
  ];
  for (let d = 1; d < 12; d++) for (let k = 0; k < 3; k++) base.study_reviews.push({ id: `r${d}-${k}`, user_id: ME, card_id: `c${4 + k}`, rating: k === 0 && d % 2 ? 1 : 3, state: 2, scheduled_days: 3, duration_ms: 14_000, reviewed_at: iso(now - d * DAY) });
  return base;
}

const OPS = { eq: (a, b) => String(a) === b, neq: (a, b) => String(a) !== b, lte: (a, b) => String(a) <= b, gte: (a, b) => String(a) >= b, gt: (a, b) => String(a) > b, lt: (a, b) => String(a) < b, is: (a, b) => String(a) === b, in: (a, b) => b.slice(1, -1).split(',').map((x) => x.replace(/"/g, '')).includes(String(a)) };
const filter = (rows, params) => rows.filter((r) => [...params].every(([k, v]) => {
  if (['select', 'on_conflict', 'order', 'limit', 'columns', 'offset', 'or', 'and'].includes(k) || k.includes('.')) return true;
  if (k === 'user_id' && !(k in r)) return true;
  const not = v.startsWith('not.');
  const [op, ...rest] = (not ? v.slice(4) : v).split('.');
  const hit = OPS[op] ? OPS[op](r[k], rest.join('.')) : true;
  return not ? !hit : hit;
}));

/** `fn(name, body, route)` responde a las Edge Functions (null = 404, como si no estuvieran desplegadas). */
export async function open({ db, viewport = { width: 1440, height: 900 }, mode = 'dark', fn = null, scale = 1 }) {
  const browser = await chromium.launch();
  const ctx = await browser.newContext({ viewport, deviceScaleFactor: scale });
  const errors = [];
  await ctx.route('https://fake.supabase.co/**', async (route) => {
    const r = route.request();
    const u = new URL(r.url());
    if (r.method() === 'OPTIONS') return route.fulfill({ status: 204, headers: cors });
    const one = (r.headers().accept ?? '').includes('pgrst.object');
    const json = (status, body) => route.fulfill({ status, headers: { ...cors, 'content-type': 'application/json' }, body: JSON.stringify(body) });
    if (u.pathname.startsWith('/functions/v1/')) return fn ? fn(u.pathname.slice(14), r.postDataJSON(), { json, route }) : json(404, { error: 'not found' });
    if (u.pathname === '/auth/v1/otp') return json(200, {});
    if (u.pathname === '/auth/v1/verify') return json(200, { access_token: 'at', token_type: 'bearer', expires_in: 3600, expires_at: Math.floor(Date.now() / 1000) + 3600, refresh_token: 'rt', user: USER });
    const table = u.pathname.replace('/rest/v1/', '');
    if (table === 'saves') {
      if (r.method() === 'GET') return json(200, one ? db.saves : [db.saves]);
      const b = r.postDataJSON();
      Object.assign(db.saves, Array.isArray(b) ? b[0] : b);
      return json(200, [{ updated_at: db.saves.updated_at }]);
    }
    const rows = db[table];
    if (!rows) return r.method() === 'GET' ? json(200, one ? null : []) : table.startsWith('rpc/') ? json(200, []) : json(201, []);
    const hits = filter(rows, u.searchParams);
    if (r.method() === 'HEAD') return route.fulfill({ status: 200, headers: { ...cors, 'content-range': `*/${hits.length}` } });
    if (r.method() === 'GET') return json(200, one ? hits[0] ?? null : hits);
    if (r.method() === 'POST') {
      const b = r.postDataJSON();
      const added = (Array.isArray(b) ? b : [b]).map((x) => ({ id: `${table}-${rows.length + Math.random()}`, user_id: ME, created_at: iso(Date.now()), updated_at: iso(Date.now()), ...(table === 'study_cards' ? { state: 0, due: iso(Date.now()), stability: 0, difficulty: 0, reps: 0, lapses: 0, last_review: null, suspended: false, learning_steps: 0, scheduled_days: 0, elapsed_days: 0 } : {}), ...(table === 'study_exams' ? { answers: '', correction: '', grade: null, started_at: null, finished_at: null, duration_sec: null } : {}), ...x }));
      rows.push(...added);
      return json(201, one ? added[0] : added);
    }
    if (r.method() === 'PATCH') { hits.forEach((x) => Object.assign(x, r.postDataJSON())); return json(200, hits); }
    if (r.method() === 'DELETE') { db[table] = rows.filter((x) => !hits.includes(x)); return route.fulfill({ status: 204, headers: cors }); }
    return route.fulfill({ status: 204, headers: cors });
  });
  const page = await ctx.newPage();
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('console', (m) => m.type() === 'error' && !/Failed to load resource|WebSocket/.test(m.text()) && errors.push(m.text()));
  await page.addInitScript((m) => { try { if (!localStorage.getItem('excelsior:mode')) localStorage.setItem('excelsior:mode', m); } catch { /* */ } }, mode);
  await page.goto(pathToFileURL(path.resolve('dist-cloud/index.html')).href);
  await page.fill('#login-email', 'nico@test.com');
  await page.click('text=Enviarme un código');
  await page.fill('#login-code', '123456');
  await page.click('button:has-text("Entrar")');
  await page.waitForSelector('.nav', { timeout: 8000 });
  const go = async (hash, sel = '[data-testid="academy-panel"]') => { await page.evaluate((h) => { location.hash = h; }, hash); await page.waitForSelector(sel, { timeout: 8000 }); await page.waitForTimeout(700); };
  // Fundar Academy sube de nivel a esta cuenta: se cierra el aviso para que no tape la pantalla.
  await go('#academy/');
  await page.locator('.eyebrow:has-text("Subes de nivel")').waitFor({ timeout: 2500 }).then(() => page.locator('button:has-text("Luego"), button:has-text("Seguir")').first().click(), () => {});
  return { browser, page, errors, go };
}
