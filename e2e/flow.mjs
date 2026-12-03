// Prueba de extremo a extremo del core loop sobre el build de un solo archivo.
import { chromium } from 'playwright';
import { pathToFileURL } from 'node:url';
import path from 'node:path';

const url = pathToFileURL(path.resolve('dist-single/index.html')).href;
const out = process.argv[2] ?? 'e2e';
const browser = await chromium.launch({ executablePath: '/opt/pw-browsers/chromium-1194/chrome-linux/chrome' }).catch(() => chromium.launch());
const ctx = await browser.newContext({ viewport: { width: 1280, height: 860 } });
const page = await ctx.newPage();
const errors = [];
page.on('pageerror', (e) => errors.push(e.message));
page.on('console', (m) => m.type() === 'error' && errors.push(m.text()));
await page.clock.install({ time: new Date('2026-10-04T09:00:00') });
await page.goto(url);

/** Sesión libre de Deep Work de `minutes` minutos; cierra la subida de nivel salvo que se pida conservarla. */
async function deepWork(minutes, keepLevelUp = false) {
  await page.click('.nav-item:has-text("Deep Work")');
  await page.click('button.mode-card:has-text("Sesión libre")');
  await page.clock.fastForward(minutes * 60_000);
  await page.waitForTimeout(300);
  await page.click('text=Terminar sesión');
  if (!keepLevelUp && await seen('.levelup')) await page.click('.levelup button.primary');
  if (!keepLevelUp && await seen('.tour')) await page.click('.tour button:has-text("Saltar")');
  if (!keepLevelUp && await quick('#rate-h')) await page.click('[aria-labelledby="rate-h"] button:has-text("Omitir")');
}
/** Elige a qué eventos de una serie se aplica el cambio (este, este y los siguientes, todos). */
async function scope(name) { await page.click(`.scope-opt:has-text("${name}")`); await page.click('.scope-card button:has-text("Aceptar")'); }
/** Acción de una misión que vive tras «⋯» (fecha, pasos, repetir, editar, borrar). */
async function questAction(title, label) {
  const sel = `button[aria-label="${label} ${title}"]`;

  await page.click(sel);
  if (label === 'Borrar') await sure();
}
/** Dice «sí» en la ventana «¿Seguro?» de borrar. */
async function sure() {
  await page.waitForSelector('[data-testid="sure-dialog"]', { timeout: 3000 });
  await page.click('[data-testid="sure-dialog"] button.danger-solid');
}
/** Abre «Más opciones» del formulario de misión si está cerrado. */
async function moreOpts(scope = '[data-tour="quest-add"]') {
  const b = `${scope} button.more-opts[aria-expanded=false]`;
  if (await page.isVisible(b)) await page.click(b);
}
const quick = (sel) => page.waitForSelector(sel, { timeout: 800 }).then(() => true, () => false);

const seen = (sel) => page.waitForSelector(sel, { timeout: 3000 }).then(() => true, () => false);
const check = (cond, msg) => { if (!cond) { console.error('FALLO:', msg); process.exitCode = 1; } else console.log('ok:', msg); };

// 1. Crear cuenta / personaje
check(await seen('text=Entrar como invitado') && await page.isVisible('#login-email'), 'la entrada pide email y ofrece invitado');
await page.click('text=Entrar como invitado');
await page.fill('#hero-name', 'Nicolas');
await page.click('text=Crear personaje');
await page.waitForSelector('text=¿Qué hago ahora?');

// 1b. Tutorial con guía: aparece solo, obliga a elegir hábitos y no vuelve tras saltarlo
check(await seen('.tour .eyebrow:has-text("Hiperión · 1/7")'), 'el tutorial arranca con el guía');
await page.click('.tour button:has-text("Siguiente")');
check(await seen('.nav-item.on:has-text("Hábitos")') && await seen('.tour-chips'), 'paso 2: Hiperión pide elegir hábitos');
check(!(await page.isVisible('.tour-chips .pick.on')), 'no hay hábitos predeterminados');
check(await page.isDisabled('.tour button:has-text("Siguiente")'), 'no se avanza sin elegir al menos uno');
await page.click('.tour-chips .pick:has-text("Leer")');
await page.click('.tour-chips .pick:has-text("Meditar")');
check(await seen('[data-tour="habits"] >> text=Meditar'), 'elegir un hábito en el tutorial lo crea');
await page.click('.tour-chips .pick:has-text("Meditar")');
check(!(await page.isVisible('[data-tour="habits"] >> text=Meditar')), 'y quitarlo lo borra');
await page.click('.tour button:has-text("Siguiente")');
check(await seen('[data-tour="now"].tour-target'), 'paso 3 señala «¿Qué hago ahora?»');
await page.click('.tour button:has-text("Siguiente")');
check(await seen('.nav-item.on:has-text("Misiones")') && await seen('[data-tour="quest-add"].tour-target'), 'paso 4 lleva a Misiones y señala el formulario');
await page.waitForTimeout(1200);
await page.screenshot({ path: `${out}/00-tutorial.png` });
await page.click('.tour button:has-text("Saltar")');
check(!(await page.$('.tour')) && !(await page.$('.tour-target')), 'saltar cierra el tutorial y quita el foco');
await page.reload();
await page.waitForSelector('.nav');
check(!(await seen('.tour')), 'el tutorial no vuelve a salir al recargar');
await page.click('.nav-item:has-text("Arena")');
check(await seen('text=Se desbloquea en el nivel 5'), 'las secciones avanzadas están bloqueadas por nivel (Arena, 5)');
await page.click('.nav-item:has-text("Reinos")');
check(await seen('text=Se desbloquea en el nivel 3'), 'Reinos se abre en el nivel 3');
await page.click('.nav-item:has-text("Hoy")');
// Entrenar se añade desde la lista de Hábitos (lo usan pasos siguientes)
await page.click('.nav-item:has-text("Hábitos")');
await page.fill('#new-habit', 'Entrenar');
await page.click('[data-tour="habits"] button:has-text("Añadir")');
await page.click('.nav-item:has-text("Hoy")');
await page.click('.nav-item:has-text("Hoy")');
check(await seen('text=Crea tu primera misión.'), 'dashboard guía a crear la primera misión');
await page.screenshot({ path: `${out}/01-empty.png`, fullPage: true });

// 2. Crear misiones
await page.fill('#new-quest', 'Terminar el tema 3 de Física');
await page.click('[role=radio]:has-text("Alto")');
await page.click('button:has-text("Crear")');
check(await seen('h2:has-text("Terminar el tema 3 de Física")'), '¿Qué hago ahora? sugiere la misión principal');
check(!(await page.$('.today-strip')) && !(await page.$('#attrs-h')), 'Hoy de una partida nueva esconde lo que aún estaría vacío');
await page.fill('#capture', 'Responder emails');
await page.press('#capture', 'Enter');
check(await seen('.now-foot .link:has-text("1 misión más")') && !(await page.$('.item:has-text("Responder emails")')), 'Hoy apunta misiones en una línea y no repite la lista: enlaza con Misiones');

// 2b. Fecha límite y calendario
await page.click('.nav-item:has-text("Misiones")');
await page.fill('#new-quest', 'Entregar el trabajo de Historia');
await moreOpts();
await page.click('#new-quest-deadline');
check(await seen('.pop-date .pop-chip:has-text("Mañana")'), 'la fecha límite abre su selector con atajos');
await page.click('.pop-date .pop-chip:has-text("Mañana")');
check(await seen('#new-quest-deadline:has-text("Mañana")'), 'el botón dice la fecha en palabras');
await page.click('[data-tour="quest-add"] button:has-text("Crear")');
check(await seen('.item:has-text("Entregar el trabajo de Historia") .due-soon:has-text("vence mañana")'), 'misión con fecha límite: «vence mañana»');
await page.click('[role=radio]:has-text("Calendario")');
check(await seen('.cal-day.sel.today') && !(await page.$('.cal-grid .cal-q')), 'en la cuadrícula del calendario solo hay eventos (las misiones no)');
await page.click('.cal-day[aria-label^="5 oct"]');
check(await seen('.cal-add-fold .fold-btn:has-text("5 oct")') && !(await page.$('.cal-tasks .item')), 'pulsar un día lo elige; sus misiones siguen plegadas');
check(!(await page.$('#cal-day-h')) && !(await page.$('.ev-form')), 'debajo del calendario no hay lista de eventos del día, solo el botón de añadir');
check(await seen('.cal-tasks-head:has-text("1")'), 'el panel plegado dice cuántas misiones hay ese día');
await page.click('.cal-tasks-head');
check(await seen('.cal-tasks .item:has-text("Entregar el trabajo")'), 'al abrir el panel se ven las misiones que vencen ese día');
await page.fill('.cal-add #new-quest', 'Repasar Física');
await page.click('.cal-add button:has-text("Crear")');
check(await seen('.cal-tasks .item:has-text("Repasar Física")'), 'crear una misión desde el calendario le pone esa fecha');
await page.screenshot({ path: `${out}/02b-calendar.png`, fullPage: true });
await page.click('[role=radio]:has-text("Lista")');
for (const t of ['Entregar el trabajo de Historia', 'Repasar Física']) await questAction(t, 'Borrar');
await page.fill('#new-quest', 'Leer la prensa');
await moreOpts();
await page.click('#new-quest-repeat');
await page.click('.pop-repeat .pop-chip:has-text("Lunes a viernes")');
check(await seen('#new-quest-repeat:has-text("Lunes a viernes")'), 'repetir: el botón dice los días');
await page.click('[data-tour="quest-add"] button:has-text("Crear")');
check(await seen('.item:has-text("Leer la prensa") .repeat-tag:has-text("Lunes a viernes")'), 'la misión muestra que se repite');
await page.click('button[aria-label="Partir Leer la prensa en submisiones"]');
await page.fill('[aria-label="Nueva submisión de Leer la prensa"]', 'Titulares');
await page.press('[aria-label="Nueva submisión de Leer la prensa"]', 'Enter');
await page.fill('[aria-label="Nueva submisión de Leer la prensa"]', 'Opinión');
await page.press('[aria-label="Nueva submisión de Leer la prensa"]', 'Enter');
check(await seen('.item.has-sub:has-text("Leer la prensa") .tree-count:has-text("0/2")'), 'una misión se parte en submisiones');
await page.click('button[aria-label="Completar Titulares"]');
check(await seen('.item.has-sub:has-text("Leer la prensa") .tree-count:has-text("1/2")'), 'cerrar una submisión cuenta en la de arriba');
check(!(await page.isVisible('.item:has-text("Leer la prensa") .repeat-tag')), 'una misión con submisiones deja de repetirse');
// deshacerla devuelve su XP (las cuentas de XP de más abajo no la incluyen)
await page.click('.item:has-text("Titulares") button:has-text("Deshacer")');
check(await seen('.item.has-sub:has-text("Leer la prensa") .tree-count:has-text("0/2")'), 'deshacer una submisión la vuelve a abrir');
await page.screenshot({ path: `${out}/02d-step-due.png` });
await questAction('Leer la prensa', 'Borrar');
// Misiones prehechas: añadir una con un toque y guardar una propia
await page.click('button.templates-open');
await page.click('.templates-tabs [role=tab]:has-text("Personas")');
await page.click('button[aria-label="Añadir Hablar con alguien nuevo"]');
check(await seen('.item:has-text("Hablar con alguien nuevo")') && await seen('.template-row:has-text("Hablar con alguien nuevo") button:has-text("Otra")'), 'una misión prehecha se añade con un toque');
await page.click('.templates-tabs [role=tab]:has-text("Mías")');
await page.fill('#new-template', 'Clase de violín');
await page.click('.template-new button:has-text("Guardar plantilla")');
check(await seen('.templates-list .template-row:has-text("Clase de violín")') && await seen('[role=tab]:has-text("Mías · 1")'), 'se puede guardar una plantilla propia');
await page.screenshot({ path: `${out}/02c-templates.png`, fullPage: true });
await page.click('button[aria-label="Borrar plantilla Clase de violín"]');
check(await seen('[data-testid="sure-dialog"]:has-text("¿Borrar la plantilla")'), 'borrar pide «¿Seguro?»');
await page.click('[data-testid="sure-dialog"] button:has-text("Cancelar")');
check(await seen('button[aria-label="Borrar plantilla Clase de violín"]'), 'cancelar no borra nada');
await page.click('button[aria-label="Borrar plantilla Clase de violín"]');
await sure();
await questAction('Hablar con alguien nuevo', 'Borrar');
await page.click('button.templates-open');
await page.click('.nav-item:has-text("Hoy")');

// 3. Completar misión → XP
await page.click('.nav-item:has-text("Misiones")');
await page.click('button[aria-label="Completar Responder emails"]');
check(await seen('.toast:has-text("+20 XP")'), 'toast +20 XP');
check(await seen('.achv-pop:has-text("Primer Juramento")'), 'logro épico al completar la primera misión');
await page.screenshot({ path: `${out}/03b-logro.png` });
await page.click('.achv-pop');
check(await seen('.nav-version:has-text("Excelsior RPG") .ver-tag:has-text("V3.")'), 'la versión de la app se ve en una esquina');
await page.click('.nav-item:has-text("Hoy")');
check((await page.textContent('.hero-line .levelbar-foot')).includes('20 / 100'), 'la fila del personaje en Hoy marca 20/100 XP');

// 4. Deep Work vinculado a la misión principal (45 min simulados)
await page.click('button:has-text("Empezar Deep Work")');
await page.click('button.mode-card:has-text("Sesión libre")');
check(await seen('.phase-pill:has-text("Foco")'), 'cronómetro libre en marcha');
await page.clock.fastForward('50:10');
await page.waitForTimeout(300);
check((await page.textContent('.ring-time')).startsWith('50:1'), 'cronómetro marca 50:1x');
check(!(await page.isVisible('button:has-text("Me distraje")')), 'sin botón «Me distraje» durante la sesión');
await page.screenshot({ path: `${out}/02-timer.png` });
await page.click('text=Terminar sesión');
check(await seen('[aria-labelledby="rate-h"] [aria-label="¿Te distrajiste?"]'), 'al terminar pregunta si te distrajiste');
await page.click('[aria-labelledby="rate-h"] .rate-chips button:has-text("5 min")');
check(await seen('text=45 min de foco · +45 XP'), 'la distracción se resta: 45 min, +45 XP');
check(await seen('.result >> text=90 %'), 'resumen muestra 90 % de foco real');
await page.click('[aria-labelledby="rate-h"] button:has-text("Listo")');
await page.click('button:has-text("Completar «Terminar el tema 3 de Física»")');
// 20 + 45 + 50 = 115 → nivel 2
check(await seen('#lvl-h:has-text("Nivel 2")'), 'sube a nivel 2');
await page.screenshot({ path: `${out}/03-levelup.png` });
await page.click('.levelup button');

// 5. Hábitos
await page.click('.nav-item:has-text("Hoy")');
await page.click('button[aria-label="Completar Leer"]');
check(await seen('.toast:has-text("+10 XP")'), 'hábito +10 XP');
await page.emulateMedia({ colorScheme: 'dark' });
await page.waitForTimeout(500);
await page.screenshot({ path: `${out}/04-dashboard.png`, fullPage: true });
await page.emulateMedia({ colorScheme: 'light' });

// 5b. Atributos y avatar: Diaria ⚔️3 + 45 min de «Terminar el tema 3» (teoría: ⚔️11,3 🧠22,5) + Principal (⚔️5 🔨5) + Leer (🧠3)
await page.click('.nav-item:has-text("Personaje")');
const attr = async (name) => (await page.textContent(`.attr:has-text("${name}") .attr-xp`)).trim();
check(await attr('Voluntad') === '19,3 XP', 'Voluntad 19,3 XP (con decimales)');
check(await attr('Maestría') === '5 XP', 'Maestría 5 XP (el Deep Work de un tema es teoría)');
check(await attr('Sabiduría') === '25,5 XP', 'Sabiduría 25,5 XP (Deep Work de estudio)');
check((await page.textContent('.path-detail')).includes('Iniciado') && (await page.textContent('.path-detail-state')).includes('0/2 requisitos'), 'avatar: siguiente es Iniciado (nivel 3 + 3 días)');
const order = await page.$$eval('.screen > *', (els) => els.map((e) => e.className.split(' ')[0] + (e.className.includes('avatar') ? ':avatar' : '')));
console.log('orden Home:', order.join(' > '));

// 6. Guardado: recargar conserva todo
await page.reload();
await page.waitForSelector('.levelbar');
check((await page.textContent('.levelbar .levelbar-foot')).includes('25 / 200'), 'tras recargar: 125 XP total (nivel 2, 25/200)');

// 7. Volver al día siguiente: racha y progreso
await page.clock.fastForward('24:00:00');
await page.reload();
await page.click('.nav-item:has-text("Hoy")');
check(await seen('.chronicle:has-text("La semana pasada ganaste")'), 'el lunes aparece la crónica semanal');
check(!(await page.isVisible('.chronicle:has-text("Aceptar el reto")')), 'sin la Arena desbloqueada, la crónica no propone bosses');
await page.screenshot({ path: `${out}/04b-chronicle.png` });
await page.click('.chronicle button:has-text("Entendido")');
check(!(await page.$('.chronicle')), 'la crónica se cierra hasta la semana siguiente');
await page.click('.nav-item:has-text("Personaje")');
check((await page.$$('.hero-path .path-node')).length === 10, 'camino del héroe con 10 avatares en el mapa');
check(await seen('.hero-card .portrait.tier-0'), 'retrato con el aro de Aprendiz');
await page.click('.path-node:has-text("Titán")', { force: true }); // el aro gira: nunca está «quieto»
check(await seen('.path-detail:has-text("Titán") >> text=Más adelante'), 'pulsar un avatar del camino muestra sus requisitos');
check(await seen('text=125 XP global en total'), 'personaje muestra 125 XP totales');
check(await seen('.chart-sub:has-text("125 XP en 30 días")'), 'gráfica de XP: 125 XP en 30 días');
check((await page.$$('.day-strip rect')).length === 30, 'Actividad: un calendario con un cuadrado por día bajo la gráfica');
check(await seen('.day-strip rect.heat-4') && await seen('.day-strip rect.today.heat-0'), 'ayer brilla al máximo y hoy (sin XP) está vacío');
check(await seen('.chart-sub:has-text("racha")'), 'Actividad muestra días activos y rachas');
await page.click('[role=radio]:has-text("Todo")');
check(await seen('.chart-sub:has-text("125 XP en")') && (await page.$$('.day-strip rect')).length >= 7, 'Actividad «Todo»: todos los días desde el principio');
await page.click('[role=radio]:has-text("7 días")');
check(await seen('.chart-sub:has-text("en 7 días")'), 'la gráfica cambia a 7 días');
await page.hover('.chart svg rect[fill="transparent"]', { position: { x: 5, y: 60 } });
check(await seen('.chart-tip'), 'crosshair con tooltip al pasar por la gráfica');
await page.mouse.move(0, 0);
await (await page.$('section:has(#xp-chart-h)')).screenshot({ path: `${out}/05c-activity.png` });
await page.click('.path-node:has-text("Iniciado")', { force: true });
check(await seen('.path-reqs li:has-text("Nivel global 3")'), 'Personaje muestra los requisitos del siguiente avatar');
await page.screenshot({ path: `${out}/05-character.png`, fullPage: true });

// 7a. Metas del siguiente avatar
await page.fill('#goal-name', 'Hablar con desconocidos');
await page.fill('#goal-start', '0');
await page.fill('#goal-target', '10');
await page.fill('#goal-unit', 'personas');
await page.click('.goal-form button:has-text("Añadir")');
await page.click('.goal button:has-text("+1")');
check(await seen('.goal >> text=1 / 10 personas'), 'meta personal suma +1');
await page.click('.path-node:has-text("Iniciado")', { force: true });
check(await seen('.path-reqs li:has-text("Hablar con desconocidos")'), 'la meta aparece como requisito del avatar');
await page.screenshot({ path: `${out}/05b-goals.png`, fullPage: true });

// 7a2. Reinos: cada tarea es una construcción. Se abren en el nivel 3 (300 XP): 125 + 180 min de foco.
await page.click('.nav-item:has-text("Reinos")');
check(await seen('.locked-screen:has-text("nivel 3")'), 'en nivel 2 los Reinos siguen bloqueados');
await deepWork(180, true);
check(await seen('.unlock-line:has-text("Reinos")'), 'subir a nivel 3 anuncia los Reinos desbloqueados');
check(!(await page.$('.unlock-line:has-text("Ritual")')), 'Iniciado aún no tiene el ritual (falta la meta personal)');
await page.click('.levelup button:has-text("Ir a Reinos")');
check(await seen('.tour .tour-title:has-text("Los Reinos")'), 'al abrir Reinos por primera vez, Hiperión la presenta');
await page.click('.tour button:has-text("Siguiente")');
check(await seen('[data-tour="kingdom-add"].tour-target'), 'el tutorial de Reinos señala dónde fundar');
await page.click('.tour button:has-text("Siguiente")');
check(await seen('[data-tour="health"].tour-target'), 'y presenta el Reino de la Salud');
await page.click('.tour button:has-text("¡A por ello!")');
await page.fill('#new-kingdom', 'Reino de la Programación');
await page.click('button:has-text("Fundar")');
check(await seen('.kingdom .kingdom-due-add'), 'el reino ofrece poner fecha objetivo');
await page.click('button[aria-label="Renombrar Reino de la Programación"]');
await page.fill('[aria-label="Nuevo nombre del reino"]', 'Reino del Código');
await page.click('.kingdom-rename button:has-text("Guardar")');
check(await seen('.kingdom-name:has-text("Reino del Código")'), 'un reino se puede renombrar');
await page.click('button[aria-label="Renombrar Reino del Código"]');
await page.fill('[aria-label="Nuevo nombre del reino"]', 'Reino de la Programación');
await page.press('[aria-label="Nuevo nombre del reino"]', 'Enter');
// 2026-11-25: el reino es la estantería; las construcciones van en sus ciudades.
check(await seen('.realm-iso') && !(await page.$('.kingdom [aria-label="Nueva construcción"]')), 'un reino nuevo es su mapa de ciudades, sin construcciones propias');
await page.fill('#new-city', 'Calculadora');
await page.click('button:has-text("Fundar ciudad"):not(.district-label)');
await page.waitForSelector('.kingdom [aria-label="Nueva construcción"]');
await page.fill('.kingdom input', 'Terminar una calculadora');
await page.click('.kingdom [role=radio]:has-text("Forja")'); // V3.5: el edificio va por atributo y el tamaño por impacto
await page.click('.kingdom button[aria-label^="Tamaño de la construcción"]');
await page.click('.pop-impact-opt.imp-alto');
await page.click('.kingdom button:has-text("Construir")');
await page.fill('.kingdom input', 'Aprender Git');
await page.click('.kingdom button:has-text("Construir")');
check(await seen('.kingdom-stage:has-text("Campamento")') && await seen('.kingdom-count:has-text("2 por construir")'), 'reino con 2 cimientos: Campamento');
await page.waitForSelector('.city-scene .scaffold');
await page.click('button[aria-label="Completar Terminar una calculadora"]');
check(await seen('.toast:has-text("+50 XP")'), 'construir la torre da +50 XP');
check(await seen('.kingdom-stage:has-text("Aldea")') && await seen('.kingdom-count:has-text("1 por construir")'), 'con una construcción el reino pasa a Aldea 1/2');
check(await seen('.city-scene .bld.built') && !(await page.$('.city-scene .palisade')), 'la ciudad dibuja la construcción; la empalizada llega con 3 (Villa)');
await page.click('.kingdom-back button:has-text("Reino de la Programación")');
check(await seen('.district-label:has-text("Calculadora")'), 'la ciudad sale como barrio en el mapa de su reino');
await page.click('.kingdom-back button:has-text("Mapa del reino")');
check(await seen('.realm') && !(await page.$('.kingdom')), 'el mapa se ve solo, sin las ciudades debajo');
check(await seen('.kingdom-node[aria-label*="Aldea, 1 construcciones"]'), 'el mapa muestra el reino como Aldea con 1 construcción');
check(await seen('.realm .chart-sub:has-text("1/2 construcciones en 1 reino")'), 'el mapa cuenta 1/2 construcciones en 1 reino');
await page.click('.kingdom-node');
check(await seen('.kingdom .kingdom-name:has-text("Reino de la Programación")') && await seen('.realm-iso'), 'pulsar el reino en el mapa abre su propia vista, con el mapa de sus ciudades desde arriba');
await page.evaluate(() => window.scrollTo(0, 0));
await page.screenshot({ path: `${out}/08-kingdom.png`, fullPage: true });

// 7a3. Atributo elegido a mano al crear un hábito
await page.click('.nav-item:has-text("Hábitos")');
await page.fill('#new-habit', 'Tocar la guitarra');
await page.click('[data-tour="habits"] .customize');
await page.fill('#new-habit-xp', '15');
await page.fill('#new-habit-creacion', '5');
await page.click('[data-tour="habits"] button:has-text("Añadir")');
await page.click('.habit-open:has-text("Tocar la guitarra")'); // XP, atributos y Editar van dentro del hábito abierto
check(await seen('.item:has-text("Tocar la guitarra") .rewards[aria-label="+2 Voluntad, +5 Impacto"]'), 'hábito a medida con varios atributos: +2 Voluntad, +5 Impacto');
check(await seen('.item:has-text("Tocar la guitarra") .xp-tag:has-text("+15 XP")'), 'hábito a medida da +15 XP');
await page.click('button[aria-label="Editar Tocar la guitarra"]');
await page.fill('[id$="-conexion"]', '3');
await page.click('.inline-edit button:has-text("Guardar")');
check(await seen('.item:has-text("Tocar la guitarra") .rewards[aria-label="+2 Voluntad, +3 Conexión, +5 Impacto"]'), 'editar un hábito añade otro atributo');

// 7a4. Arena: boss y tienda
await page.click('.nav-item:has-text("Arena")');
check(await seen('.locked-screen:has-text("nivel 5")'), 'en nivel 3 la Arena sigue bloqueada');
// La Arena se abre en el nivel 5 (1000 XP): sesiones largas de Deep Work hasta llegar.
await deepWork(240);
await deepWork(240);
await deepWork(180, true);
check(await seen('.unlock-line:has-text("Arena")'), 'subir a nivel 5 anuncia la Arena desbloqueada');
await page.click('.levelup button:has-text("Ir a Arena")');
check(await seen('.tour .tour-title:has-text("La Arena")'), 'Hiperión presenta la Arena');
await page.click('.tour button:has-text("Saltar")');
const coins = async () => Number((await page.textContent('.arena-coins .coins, #shop .panel-head .coins')).replace(/[^0-9-]/g, ''));
const before = await coins();
check(before >= 25, `hay monedas para gastar (${before})`);
check(await seen('.saga:has-text("Saga del Héroe") .boss-template.locked:has-text("Medusa"):has-text("Nivel 8")'), 'Medusa aparece en silueta: «Nivel 8»');
for (const s of await page.$$('.saga-toggle[aria-expanded="false"]')) await s.click(); // V3.5: sagas plegables
check(await seen('.boss-template.locked:has-text("Tifón"):has-text("Nivel 30")'), 'Tifón, el jefe final, espera al nivel 30');
check((await page.$$('.boss-template:not(.locked) button:has-text("Invocar")')).length === 4, 'en nivel 5 hay 4 bosses para invocar');
await page.click('.boss-template:has-text("Hidra de la Procrastinación") button:has-text("Invocar")');
check(await seen('.summon-intro:has-text("Hidra de la Procrastinación")'), 'invocar la Hidra lanza su presentación');
await page.waitForTimeout(1400);
await page.screenshot({ path: `${out}/09a-summon.png` });
await page.click('.summon-intro button:has-text("¡Al combate!")');
check(!(await page.$('.summon-intro')), 'la presentación se cierra');
check(await seen('.boss:has-text("Hidra de la Procrastinación")'), 'invocar la Hidra');
check(await seen('.boss-template.fighting:has-text("Hidra") >> text=En combate'), 'la Hidra figura en combate en su saga');
await page.evaluate(() => window.scrollTo(0, 0));
check(!(await page.$('#shop')) && !(await page.$('.boss-lore')), 'la Arena ya no lleva la tienda debajo y el boss va sin la cita larga');
check(await seen('.arena-top .arena-coins .coins') && await seen('.arena-top .shop-jump'), 'las monedas y el botón Tienda van arriba, junto al título de la Arena');
check(!(await page.$('.info-pop')) && !(await page.$('.rules-fold')), 'las reglas de la Arena no ocupan sitio hasta pulsar la ⓘ');
await page.click('.arena-top .info-dot');
await page.waitForTimeout(300);
await page.screenshot({ path: `${out}/09-arena-info.png` });
check(await page.evaluate(() => { const a = document.querySelector('.arena-top .shop-jump').getBoundingClientRect(); const b = document.querySelector('.top-actions').getBoundingClientRect(); return a.right <= b.left || a.top >= b.bottom; }), 'el botón Tienda no queda debajo de ⚙ y el altavoz');
check(await seen('.info-pop:has-text("Un boss es un reto con plazo")') && await seen('.info-pop:has-text("por XP")'), 'la ⓘ de la Arena enseña las reglas y de dónde salen las monedas');
await page.keyboard.press('Escape');
check(!(await page.$('.info-pop')), 'Escape cierra la ⓘ');
await page.click('.arena-top .info-dot');
await page.click('.arena-top .screen-title');
check(!(await page.$('.info-pop')), 'pulsar fuera cierra la ⓘ');
await page.click('.arena-top .shop-jump');
check(await seen('#shop') && !(await page.$('.bosses-panel')), 'el botón Tienda abre la tienda en su propia vista');
await (await page.$('#shop')).screenshot({ path: `${out}/09b-shop.png` });
check(await seen('.shop-next:has-text("Tu próximo premio")'), 'la tienda señala el próximo premio');
await page.click('.shop-filter button:has-text("Premios grandes")');
check(await seen('.reward:has-text("Día libre sin culpa")') && !(await page.isVisible('.reward:has-text("Ver un episodio de una serie")')), 'filtrar la tienda por «Premios grandes»');
await page.click('.shop-filter button:has-text("Todo")');
await page.click('button[aria-label="Canjear Ver un episodio de una serie por 25 monedas"]');
check(await seen('.toast:has-text("guardado en tu cofre")'), 'canjear una recompensa la guarda en el cofre');
check(await coins() === before - 25, 'el canje resta 25 monedas');
check(!(await page.$('.purchase')) && await seen('.purchases-fold .fold-btn:has-text("Historial de canjes")'), 'el historial de canjes va plegado tras un botón');
await page.click('.purchases-fold .fold-btn');
check(await seen('.purchase:has-text("Ver un episodio de una serie"):has-text("en el cofre")'), 'el canje queda en el historial, en el cofre');
check(await seen('.chest-item:has-text("Ver un episodio de una serie")'), 'el cofre muestra el premio sin usar');
await page.click('.chest-item:has-text("Ver un episodio de una serie") button:has-text("Usar")');
check(await seen('.toast:has-text("A disfrutar de Ver un episodio")'), 'usar el premio');
check(!(await page.isVisible('.chest')) && await seen('.purchase:has-text("usado el")'), 'el premio usado sale del cofre y queda como usado');
await page.click('.kingdom-back button:has-text("Arena")');
check(await seen('.bosses-panel') && !(await page.$('#shop')), '«Arena» vuelve de la tienda a los bosses');
await page.click('.nav-item:has-text("Hábitos")');
await page.click('button[aria-label="Completar Tocar la guitarra"]');
check(await seen('.toast:has-text("HP a Hidra")'), 'completar un hábito golpea a la Hidra');
await page.click('.nav-item:has-text("Arena")');
const hp = (await page.textContent('.boss .boss-hp')).replace(/\./g, '').match(/(\d+)\s*\/\s*(\d+)/);
check(hp && Number(hp[2]) - Number(hp[1]) === 15, `la Hidra pierde 15 HP con el hábito (${hp?.[0]}; su vida va a tu ritmo)`);
if (await page.$('.boss .log-fold')) {
  check(!(await page.$('.boss .combat-log')), 'el registro del combate va plegado');
  await page.click('.boss .log-fold .fold-btn');
  check(await seen('.boss .combat-log'), 'el botón abre el registro del combate');
}
await page.waitForTimeout(1500);
await page.screenshot({ path: `${out}/09-arena.png`, fullPage: true });
await page.setViewportSize({ width: 390, height: 844 });
await page.waitForTimeout(300);
check(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), 'la Arena en móvil no tiene scroll horizontal');
await page.screenshot({ path: `${out}/09c-arena-mobile.png`, fullPage: true });
await page.evaluate(() => window.scrollTo(0, 0));
await page.click('.arena-top .info-dot');
check(await page.evaluate(() => { const r = document.querySelector('.info-pop').getBoundingClientRect(); return r.left >= 0 && r.right <= innerWidth; }), 'en móvil la ⓘ de la Arena cabe en la pantalla');
await page.waitForTimeout(300);
await page.screenshot({ path: `${out}/09d-arena-info-mobile.png` });
await page.keyboard.press('Escape');
await page.setViewportSize({ width: 1280, height: 860 });

// 7a5. Tema y copia de seguridad, en la rueda de ajustes
await page.click('button[aria-label="Ajustes"]');
check(await seen('h1:has-text("Ajustes")'), 'la rueda abre Ajustes');
await page.click('section:has(#news-hist-h) .fold-toggle'); // Novedades va plegado
await page.click('.news-row:has-text("v2.0")');
check(await seen('.news-detail:has-text("Amigos")') && await seen('.news-row:has-text("3 de noviembre de 2026")'), 'Ajustes tiene el historial de novedades (V2 del 3 de noviembre)');
await page.click('.news-detail button:has-text("Ver el aviso")');
check(await seen('.news-dialog h2:has-text("La era social")'), 'el aviso de novedades se puede ver');
await page.screenshot({ path: `${out}/20-news.png` });
await page.click('.news-dialog button.primary');
await page.click('.app-version .version-btn');
const curVer = (await import('node:fs')).readFileSync('src/version.ts', 'utf8').match(/APP_VERSION = '([^']+)'/)[1];
check(await seen(`.news-center .news-index-item.on:has-text("v${curVer}")`), 'pulsar la versión abre el índice de novedades en la versión actual');
check(await page.locator('.news-index-group').count() === 3, 'el índice agrupa por versión entera (3.0, 2.0, 1.0)');
await page.click('.news-index-subhead:has-text("Actualizaciones 1.x")');
check(await page.locator('.news-index-item.sub').count() === 18, 'las actualizaciones 1.x salen en su subapartado');
await page.click('.news-index-item:has-text("v1.18")');
check(await seen('.news-center-detail:has-text("55 logros")'), 'pulsar una versión enseña todo lo que trajo');
await page.screenshot({ path: `${out}/21-news-index.png` });
await page.click('.news-center button[aria-label="Cerrar"]');
check(!(await quick('.news-dialog')), 'y se cierra');
await page.click('.theme-swatch:has-text("Olimpo")');
check((await page.evaluate(() => getComputedStyle(document.documentElement).getPropertyValue('--c1').trim())) === '#ffd166', 'el tema Olimpo cambia los colores');
await page.screenshot({ path: `${out}/10-theme.png`, fullPage: true });
const [download] = await Promise.all([page.waitForEvent('download'), page.click('button:has-text("Exportar partida")')]);
const backupPath = `${out}/backup.json`;
await download.saveAs(backupPath);
await page.setInputFiles('input[type=file]', backupPath);
check(await seen('.import-confirm:has-text("Copia de Nicolas")'), 'importar muestra la copia antes de sustituir');
await page.click('button:has-text("Sí, importar")');
await page.waitForSelector('.nav');
check((await page.evaluate(() => getComputedStyle(document.documentElement).getPropertyValue('--c1').trim())) === '#ffd166', 'tras importar se conserva el tema');
await page.click('.nav-item:has-text("Arena")');
check(await seen('.boss:has-text("Hidra")'), 'tras importar se conserva la partida (Hidra activa)');

// 7b. Pomodoro con «¿Qué vas a hacer?»
await page.click('.nav-item:has-text("Deep Work")');
await page.click('.chip-btn:has-text("Lluvia")');
check(await seen('.chip-btn[aria-pressed=true]:has-text("Lluvia")') && await seen('.ambient-dock.folded .dock-toggle'), 'sonido de lluvia de fondo, plegado en un botón');
const dockBox = await page.locator('.ambient-dock').boundingBox();
check(dockBox && dockBox.width <= 48 && dockBox.height <= 48, `plegado no tapa la pantalla (${Math.round(dockBox?.width)}×${Math.round(dockBox?.height)} px)`);
await page.click('.ambient-dock .dock-toggle');
check(await seen('.ambient-dock.open:has-text("Lluvia")') && await seen('.ambient-dock .dock-vol'), 'al pulsarlo se abren el nombre, parar y el volumen');
await page.locator('.panel.ambient').screenshot({ path: `${out}/09-ambient.png` });
check(await page.$('.ambient-dock iframe.audio-only[src*="RvdF_EB64vA"]') && (await page.$eval('.ambient-dock iframe', (f) => f.getBoundingClientRect().width)) <= 1, 'la lluvia suena con la grabación real, solo audio (sin vídeo)');
await page.click('.ambient-source [role=radio]:has-text("Sintetizado")');
check(!(await page.$('.ambient-dock iframe')) && await seen('.ambient-dock:has-text("Lluvia")'), 'en «Sintetizado» la lluvia sigue sonando sin YouTube');
await page.click('.ambient-source [role=radio]:has-text("Grabación real")');
await page.click('.ambient-dock button[aria-label="Parar sonido de fondo"]');
await page.fill('#ambient-link', 'https://www.youtube.com/watch?v=jfKfPfyJRdk');
check(await page.isEnabled('.ambient-link button:has-text("Reproducir")'), 'acepta un enlace de YouTube');
await page.fill('#dw-intent', 'Ejercicios de derivadas');
check(await seen('.dw-area:has-text("Maestría")'), '«¿Qué vas a hacer?» deduce que es práctica (Maestría)');
await page.click('[role=radio]:has-text("50 / 10")');
await page.click('button:has-text("Empezar Pomodoro")');
check(await seen('.focus-label:has-text("Ejercicios de derivadas")') && await seen('.eyebrow:has-text("Pomodoro 1")'), 'Pomodoro en marcha con lo que vas a hacer');
await page.clock.fastForward('50:02');
await page.waitForTimeout(500);
check(await seen('.phase-pill:has-text("Descanso")') && (await page.$$('.pomo-dots i.on')).length === 1, 'al acabar los 50 min empieza el descanso y cuenta 1 pomodoro');
await page.clock.fastForward('10:01');
await page.waitForTimeout(500);
check(await seen('.phase-pill:has-text("Descanso terminado")'), 'avisa cuando acaba el descanso');
await page.screenshot({ path: `${out}/09-pomodoro.png` });
await page.click('button:has-text("Siguiente pomodoro")');
check(await seen('.eyebrow:has-text("Pomodoro 2")'), 'empieza el segundo pomodoro');
await page.click('text=Terminar sesión');
check(await seen('text=50 min de foco · +50 XP'), 'Pomodoro: el descanso no da XP (50 min, +50 XP)');
check(await seen('.result:has-text("Ejercicios de derivadas")'), 'la sesión se llama como lo que ibas a hacer');
if (await quick('#rate-h')) await page.click('[aria-labelledby="rate-h"] button:has-text("Omitir")');

// 7b2. Corregir una sesión que se quedó encendida: solo se puede quitar tiempo
await page.click('button.session-fix');
const realEnd = await page.inputValue('#session-end');
const [eh, em] = realEnd.split(':').map(Number);
const later = (eh * 60 + em + 1) % 1440;
await page.fill('#session-end', `${String(Math.floor(later / 60)).padStart(2, '0')}:${String(later % 60).padStart(2, '0')}`);
check(await seen('.session-edit .error-text'), 'no deja poner un fin después de que se parase el reloj');
await page.fill('#session-end', realEnd);
await page.fill('#session-minutes', '20');
check(await seen('.session-edit-diff:has-text("+20 XP")'), 'la corrección enseña el XP que quedará');
await page.screenshot({ path: `${out}/09-session-edit.png` });
await page.click('.session-edit button:has-text("Guardar")');
check(await seen('text=20 min de foco · +20 XP') && await seen('.toast:has-text("-30 XP")'), 'corregir la sesión rehace el XP (50 → 20 min, −30 XP)');
await page.click('.session-row:has-text("Ejercicios de derivadas") button[aria-label^="Corregir"]');
await page.fill('#session-minutes', '50');
await page.click('.session-edit button:has-text("Guardar")');
check(await seen('text=50 min de foco · +50 XP') && await seen('.session-row:has-text("corregida")'), 'se puede volver a subir hasta lo medido');
await page.click('.nav-item:has-text("Misiones")');
if (await page.isVisible('.calendar')) await page.click('[role=radio]:has-text("Lista")');
check(await seen('.quest-history .fold-btn:has-text("Historial de misiones")') && !(await page.$('.quest-history .history-day')), 'las misiones completadas van en un historial plegado');
await page.click('.quest-history .fold-btn');
check(await seen('.quest-history .history-day-h') && await seen('.quest-history .item:has-text("Responder emails")'), 'al abrirlo salen las completadas por días');
await page.click('[role=radio]:has-text("Calendario")');
await page.click('.cal-views [role=radio]:text-is("Día")');
await page.click('.cal-head button:has-text("Hoy")');
for (let i = 0; i < 3 && !(await page.$('.tg-day .tg-session')); i++) await page.click('.cal-head button[aria-label$="anterior"]');
await page.click('.tg-day .tg-session >> nth=0');
check(await seen('.sheet #session-minutes'), 'una sesión de Deep Work del calendario se puede corregir');
await page.screenshot({ path: `${out}/17b-calendar-session.png` });
await page.keyboard.press('Escape');
await page.click('.cal-views [role=radio]:has-text("Mes")');

// 7c. Modo admin: con contraseña, partida de pruebas con todo desbloqueado, sin tocar la real
const realLevel = (await page.textContent('.nav-me-sub')).match(/Nv \d+/)[0];
await page.click('button[aria-label="Ajustes"]');
await page.click('button:has-text("Avanzado")');
await page.fill('#admin-pw', 'no-es-la-buena');
await page.click('button:has-text("Entrar en modo admin")');
check(await seen('text=Contraseña incorrecta.'), 'el modo admin pide contraseña y rechaza una incorrecta');
check(!(await page.$('.admin-bar')), 'con contraseña incorrecta no entra');
if (process.env.ADMIN_PW) {
  await page.fill('#admin-pw', process.env.ADMIN_PW);
  await page.click('button:has-text("Entrar en modo admin")');
} else {
  console.log('aviso: sin ADMIN_PW, se entra en modo admin a mano');
  await page.evaluate(() => { localStorage.setItem('excelsior:admin-mode', '1'); location.reload(); });
}
await page.waitForSelector('#hero-name');
await page.fill('#hero-name', 'Pruebas');
await page.click('text=Crear personaje');
check(await seen('.admin-bar'), 'modo admin: barra visible y partida de pruebas nueva');
await page.click('.tour button:has-text("Saltar")');
check(!(await page.$('.nav-item.locked')), 'modo admin: todas las secciones desbloqueadas');
await page.click('button[aria-label="Ajustes"]');
await page.click('.admin-panel button:has-text("+2000 XP")');
check(await seen('.levelup'), 'modo admin: +2000 XP sube de nivel');
await page.click('.levelup button.primary');
if (await seen('.tour')) await page.click('.tour button:has-text("Saltar")');
await page.click('button[aria-label="Ajustes"]');
await page.fill('#admin-level', '9');
await page.click('.admin-panel button:has-text("Saltar al nivel")');
check(await seen('#lvl-h:has-text("Nivel 9")'), 'modo admin: saltar al nivel 9');
await page.click('.levelup button.primary');
if (await seen('.tour')) await page.click('.tour button:has-text("Saltar")');

// 7d. Rituales: cumplir los requisitos no asciende solo; Hiperión hace el ritual
await page.click('button[aria-label="Ajustes"]');
await page.click('.admin-panel button:has-text("7 días")');
check(await seen('.toast:has-text("Ritual disponible: Iniciado")'), 'simular 7 días cumple Iniciado y avisa del ritual');
await page.click('.nav-item:has-text("Personaje")');
check(await seen('.nav-item:has-text("Personaje") .nav-new:has-text("ritual")'), 'Personaje marca el ritual pendiente');
check((await page.textContent('.hero-title')).includes('Aprendiz'), 'sin ritual sigues siendo Aprendiz');
await page.click('.path-detail .ritual-cta');
check(await seen('.ritual:has-text("Ritual de ascensión")'), 'se abre el ritual con Hiperión');
await page.click('.ritual button:has-text("Empezar")');
check(await page.isDisabled('.ritual button:has-text("Siguiente")'), 'no se avanza sin responder');
await page.fill('#ritual-answer', 'Quiero dejar de posponer mi proyecto.');
await page.click('.ritual button:has-text("Siguiente")');
await page.fill('#ritual-answer', 'Programo 3 horas cada mañana y entreno.');
await page.click('.ritual button:has-text("Siguiente")');
check(await seen('.ritual:has-text("objetivos medibles a 3 meses")'), 'el Ritual del Iniciado pide objetivos a 3 meses');
check(await page.isDisabled('.ritual button:has-text("Siguiente")'), 'hace falta al menos un objetivo');
await page.fill('[aria-label="Objetivo 1"]', 'Ahorrar');
await page.fill('[aria-label="Valor actual del objetivo 1"]', '0');
await page.fill('[aria-label="Meta del objetivo 1"]', '1500');
await page.fill('[aria-label="Unidad del objetivo 1"]', '€');
await page.screenshot({ path: `${out}/12-ritual.png` });
await page.click('.ritual button:has-text("Siguiente")');
check(await seen('.oath:has-text("Juro encender la llama")'), 'el ritual termina con un juramento');
await page.click('.ritual button:has-text("Lo juro")');
check(await seen('#ascend-h:has-text("Ahora eres Iniciado")'), 'ceremonia: asciendes a Iniciado');
await page.screenshot({ path: `${out}/13-ascension.png` });
await page.click('.ascension button:has-text("Continuar")');
check((await page.textContent('.hero-title')).includes('Iniciado'), 'el personaje ya dice Iniciado');
check(await seen('#timed-goals-h') && await seen('.goal:has-text("Ahorrar") >> text=quedan 90 días'), 'Objetivos a 3 meses con cuenta atrás');
check(await seen('.goal:has-text("Ahorrar") >> text=requisito de Forjador'), 'los objetivos cuentan para Forjador');
check(await seen('.journal:has-text("Quiero dejar de posponer mi proyecto.")'), 'Tu camino guarda tus respuestas');
await page.screenshot({ path: `${out}/14-camino.png`, fullPage: true });

// 7e. Revisión de Hiperión al día 30 de los objetivos
for (let i = 0; i < 4; i++) await page.clock.fastForward(8 * 24 * 3600 * 1000); // 32 días, en tramos (el reloj no admite saltos tan grandes)
await page.reload();
await page.click('.nav-item:has-text("Hoy")');
check(await seen('.review-banner:has-text("Día 30")'), 'a los 30 días Hiperión pide revisar los objetivos');
await page.click('.review-banner button:has-text("Revisar")');
await page.fill('[aria-label="Valor actual de Ahorrar"]', '400');
await page.fill('#review-note', 'Gasto demasiado en comida fuera.');
await page.click('.ritual button:has-text("Guardar revisión")');
check(!(await page.$('.review-banner')), 'tras revisar, el aviso desaparece hasta el día 60');
await page.click('.nav-item:has-text("Personaje")');
check(await seen('.goal:has-text("Ahorrar") >> text=400 / 1500'), 'la revisión actualiza el objetivo');

await page.click('button[aria-label="Ajustes"]');
await page.click('.admin-panel button:has-text("Salir del modo admin")');
await page.waitForSelector('.nav');
check(!(await page.$('.admin-bar')) && (await page.textContent('.nav-me-sub')).includes(realLevel), `al salir vuelve la partida real intacta (${realLevel})`);

// 7f. Tu vida real: hábitos semanales, Deep Work por tipo, estado del día y eventos
// Una partida antigua con medidas (peso, dinero) y horas de sueño sigue cargando; esas secciones ya no salen.
await page.evaluate(() => {
  const s = JSON.parse(localStorage.getItem('excelsior:v1'));
  const day = new Date().toISOString().slice(0, 10);
  s.metrics = [{ id: 'm1', name: 'Peso', unit: 'kg', createdAt: Date.now() }];
  s.metricEntries = [{ id: 'x1', metricId: 'm1', day, value: 72.5, at: Date.now() }];
  s.dayLogs = [...(s.dayLogs ?? []), { day: '2026-01-01', at: Date.now(), sleep: 7.5 }];
  localStorage.setItem('excelsior:v1', JSON.stringify(s));
});
await page.reload();
await page.waitForSelector('.nav');
await page.click('.nav-item:has-text("Personaje")');
check(await seen('.attr:has-text("Impacto")') && !(await page.$('#metrics-h')) && !(await page.$('text=Tu estado actual')), 'una partida con medidas antiguas carga y ya no sale «Tu estado actual»');
check(await seen('.attr:has-text("Impacto")'), 'el quinto atributo se llama Impacto');
check(!(await page.$('.achievements')) && !(await page.$('#xp-history-h')), 'en Personaje los logros van plegados y el historial ya no está');
await page.click('.achv-open');
check(await seen('.achievements .achv.got:has-text("Primer Juramento")'), 'el botón Logros de Personaje muestra los logros conseguidos');
await page.click('button[aria-label="Ajustes"]');
check(await seen('#xp-history-h') && !(await page.$('section:has(#xp-history-h) li')), 'el historial de XP está en Ajustes, plegado');
await page.click('section:has(#xp-history-h) .fold-btn');
check((await page.$$('section:has(#xp-history-h) li')).length > 0, 'el botón abre el historial de XP');
await page.click('.nav-item:has-text("Personaje")');
check(!(await page.$('.attr-desc')), 'los atributos son una línea cada uno');
await page.click('.attr-open:has-text("Voluntad")');
check(await seen('.attr-desc:has-text("disciplina")'), 'al pulsar un atributo sale su descripción');
await page.click('.nav-item:has-text("Hábitos")');
await page.fill('#new-habit', 'Gimnasio');
await page.click('#new-habit-freq'); await page.click('.pop-select [data-value="3"]');
await page.click('[data-tour="habits"] button:has-text("Añadir")');
check(await seen('.item:has-text("Gimnasio") .freq-tag:has-text("0/3 esta semana")'), 'hábito 3 veces por semana');
await page.click('button[aria-label="Completar Gimnasio"]');
check(await seen('.item:has-text("Gimnasio") .freq-tag:has-text("1/3 esta semana")'), 'marcarlo suma a la semana');
const habitNames = () => page.$$eval('.item:has(.drag-handle) .item-title', (els) => els.map((e) => e.textContent));
let hn = await habitNames();
check(hn.at(-1) === 'Gimnasio', `al completarlo, el hábito baja al final (${hn.join(', ')})`);
if (hn.length >= 3) {
  const grip = await (await page.$(`button.drag-handle[aria-label^="Mover ${hn[0]} "]`)).boundingBox();
  const rowH = await page.$eval(`li[data-habit]:has(button[aria-label^="Mover ${hn[1]} "])`, (el) => el.getBoundingClientRect().height);
  await page.mouse.move(grip.x + grip.width / 2, grip.y + grip.height / 2);
  await page.mouse.down();
  await page.mouse.move(grip.x + grip.width / 2, grip.y + grip.height / 2 + rowH + 10, { steps: 8 });
  await page.mouse.up();
  const after = await habitNames();
  check(after[1] === hn[0] && after[0] === hn[1], `arrastrar el asa baja el hábito un puesto (${after.join(', ')})`);
  await page.focus(`button.drag-handle[aria-label^="Mover ${hn[0]} "]`);
  await page.keyboard.press('ArrowUp');
  check((await habitNames())[0] === hn[0], 'con el teclado, la flecha arriba lo sube');
  await page.mouse.move(grip.x + grip.width / 2, grip.y + grip.height / 2);
  await page.mouse.down();
  await page.mouse.move(grip.x + grip.width / 2, grip.y + 2000, { steps: 8 });
  await page.mouse.up();
  check((await habitNames()).at(-1) === 'Gimnasio', 'un pendiente no pasa por debajo de los ya hechos');
}
await page.click('.habit-open:has-text("Gimnasio")');
check(await seen('.item:has-text("Gimnasio") .habit-history .hh-grid'), 'pulsar el nombre de un hábito abre su historial');
await page.click('.item:has-text("Gimnasio") button.dot[aria-label^="Marcar Gimnasio (ayer)"]');
check(await seen('.item:has-text("Gimnasio") .freq-tag:has-text("2/3 esta semana")'), 'se puede marcar un día pasado (ayer)');
await page.click('.habit-open:has-text("Gimnasio")');
await page.click('.nav-item:has-text("Deep Work")');
check(await seen('#dw-intent') && !(await page.$('[aria-label="Tipo de trabajo"]')), 'Deep Work pregunta qué vas a hacer (sin tipos fijos)');
await page.click('.nav-item:has-text("Hoy")');
check(await seen('.today-strip .today-tile'), 'Hoy empieza con la barra del día');
check(await seen('.dayclose-folded'), 'el cierre del día va plegado antes de las 18:00');
await page.click('.dayclose-folded button:has-text("Hacerlo ahora")');
check(!(await page.$('[aria-label="Energía 4 de 5"]')), 'el cierre del día ya no pide energía ni ánimo (irán en Health)');
check(!(await page.$('#day-sleep')), 'el cierre del día ya no pide horas de sueño');
await page.fill('#day-advanced', 'Terminé el tema 3.');
await page.fill('#day-improve', 'Mañana empiezo antes.');
check(await seen('.tomorrow-panel:has-text("Las 3 de mañana")') && !(await page.isVisible('.day-close .tomorrow')), 'Hoy tiene el panel de las 3 de mañana (y el cierre del día no lo repite)');
await page.click('.day-close button:has-text("Guardar el día")');
check(await seen('.day-close >> text=Guardado a las'), 'estado del día guardado');
await page.click('section:has(h3:text("Hábitos de hoy")) button.dot[aria-label^="Marcar Leer (ayer)"]');
check(await seen('section:has(h3:text("Hábitos de hoy")) button.dot[aria-label^="Desmarcar Leer (ayer)"]'), 'en Hoy se puede marcar un hábito de un día anterior');
await page.click('.nav-item:has-text("Misiones")');
if (!(await page.isVisible('.calendar'))) await page.click('[role=radio]:has-text("Calendario")');
await page.click('.cal-add-fold .fold-btn');
await page.click('.ev-form .ev-kind'); await page.click('.pop-select [data-value="examen"]');
await page.fill('#ev-title', 'Examen de cálculo');
await page.click('.ev-form #ev-time');
await page.click('.pop-time .pop-t[data-t="10:00"]');
check(await seen('.ev-form #ev-end:has-text("11:00")') && await seen('.dur-chips [aria-checked=true]:has-text("1 h")'), 'al poner la hora, el fin queda una hora después');
await page.click('.ev-form button:has-text("Añadir")');
check(await seen('.cal-day.sel .cal-ev:has-text("Examen de cálculo")'), 'el evento aparece en el calendario');
check(await seen('.cal-day.sel.has-key .cal-ev.key:has-text("Examen de cálculo")'), 'el examen destaca en el mes');
check(await seen('.key-events .key-ev:has-text("Examen de cálculo") .key-when:has-text("hoy")'), 'arriba del calendario sale el examen con su cuenta atrás');
await page.screenshot({ path: `${out}/15-calendar-events.png`, fullPage: true });
await page.click('.nav-item:has-text("Hoy")');
check(await seen('.upcoming:has-text("Examen de cálculo")'), 'Hoy muestra los próximos eventos');

// 7g. Recordatorios y calendario por horas
check(await seen('.reminders-folded'), 'sin recordatorios, el panel de Hoy ocupa una línea');
await page.click('.reminders-folded button:has-text("Recordatorio")');
await page.fill('.rem-form .rem-title', 'Comprar la cena');
await page.click('.rem-form button:has-text("Recordar")');
await page.fill('.rem-form .rem-title', 'Llevarme el cuaderno a casa');
await page.click('.rem-form .pick-btn:has-text("Hoy")');
await page.click('.pop-date .pop-clear');
await page.click('.rem-form button:has-text("Recordar")');
check(await seen('.reminders .rem-item:has-text("Comprar la cena")') && await seen('.reminders .rem-item:has-text("Cuando puedas")'), 'los recordatorios salen en Hoy, con fecha o sin ella');
await page.click('.reminders .rem-item:has-text("Comprar la cena") button.check');
check(await seen('.reminders .rem-item.done:has-text("Comprar la cena")'), 'un recordatorio se tacha');
const hhmm = await page.evaluate(() => { const d = new Date(); return `${String(d.getHours()).padStart(2, '0')}:${String(Math.floor(d.getMinutes() / 15) * 15).padStart(2, '0')}`; });
await page.fill('.rem-form .rem-title', 'Llamar a casa');
await page.click('.rem-form .pick-btn:has-text("Cuando puedas")');
await page.click('.pop-date .pop-chip:has-text("Hoy")');
await page.click('.rem-form .pick-btn:has-text("Sin hora")');
await page.click(`.pop-time .pop-t[data-t="${hhmm}"]`);
await page.click('.rem-form button:has-text("Recordar")');
await page.clock.fastForward(21_000);
check(await seen('.toast:has-text("Llamar a casa")'), 'avisa cuando llega la hora del recordatorio');
check(await seen('.upcoming .ev-chip.key:has-text("Examen de cálculo")'), 'en Hoy el examen sale destacado en Próximos eventos');
await page.screenshot({ path: `${out}/16-today-life.png`, fullPage: true });

await page.click('.nav-item:has-text("Misiones")');
await page.click('.cal-views [role=radio]:text-is("Día")');
check(await seen('.tg-day .tg-block:has-text("Examen de cálculo")'), 'la vista del día pone el evento en su hora');
await page.evaluate(() => { document.querySelector('.tg-scroll').scrollTop = 14 * 52; });
await page.click('.tg-day .tg-col', { position: { x: 60, y: 16 * 52 + 10 } });
check(await seen('.sheet .eyebrow:has-text("16:00")'), 'pulsar una hora libre abre «Nuevo» a esa hora');
await page.fill('.sheet #ev-title', 'Estudiar física');
await page.click('.sheet button[aria-label^="Repetir"]'); await page.click('.pop-select [data-value="daily"]');
await page.click('.sheet button:has-text("Añadir")');
check(await seen('.tg-day .tg-block:has-text("Estudiar física")') && await seen('.tg-block:has-text("16:00 – 17:00")'), 'el bloque de tiempo aparece de 16:00 a 17:00');
// arrastrar el bloque una hora abajo y estirarlo media hora
const blk = await page.$('.tg-day .tg-block:has-text("Estudiar física")');
await page.waitForTimeout(400); // que termine de entrar la animación antes de medirlo
const bb = await blk.boundingBox();
await page.mouse.move(bb.x + 40, bb.y + 10);
await page.mouse.down();
await page.mouse.move(bb.x + 40, bb.y + 30, { steps: 3 });
await page.mouse.move(bb.x + 40, bb.y + 10 + 52, { steps: 5 });
check(await seen('.tg-block.lifted:has-text("17:00 – 18:00")'), 'al arrastrar, el evento enseña su nueva hora');
await page.mouse.up();
check(await seen('.scope-card:has-text("Este y los siguientes")'), 'mover un evento que se repite pregunta a cuáles, como Google');
await scope('Todos los eventos');
check(await seen('.tg-day .tg-block:has-text("17:00 – 18:00")') && !(await page.$('.sheet')), 'soltar lo deja a las 17:00 (sin abrir la ficha)');
const bb2 = await (await page.$('.tg-day .tg-block:has-text("Estudiar física") .tg-resize')).boundingBox();
await page.mouse.move(bb2.x + 20, bb2.y + 4);
await page.mouse.down();
await page.mouse.move(bb2.x + 20, bb2.y + 4 + 26, { steps: 5 });
await page.mouse.up();
await scope('Todos los eventos');
check(await seen('.tg-day .tg-block:has-text("17:00 – 18:30")'), 'estirar el borde de abajo lo alarga media hora');
await page.click('.tg-day .tg-block:has-text("Estudiar física")');
await page.click('.sheet .swatch[aria-label="Albahaca"]');
await page.click('.sheet button:has-text("Guardar")');
await scope('Todos los eventos');
check(await page.$eval('.tg-day .tg-block:has-text("Estudiar física")', (el) => el.style.getPropertyValue('--ev')) === '#30a46c', 'el evento cambia de color');
await page.screenshot({ path: `${out}/17-calendar-day.png` });
await page.click('.cal-views [role=radio]:has-text("Semana")');
check((await page.$$('.tg-week .tg-dayhead')).length === 7, 'la semana tiene 7 días');
check((await page.$$('.tg-week .tg-block:has-text("Estudiar física")')).length >= 1, 'el bloque diario se repite en la semana');
await page.screenshot({ path: `${out}/18-calendar-week.png` });
await page.click('.cal-views [role=radio]:has-text("4 días")');
check((await page.$$('.tg-few .tg-dayhead')).length === 4 && (await page.$$('.tg-few .tg-block:has-text("Estudiar física")')).length === 4, 'vista de 4 días: 4 columnas con el bloque diario');
// Editar un evento que se repite: solo ese día (lo concreto) o todos (lo general).
await page.click('.tg-few .tg-col >> nth=1 >> .tg-block');
await page.fill('.sheet .sheet-title-input', 'Estudiar química');
await page.press('.sheet .sheet-title-input', 'Enter');
await page.click('.sheet button:has-text("Guardar")');
await scope('Este evento');
const fewTitles = async () => page.$$eval('.tg-few .tg-col', (cols) => cols.map((c) => c.querySelector('.tg-block')?.textContent ?? ''));
let ft = await fewTitles();
check(ft[1].includes('Estudiar química') && ft[2].includes('Estudiar física') && ft[3].includes('Estudiar física'), 'solo ese día cambia de nombre');
await page.click('.tg-few .tg-col >> nth=2 >> .tg-block');
await page.click('.sheet .swatch[aria-label="Uva"]');
await page.keyboard.press('Escape'); // cerrar con cambios también pregunta
await scope('Todos los eventos');
const fewColors = await page.$$eval('.tg-few .tg-col', (cols) => cols.map((c) => c.querySelector('.tg-block')?.style.getPropertyValue('--ev') ?? ''));
check(fewColors[2] === '#8e4ec6' && fewColors[3] === '#8e4ec6' && fewColors[1] !== '#8e4ec6', '«Todos los eventos» cambia la serie y respeta el día cambiado aparte');
await page.click('.cal-views [role=radio]:has-text("Semana")');
await page.click('.tg-week .tg-block:has-text("Estudiar física") >> nth=0');
await page.click('.sheet button:has-text("Deep Work")');
check(await page.inputValue('#dw-intent') === 'Estudiar física', 'un bloque abre Deep Work con su nombre');
await page.click('.nav-item:has-text("Misiones")');
await page.click('.cal-views [role=radio]:has-text("Mes")');
check(await seen('.cal-day .cal-ev:has-text("Examen de cálculo")') && !(await page.$('.cal-day .cal-ev:has-text("Estudiar")')), 'el mes solo enseña exámenes y lanzamientos, no los bloques de tiempo');
await page.click('.nav-item:has-text("Hoy")');

// 8. Móvil
await page.setViewportSize({ width: 390, height: 844 });
await page.click('.nav-item:has-text("Hoy")');
check((await page.$$eval('.nav .nav-item', (els) => els.filter((e) => getComputedStyle(e).display !== 'none').length)) === 5, 'en el móvil la barra de abajo tiene 5 botones');
await page.click('.nav-item.mob-only:has-text("Más")');
await page.click('.mob-sheet .nav-item:has-text("Hábitos")');
check(await seen('h1:has-text("Hábitos")') && !(await page.$('.mob-sheet')), '«Más» abre el resto de secciones y se cierra al elegir una');
await page.click('.nav-item:has-text("Misiones")');
await page.waitForSelector('.list .item .item-title');
check(await page.$$eval('.list .item .item-title', (els) => els.every((e) => e.getBoundingClientRect().width > 120)),
  'en móvil los títulos de las misiones no se quedan en una columna estrecha');
await page.click('.nav-item:has-text("Hoy")');
const overflow =await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth);
check(!overflow, 'sin scroll horizontal en móvil');
await page.screenshot({ path: `${out}/06-mobile.png`, fullPage: true });
await page.emulateMedia({ colorScheme: 'light' });
await page.screenshot({ path: `${out}/07-mobile-light.png`, fullPage: true });

// Las fuentes de Google pueden fallar sin red; no es un error de la app.
const appErrors = errors.filter((e) => !/Failed to load resource/.test(e));
check(appErrors.length === 0, `sin errores de la app ${appErrors.join(' | ')}`);
await browser.close();

