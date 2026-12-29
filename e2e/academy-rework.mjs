// Academy en cuatro partes, el camino de cada tema y el mentor (función Pro), contra un Supabase simulado.
// Build: VITE_SUPABASE_URL=https://fake.supabase.co VITE_SUPABASE_ANON_KEY=x npx vite build --mode single --outDir dist-cloud
// Uso: TZ=America/Los_Angeles node e2e/academy-rework.mjs [carpeta de capturas]
import { cors, makeDb, open } from './academy-lab.mjs';

const out = process.argv[2];
const check = (ok, msg) => { if (!ok) { console.error('FALLO:', msg); process.exitCode = 1; } else console.log('ok:', msg); };
let pro = false;
const calls = [];
const sse = (parts) => parts.map((p) => `data: ${JSON.stringify(p)}\n\n`).join('');
const fn = (name, body, { json, route }) => {
  if (name !== 'mentor') return json(404, {});
  calls.push(body);
  if (body.action === 'status') return json(200, { pro, ready: true });
  if (body.action === 'unlock') { if (body.password !== 'clave-de-prueba') return json(403, { error: 'Contraseña incorrecta.' }); pro = true; return json(200, { pro, ready: true }); }
  if (!pro) return json(403, { error: 'Pro', locked: true });
  const text = body.mode === 'corregir' ? ['**Nota: 7,5 / 10**\n\n', '## Pregunta a pregunta\n\n1. Bien.\n2. Falta el valor.']
    : /tarjetas/i.test(body.messages.at(-1).content) ? ['Aquí van:\n```tarjetas\n¿Derivada de $x^5$?;$5x^4$\n', '¿Qué mide la derivada?;El ritmo de cambio\n```']
      : ['La derivada mide ', '**cuánto cambia** $f$. ![x](https://malo.test/a.png)'];
  return route.fulfill({ status: 200, headers: { ...cors, 'content-type': 'text/event-stream', 'x-mentor-left': '9' }, body: sse([...text.map((t) => ({ t })), { done: true }]) });
};
const lab = (o = {}) => open({ db: o.db ?? makeDb(), fn, ...o });
const shot = (page, name) => (out ? page.screenshot({ path: `${out}/${name}.png` }) : null);
const wide = (page) => page.evaluate(() => document.documentElement.scrollWidth - innerWidth);

{
  const db = makeDb();
  const { browser, page, errors, go } = await lab({ db });
  await go('#academy/', '[data-testid="today-tasks"]');
  await page.waitForSelector('.exam-list');
  await shot(page, 'pc-hoy');
  check((await page.locator('.acad-nav-tabs a').allTextContents()).join() === 'Hoy,Asignaturas,Exámenes,Progreso', 'cuatro partes');
  check(/tarjetas/.test(await page.textContent('.today-num')), 'Hoy dice cuántas tarjetas tocan');
  check(await page.locator('.session >> text=Corrige «Simulacro 2»').count() === 1, 'Hoy recuerda el simulacro sin corregir');
  check(await page.locator('.home-exams li').count() === 2, 'Hoy enseña los dos exámenes');
  await page.click('.acad-nav-tabs a:has-text("Asignaturas")');
  await page.waitForSelector('.shelf .cover-foot');
  await shot(page, 'pc-asignaturas');
  check(await page.locator('.shelf .binder-cover').count() === 3 && /examen en 9 días/.test(await page.textContent('.shelf')), 'cada asignatura enseña su próximo examen');
  await page.click('.binder-cover:has-text("Matemáticas")');
  await page.waitForSelector('[data-testid="next-step"]');
  await page.click('.tab a:has-text("Derivadas")');
  await page.waitForSelector('.topic-head h2:has-text("Derivadas")');
  await page.waitForTimeout(300);
  await shot(page, 'pc-tema');
  check(/Corrige «Simulacro 2»/.test(await page.textContent('[data-testid="next-step"]')), 'el tema dice el siguiente paso');
  const pct = await page.textContent('.tab.active .voy-pct');
  const url0 = page.url();
  await page.click('.path button:has-text("Practicar")');
  await page.waitForSelector('.ex-row');
  check(page.url().endsWith('/practicar'), 'el paso va en la dirección');
  await page.click('.path button:has-text("Comprobar")');
  await page.waitForSelector('.exam-row');
  check(await page.locator('.exam-row').count() === 2, 'Comprobar enseña los simulacros del tema');
  await page.click('.path button:has-text("Entender")');
  await page.click('.sub-tabs button:has-text("Material")');
  await page.waitForSelector('.mat-row');
  check(true, 'Material sigue dentro de Entender');
  await go('#academy/a/s1/simulacros', '.voy-topics');
  await shot(page, 'pc-examen');
  check(await page.textContent('.voy-topics li:has-text("Derivadas") .voy-pct') === pct, `el dominio coincide con el del examen (${pct})`);
  check(await page.locator('.plan-why').count() === 0, 'el porqué del plan está plegado');
  await go('#academy/examenes', '.exam-list');
  await shot(page, 'pc-examenes');
  await page.click('button:has-text("Añadir examen")');
  await page.click('.modal .chip:has-text("Lengua")');
  await page.waitForSelector('.modal:has-text("Nuevo examen")');
  await page.keyboard.press('Escape');
  check(true, 'se puede añadir un examen sin entrar antes en la asignatura');
  void url0;

  // ---- Mentor ----
  await go('#academy/a/s1/t/s1t2/entender', '.path');
  await page.click('.acad-nav [data-testid="mentor-open"]');
  await page.waitForSelector('[data-testid="mentor-locked"]');
  await shot(page, 'pc-mentor-cerrado');
  await page.fill('.mentor input[type=password]', 'mala');
  await page.click('.mentor button:has-text("Abrir el mentor")');
  await page.waitForSelector('.mentor .error:has-text("Contraseña incorrecta")');
  await page.fill('.mentor input[type=password]', 'clave-de-prueba');
  await page.click('.mentor button:has-text("Abrir el mentor")');
  await page.waitForSelector('.mentor-chips');
  check(!(await page.evaluate(() => JSON.stringify(localStorage))).includes('clave-de-prueba'), 'la contraseña no se guarda en el navegador');
  await page.fill('.mentor textarea', '¿Qué es la derivada?');
  await page.keyboard.press('Enter');
  await page.waitForSelector('.mentor-it strong:has-text("cuánto cambia")');
  const asked = calls.findLast((c) => c.action === 'ask');
  check(/Tema: Derivadas/.test(asked.context) && /La derivada mide/.test(asked.context) && /Deriva \$\\sin\(2x\)\$/.test(asked.context), 'el mentor recibe el tema, los apuntes y los ejercicios fallados');
  check(await page.locator('.mentor img').count() === 0, 'la respuesta no carga imágenes de fuera');
  await page.click('.path button:has-text("Recordar")');
  await page.click('.mentor-chips .chip:has-text("Crea tarjetas")');
  await page.click('.mentor-cards button:has-text("Llevar 2 a la bandeja")');
  await shot(page, 'pc-mentor');
  check(db.study_cards.filter((c) => /x\^5/.test(c.front)).length === 0, 'las tarjetas del mentor no entran solas en los repasos');
  await page.waitForSelector('.draft-tray:has-text("2 borradores")', { timeout: 3000 }).then(() => check(true, 'las tarjetas esperan en la bandeja'), () => check(false, 'las tarjetas esperan en la bandeja'));
  const w = await page.evaluate(() => ({ m: document.querySelector('.mentor').getBoundingClientRect().left, c: document.querySelector('.acad-nav').getBoundingClientRect().right }));
  check(w.c <= w.m, 'en el ordenador el mentor no tapa lo que estudias');

  // En el repaso: no recibe la respuesta hasta que la ves, y escribir no puntúa.
  await go('#academy/repasar/a/s1/t/s1t2', '.flashcard');
  const n0 = db.study_reviews.length;
  await page.fill('.mentor textarea', '1 pista 3');
  await page.keyboard.press('Enter');
  await page.waitForSelector('.mentor-it');
  const hint = calls.findLast((c) => c.action === 'ask').context;
  check(/Aún no ha visto la respuesta/.test(hint) && !/Respuesta:/.test(hint), 'sin girar la tarjeta, el mentor no recibe la respuesta');
  await page.locator('.mentor-chips .chip').first().focus();
  await page.keyboard.press('Space');
  await page.waitForTimeout(200);
  check(db.study_reviews.length === n0 && await page.locator('.fc-back').count() === 0, 'usar el mentor no gira ni puntúa la tarjeta');

  // Corregir un simulacro
  await go('#academy/a/s1/simulacros/x2', '.mentor-fix');
  check(/hasta que tenga nota/.test(await page.textContent('.mentor-list')), 'sin nota, el mentor no ayuda con el simulacro');
  await page.click('button:has-text("Corregir con el mentor")');
  await page.waitForFunction(() => document.querySelector('.grade-field input')?.value === '7,5');
  await shot(page, 'pc-corregir');
  check(db.study_exams.find((x) => x.id === 'x2').grade === null, 'la nota no se guarda hasta que la aceptas');
  await page.click('button:has-text("Guardar corrección")');
  await page.waitForSelector('.grade-badge.big');
  check(db.study_exams.find((x) => x.id === 'x2').grade === 7.5, 'al guardar, queda la nota');
  await page.keyboard.press('Escape');
  await page.click('.mentor [aria-label="Cerrar el mentor"]').catch(() => {});
  await go('#academy/', '.today');
  check(await page.locator('text=Corrige «Simulacro 2»').count() === 0, 'Hoy ya no pide corregirlo');
  check(errors.length === 0, `sin errores en consola ${errors.join(' | ')}`);
  await browser.close();
}
for (const mode of ['light', 'dark']) {
  const { browser, page, errors, go } = await lab({ viewport: { width: 390, height: 844 }, mode });
  for (const [name, hash, sel] of [['hoy', '#academy/', '.exam-list'], ['asignaturas', '#academy/asignaturas', '.cover-foot'], ['tema', '#academy/a/s1/t/s1t2/recordar', '[data-testid="next-step"]'], ['examenes', '#academy/examenes', '.exam-list'], ['examen', '#academy/a/s1/simulacros', '.voy-topics'], ['hoja', '#academy/a/s1/t/s1t2/h/p1', '.paper'], ['repaso', '#academy/repasar', '.flashcard'], ['progreso', '#academy/estadisticas', '.tiles']]) {
    await go(hash, sel);
    check(await wide(page) <= 0, `móvil ${mode} ${name}: nada se sale`);
    await shot(page, `m-${mode}-${name}`);
  }
  await go('#academy/a/s1/t/s1t2/entender', '.path');
  await page.click('[data-testid="mentor-open"]');
  await page.waitForSelector('.mentor-chips');
  await page.click('.mentor-chips .chip:has-text("Explícame")');
  await page.waitForSelector('.mentor-it strong');
  await shot(page, `m-${mode}-mentor`);
  await page.goBack();
  await page.waitForSelector('.mentor', { state: 'detached', timeout: 3000 }).then(() => check(true, `móvil ${mode}: «atrás» cierra el mentor`), () => check(false, `móvil ${mode}: «atrás» cierra el mentor`));
  check(errors.length === 0, `móvil ${mode}: sin errores ${errors.join(' | ')}`);
  await browser.close();
}
{
  const { browser, page, go } = await open({ db: makeDb({ empty: true }) });
  await go('#academy/', '.home-empty');
  await shot(page, 'pc-vacio');
  check(true, 'sin asignaturas, Hoy explica cómo empezar');
  await page.click('[data-testid="mentor-open"]');
  await page.waitForSelector('.mentor:has-text("falta crear la función")');
  check(true, 'si la función no está en Supabase, lo dice');
  await browser.close();
}
