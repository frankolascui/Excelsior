// El mentor cuando algo se cruza: cambiar de pantalla a media respuesta, parar, compartidas, simulacros sin tema, foco y móvil.
// Uso: build de dist-cloud y `TZ=America/Los_Angeles node e2e/academy-mentor.mjs /tmp/salida`.
import { cors, makeDb, ME, open } from './academy-lab.mjs';

const out = process.argv[2] ?? '/tmp';
let bad = 0;
const check = (ok, what) => { console.log(`${ok ? 'ok' : 'FALLO'}: ${what}`); if (!ok) bad++; };
const reply = '¡Vale!\n\n```tarjetas\n¿Uno?;Uno\n```\n\n![x][r] [z](https://malo.test/z)\n\n[r]: https://malo.test/r.png';
const lab = (o = {}) => open({
  db: o.db ?? makeDb(), ...o,
  fn: async (_n, b, { json, route }) => {
    if (b.action !== 'ask') return json(200, { pro: true, ready: true });
    await new Promise((f) => setTimeout(f, o.wait ?? 0));
    return route.fulfill({ status: 200, headers: { ...cors, 'content-type': 'text/event-stream', 'x-mentor-left': '9' }, body: `data: ${JSON.stringify({ t: reply })}\n\ndata: {"done":true}\n\n` }).catch(() => {});
  },
});

async function screens() {
  const { browser, page, errors, go } = await lab({ wait: 1800 });
  const asked = [];
  page.on('request', (r) => { if (/malo\.test/.test(r.url())) asked.push(r.url()); });
  await go('#academy/a/s1/t/s1t2/entender', '.path');
  await page.click('.acad-nav [data-testid="mentor-open"]');
  await page.waitForSelector('.mentor-chips');
  check(await page.evaluate(() => !!document.activeElement?.closest('.mentor')), 'al abrir, el foco entra en el mentor');
  await page.fill('.mentor textarea', 'Pregunta uno');
  await page.keyboard.press('Enter');
  await page.waitForSelector('.mentor-wait');
  await page.fill('.mentor textarea', 'a medias');
  await go('#academy/a/s1/t/s1t2/h/p1', '.paper');
  await page.waitForSelector('.mentor-it', { timeout: 5000 });
  check(await page.isVisible('.mentor-me:has-text("Pregunta uno")'), 'cambiar de pantalla no corta la respuesta');
  check(await page.inputValue('.mentor textarea') === 'a medias', 'ni borra lo que estabas escribiendo');
  check(asked.length === 0 && await page.locator('.mentor-it a, .mentor-it img').count() === 0, 'la respuesta no carga ni enlaza nada de fuera');

  await page.fill('.mentor textarea', 'Me paro');
  await page.keyboard.press('Enter');
  await page.click('.mentor button:has-text("Parar")');
  await page.waitForSelector('.mentor-chips');
  await page.waitForFunction(() => document.querySelector('.mentor textarea').value === 'Me paro', null, { timeout: 2000 }).catch(() => {});
  check(await page.inputValue('.mentor textarea') === 'Me paro', 'al parar sin respuesta, la pregunta vuelve al cuadro');
  await page.fill('.mentor textarea', '');

  // Un botón de la pantalla mientras responde: espera su turno.
  await go('#academy/a/s1/simulacros/x1', '.exam-head');
  await page.click('.mentor-chips .chip:has-text("Explícame")');
  await page.waitForSelector('.mentor-wait');
  await page.click('button.ghost:has-text("Crea tarjetas de mis fallos")');
  await page.waitForSelector('.mentor-me:has-text("Crea tarjetas de mis fallos")', { timeout: 6000 });
  await page.waitForFunction(() => document.querySelectorAll('.mentor-it').length === 2, null, { timeout: 6000 });
  check(true, 'lo pedido mientras responde se envía al terminar');
  await page.locator('.mentor-cards .chip:has-text("Derivadas")').last().click();
  await page.waitForSelector('.mentor-cards:has-text("En la bandeja")');
  check(await page.evaluate(() => JSON.parse(localStorage.getItem('excelsior:acad-drafts:s1t2') ?? '[]').length) === 1, 'en un simulacro de varios temas eliges a cuál van');
  await page.screenshot({ path: `${out}/mentor-temas.png` });
  await page.keyboard.press('Escape');
  await page.click('.mentor [aria-label="Cerrar el mentor"]').catch(() => {});

  // El siguiente paso, si ya estás en él, lleva a lo que hay que pulsar.
  await go('#academy/a/s3/t/s3t2/entender', '[data-testid="next-step"]');
  await page.click('[data-testid="next-step"]');
  check(await page.evaluate(() => /Hoja nueva/.test(document.activeElement?.textContent ?? '')), 'el siguiente paso lleva al botón «Hoja nueva»');
  check(errors.length === 0, `sin errores en consola ${errors.join(' | ')}`);
  await browser.close();
}

async function shared() {
  const db = makeDb();
  db.study_subjects.find((s) => s.id === 's2').user_id = 'otra';
  db.study_groups = [{ id: 'g1', owner_id: 'otra', name: 'Grupo', created_at: new Date().toISOString() }];
  db.study_group_members = [['otra', 'owner'], [ME, 'reader']].map(([user_id, role]) => ({ group_id: 'g1', user_id, role, joined_at: new Date().toISOString() }));
  db.study_group_subjects = [{ group_id: 'g1', subject_id: 's2', added_by: 'otra', created_at: new Date().toISOString() }];
  const { browser, page, go } = await lab({ db });
  await go('#academy/a/s2/t/s2t1', '[data-testid="shared-note"]');
  await page.click('.acad-nav [data-testid="mentor-open"]');
  await page.click('.mentor-chips .chip');
  await page.waitForSelector('.mentor-cards');
  check(await page.isVisible('.mentor-cards:has-text("Cópiala a las tuyas")') && await page.locator('.mentor-cards button').count() === 0, 'en una asignatura compartida no ofrece una bandeja que no existe');
  await browser.close();
}

async function mobile() {
  const { browser, page, go } = await lab({ viewport: { width: 390, height: 844 } });
  await go('#academy/a/s1/t/s1t2/entender', '.path');
  await page.click('.acad-nav [data-testid="mentor-open"]');
  await page.click('.mentor-chips .chip');
  for (let i = 0; i < 12; i++) await page.keyboard.press('Tab');
  check(await page.evaluate(() => { const a = document.activeElement; return a === document.body || !!a?.closest('.mentor'); }), 'en el móvil, el tabulador no sale a lo de detrás');
  await page.click('.mentor-cards button:has-text("a la bandeja")');
  await page.click('.mentor-cards a:has-text("Revísalas")');
  await page.waitForSelector('.draft-tray', { timeout: 5000 });
  await page.waitForTimeout(700);
  check(await page.locator('.mentor').count() === 0 && page.url().endsWith('/recordar'), '«Revísalas» cierra el mentor y enseña la bandeja');
  await page.screenshot({ path: `${out}/mentor-movil-bandeja.png` });
  await go('#academy/repasar/a/s1/t/s1t2', '.flashcard');
  check(await page.isVisible('.review .mentor-btn'), 'en el repaso del móvil está el botón del mentor');
  await go('#academy/estadisticas', '.mastery');
  check(await page.evaluate(() => [...document.querySelectorAll('.mastery-name')].every((e) => e.clientWidth > 120)), 'en Progreso se leen los nombres de los temas');
  await page.locator('.mastery').scrollIntoViewIfNeeded();
  await page.screenshot({ path: `${out}/progreso-movil.png` });
  await go('#academy/a/s1/simulacros/x2', '.mentor-fix');
  await page.screenshot({ path: `${out}/corregir-movil.png`, fullPage: true });
  await browser.close();
}

async function widths() {
  for (const width of [1100, 1300]) {
    const { browser, page, go } = await lab({ viewport: { width, height: 800 }, mode: 'light' });
    await go('#academy/a/s1/t/s1t2/entender', '.path');
    await page.click('.acad-nav [data-testid="mentor-open"]');
    await page.waitForSelector('.mentor-chips');
    await page.waitForTimeout(400);
    await page.screenshot({ path: `${out}/mentor-${width}.png` });
    if (width === 1300) check(await page.evaluate(() => { const b = [...document.querySelectorAll('.path button')].map((x) => x.getBoundingClientRect()); return b.every((r, i) => !i || r.left >= b[i - 1].right - 1) && b.at(-1).right <= document.querySelector('.mentor').getBoundingClientRect().left; }), 'a 1300 px los cuatro pasos caben junto al mentor');
    else { await page.mouse.click(300, 400); await page.waitForTimeout(300); check(await page.locator('.mentor').count() === 0, 'a 1100 px, pulsar fuera lo cierra'); }
    await browser.close();
  }
}

await Promise.all([screens(), shared(), mobile(), widths()].map((p) => p.catch((e) => { check(false, e.message.split('\n').slice(0, 4).join(' ')); })));
process.exit(bad ? 1 : 0);
