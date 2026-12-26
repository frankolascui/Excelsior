// Modelo de datos del MVP 1 (subconjunto de la Fase 3 del spec).
import type { BuildingKind } from './kingdoms';

export type QuestType = 'daily' | 'main' | 'side';

/** Misión lista para añadir con un toque: nombre, tipo y XP. */
export interface QuestTemplate {
  id: string;
  title: string;
  type: QuestType;
  xp?: number;
}

export interface Profile {
  name: string;
  createdAt: number;
  bio?: string; // (V2) biografía pública, máx. 280
  photo?: string; // (V2) foto de perfil pequeña (data URL JPEG)
}

export interface Quest {
  id: string;
  title: string;
  type: QuestType;
  createdAt: number;
  completedAt: number | null;
  kingdomId?: string; // si existe, la misión es una construcción de ese reino
  /** Misión de la que es submisión (árbol sin límite de niveles; ver tree.ts). */
  parentId?: string;
  building?: BuildingKind; // edificio elegido al construir (solo en reinos); sin él, el de siempre según su tipo
  xp?: number; // XP a medida; sin él, el del tipo
  deadline?: string; // fecha límite (YYYY-MM-DD local)
  repeat?: number[]; // días de la semana en que se repite (0 = domingo … 6 = sábado); al completarla aparece la siguiente
  startsOn?: string; // repetición programada: no sale en pendientes hasta ese día (YYYY-MM-DD local)
  spawnedId?: string; // la repetición que creó al completarse (para deshacer)
  steps?: QuestStep[]; // pasos (subtareas) para partir una misión grande; no dan XP por separado
  /** Descripción del encargo (texto libre); se ve en el pergamino del Tablón. */
  description?: string;
  /** Impacto que esperas de ella. No da XP: sirve para decidir qué hacer primero. */
  impact?: Impact;
  /** Cuándo decidiste conservarla en la limpieza (no vuelve a preguntar en 14 días). */
  keptAt?: number;
  /**
   * Misión de un simulacro de Academy: se completa sola al entregarlo y «Empezar» lo abre.
   * Con `plan`, es un simulacro que el plan del examen pide y que aún no has creado en Academy.
   */
  academy?: { simId: string; subjectId: string; plan?: { examId: string; n: number }; task?: AcademyTaskLink };
  /**
   * Camino de Project Zero (ver sss-paths.ts). Sin `stepId` es la misión del camino; con `stepId`, la submisión
   * del paso actual. `practiceId` = fila de sss_today que guardó esta repetición al completarse.
   * `repeat` (solo en la del camino) = repetición del último paso, para el siguiente que aceptes.
   */
  sss?: { goalId: string; stepId?: string; practiceId?: string; repeat?: number[] };
}

/**
 * Misión de una tarea del plan de un examen de Academy (esquema, Compruébalo, ejercicios, fallos, último repaso).
 * `simId` es la clave de la tarea; `href` lleva a donde se hace (Nicolas, 2026-12-11).
 */
export interface AcademyTaskLink { examId: string; day: string; kind: string; topicId?: string; href: string }

export type Impact = 'alto' | 'medio' | 'bajo';

/** Las misiones que elegiste como prioridad de un día (máx. 3). */
export interface DayPriorities {
  day: string; // YYYY-MM-DD
  ids: string[];
}

/** Revisión semanal: lo que funcionó, lo que no y el cambio que pruebas la semana siguiente. */
export interface WeeklyReview {
  week: string; // lunes de la semana revisada (YYYY-MM-DD)
  at: number;
  worked?: string;
  failed?: string;
  change?: string;
  /** Lo más importante de la semana que empieza (la previsión). */
  focus?: string;
  /** Si el cambio de la semana anterior sirvió. */
  prevVerdict?: 'si' | 'medias' | 'no';
}

export interface QuestStep {
  id: string;
  title: string;
  done: boolean;
  deadline?: string; // YYYY-MM-DD, opcional
}

export interface Habit {
  id: string;
  name: string;
  frequency: 'daily' | 'weekly';
  perWeek?: number; // solo semanales: veces por semana (1–6; con perDay, hasta 7 × perDay)
  /** Opcional: veces que se puede marcar el mismo día (2–3), p. ej. doble entreno. Sin él, una. */
  perDay?: number;
  createdAt: number;
  xp?: number; // XP a medida; sin él, XP_RULES.habit
  /** Lo mínimo que cuenta en un día malo (solo un recordatorio, no se marca aparte). */
  minimum?: string;
  /** Sobrecarga progresiva: la meta que sube poco a poco (progression.ts). */
  progression?: HabitProgression;
  /** Hasta qué día (YYYY-MM-DD) Hiperión no vuelve a proponer subir o retirar. */
  snooze?: { level?: string; auto?: string };
  /** Cuándo se retiró por automatizado (solo en GameState.retiredHabits). */
  retiredAt?: number;
  /**
   * Hábito del sistema (V3): no se marca a mano. Lo marca la app cuando haces la cosa de verdad:
   * 'health' al apuntar la noche en el Reino de la Salud, 'academy' al estudiar (repasar tarjetas o hacer
   * un simulacro), 'deepwork' al sumar en el día los minutos de foco de `focusMin`.
   */
  system?: 'health' | 'academy' | 'deepwork';
  /** Solo el hábito de Deep Work: minutos de foco al día que lo marcan (los pones tú). */
  focusMin?: number;
}

/**
 * Meta que sube con el tiempo. `amount`: cantidad con unidad (20 min, 10 páginas).
 * `time`: una hora en minutos desde las 00:00 (luces a las 22:00 = 1320); `step` negativo la adelanta.
 * `freq`: veces por semana (usa perWeek; al llegar a 7 pasa a diario).
 */
export interface HabitProgression {
  kind: 'amount' | 'time' | 'freq';
  value: number;
  step: number;
  unit?: string;
  /** Hasta dónde quieres llegar (dormir a las 21:00, 60 min, cada día); sin él, sigue subiendo. */
  max?: number;
  /** Desde cuándo vale el valor actual (se cuenta la constancia desde ahí). */
  since: number;
  /** Valores anteriores, del más antiguo al más nuevo. */
  history?: { value: number; at: number }[];
}

/** Un escalón de la escalera: un hábito nuevo (con su mínimo) o una semana sin nada nuevo. */
export interface LadderStep {
  id: string;
  /** 'new': añade un hábito; 'rest': consolidar lo que ya tienes; 'audit': revisar el % de cada hábito. */
  kind: 'new' | 'rest' | 'audit';
  name?: string;
  minimum?: string;
  /** Veces por semana (7 = cada día). */
  perWeek?: number;
}

export interface HabitLadder {
  steps: LadderStep[];
  /** Lunes (YYYY-MM-DD) de la semana 1. */
  startedOn: string;
  /** Día en que la creaste: esa primera semana solo cuenta desde ahí. */
  createdOn?: string;
  /** Escalón de esta semana (-1 = aún no ha empezado). */
  current: number;
  /** Lunes de la semana en curso del escalón actual (lo anterior ya se evaluó). */
  week?: string;
  /** Resultado de cada semana: 'up' sube, 'repeat' algún hábito < 80 %, 'full' ya tenías 7, 'manual' «Subir ya». */
  log: { id: string; week: string; step: string; result: 'up' | 'repeat' | 'full' | 'manual'; below?: string[] }[];
  /** Lunes en que se terminó el último escalón. */
  finishedOn?: string;
}

export interface HabitCompletion {
  id: string;
  habitId: string;
  day: string; // YYYY-MM-DD local
  at: number;
}

export interface DeepWorkSession {
  id: string;
  questId: string | null;
  label: string;
  startedAt: number;
  endedAt: number;
  minutes: number; // minutos de foco real (sin descansos ni distracciones)
  breakMinutes?: number;
  distractionMinutes?: number;
  distractions?: number; // veces que se marcó «Me distraje»
  focusPct?: number; // foco / (foco + distracción) × 100
  pomodoros?: number; // pomodoros completados en la sesión
  /** Lo que midió el reloj antes de corregir la sesión a mano: tope de lo que se puede poner. */
  measured?: { minutes: number; endedAt: number };
  /** Nota al terminar (1–5): cuánto y qué tal rendiste, el sentido y con qué mentalidad. Da las horas productivas (productivity.ts). */
  rating?: { performance: number; mindset: number; sense?: number };
  /** Minutos de distracción que dijiste al terminar (ya restados del foco); se pueden cambiar después. */
  distractionReported?: number;
  /** Sesión de repaso de Academy (V3): tarjetas repasadas y si la cola del día quedó vacía. */
  study?: { cards: number; cleared: boolean };
}

export type XPSource = 'quest' | 'habit' | 'deepwork' | 'admin' | 'guild';

export interface XPTransaction {
  id: string;
  at: number;
  amount: number;
  source: XPSource;
  sourceId: string;
  label: string;
}

export type FocusPhase = 'focus' | 'break' | 'distraction';

export interface ActiveTimer {
  startedAt: number;
  questId: string | null;
  targetMinutes: number; // 0 = sesión libre (cronómetro)
  // Fases de la sesión. Opcionales para no romper un temporizador guardado por una versión anterior.
  phase?: FocusPhase;
  phaseStartedAt?: number;
  focusMs?: number;
  breakMs?: number;
  distractionMs?: number;
  distractions?: number;
  /** Lo que dijiste que ibas a hacer (opcional); da nombre a la sesión si no hay misión. */
  intent?: string;
  /** Pomodoro: minutos de foco y de descanso de cada bloque. */
  pomodoro?: { focus: number; rest: number };
  pomoDone?: number;
  /** Duración del descanso automático en curso (ms); sin él, el descanso es manual. */
  restMs?: number;
}

/** Reino: un proyecto que se construye como una ciudad. Cada misión con su kingdomId es una construcción. */
export interface Kingdom {
  id: string;
  name: string;
  createdAt: number;
  deadline?: string; // fecha objetivo del proyecto (YYYY-MM-DD local)
  /** Cerrado como monumento: el proyecto terminó y queda en el mapa como trofeo. */
  closedAt?: number;
  /** Si tiene, es una ciudad de ese reino (p. ej. «Calculadora» dentro de «Programación»). Sin él, es un reino. */
  parentId?: string;
  /**
   * Crece solo con los caminos de Project Zero (sss-paths.ts): `block` = uno de los 6 reinos de la vida; `area` = uno
   * de sus subreinos, con `left` pasos por superar. `goalId` = reino por camino (formato del 20-dic, se convierte solo).
   */
  sss?: { block?: string; area?: string; left?: number; goalId?: string };
}

/** Meta personal medible (dinero, peso, personas…) que se exige para desbloquear un avatar. */
export interface Goal {
  id: string;
  name: string;
  unit: string;
  start: number;
  target: number; // puede ser menor que start (p. ej. bajar de peso)
  current: number;
  avatarId: string;
  createdAt: number;
  deadline?: number; // objetivos con fecha (p. ej. los de 3 meses del Ritual del Iniciado)
  metricId?: string; // ya no se usa (se quitaron las medidas el 2026-10-24); queda en partidas antiguas
}

/** Recompensa de la tienda: algo que te das a ti mismo pagando monedas. */
export interface Reward {
  id: string;
  name: string;
  icon: string;
  cost: number;
  createdAt: number;
  /** Categoría de la tienda ('descanso', 'ocio', 'caprichos', 'grandes'). Sin ella se deduce del nombre y el precio. */
  category?: string;
}

export interface Purchase {
  id: string;
  rewardId: string;
  name: string;
  icon: string;
  cost: number;
  at: number;
  /** Cuándo lo usaste. null = guardado en el cofre sin usar; sin el campo (canjes antiguos) cuenta como usado. */
  usedAt?: number | null;
  /** Escudo de racha ya usado: el día fallado de ese hábito que salva. */
  shield?: { habitId: string; day: string };
}

/** De qué se alimenta el daño a un boss: XP global, minutos de foco o hábitos completados. */
export type BossSource = 'xp' | 'deepwork' | 'habits';

/** Boss: reto con vida y fecha límite. El daño se deriva de lo que haces entre createdAt y deadline. */
export interface Boss {
  id: string;
  name: string;
  icon: string;
  source: BossSource;
  hp: number;
  createdAt: number;
  deadline: number;
  reward: number; // monedas al derrotarlo
  /** Plantilla de la escalera de bosses (hidra, medusa…). Sin ella (partidas antiguas o bosses propios) se busca por nombre. */
  templateId?: string;
  /**
   * Reglas de combate: 3 = ataca cada 2 días y tú lo paras (2026-12-25); 2 = habilidad pasiva. Las dos con punto
   * débil y críticos. Sin él (bosses antiguos), solo suma daño.
   */
  rules?: 2 | 3;
  /** Con qué se para cada ataque (rota en este orden). Se fija al invocarlo. */
  moves?: DuelStat[];
}

export type DuelStat = 'foco' | 'habitos' | 'misiones';

export interface DuelResult {
  won: boolean;
  /** Día (YYYY-MM-DD) en que se decidió. */
  day: string;
  coins: number;
  cups: number;
}

/** Un golpe del rival: qué día del duelo, a qué hora y con qué. */
export interface DuelStrike { id: string; day: number; min: number; kind: DuelStat; value: number; label: string }

/** Duelo de la Arena (duel.ts): contra tu Reflejo o contra el fantasma de un amigo. */
export interface Duel {
  id: string;
  kind: 'reflejo' | 'fantasma';
  createdAt: number;
  startDay: string;
  /** Lo que hará el rival, fijado al empezar. Sin guion = duelo de las reglas antiguas. */
  script?: DuelStrike[];
  /** Los días tuyos que repite el Reflejo (null = día suave de inicio). */
  mirror?: (string | null)[];
  hp?: number;
  /** Los golpes que has lanzado y cuándo (deeds.ts da sus ids). */
  plays?: { id: string; at: number }[];
  /** Fuerza de tus reinos al empezar (%). */
  army: number;
  /** Fuerza de tu Daimon y tu título al empezar (%). */
  boost?: Record<DuelStat, number>;
  /** Boss cuya reliquia llevas equipada. */
  relic?: string;
  /** Reflejo: título que lleva puesto y forma (1–3; 4 = Más allá). */
  avatarId?: string;
  form?: number;
  formName?: string;
  friend?: { id: string; name: string; tier: number; cups: number };
  /** Tus copas al empezar (solo contra amigos). */
  myCups?: number;
  result?: DuelResult;
}

/**
 * Una pausa de las tarjetas (vacaciones). Cubre del día `from` al `until` (incluidos; null = hasta reanudarla).
 * `endedOn`: día en que la reanudaste antes de tiempo (ese día ya no está en pausa).
 * `all`: «Modo descanso»: además de las tarjetas, no cuentan el resto de hábitos, la racha de días ni el desgaste.
 * `shifted`: días que se movieron las fechas de repaso al terminar (sin campo = aún sin mover).
 */
export interface StudyPause {
  id: string;
  from: string;
  until: string | null;
  endedOn?: string;
  shifted?: number;
  all?: boolean;
}

export interface GameState {
  version: 6;
  profile: Profile | null;
  quests: Quest[];
  habits: Habit[];
  /** Hábitos retirados porque ya están automatizados (conservan su historial). */
  retiredHabits?: Habit[];
  /** Escalera de hábitos: plan por semanas con la regla del 80 % (ladder.ts). */
  ladder?: HabitLadder;
  habitCompletions: HabitCompletion[];
  sessions: DeepWorkSession[];
  xp: XPTransaction[];
  activeTimer: ActiveTimer | null;
  kingdoms: Kingdom[];
  /** Reino de la Salud (V3): obras levantadas por constancia. Las noches viven aparte (health.ts). */
  health?: { works: { id: string; kind: 'templo' | 'reloj' | 'palestra' | 'balanza'; week: string; at: number }[] };
  /** Área que elegiste para un camino de Project Zero (goalId → área, ver areas.ts). Sin entrada, la propuesta. */
  pathAreas?: Record<string, string>;
  goals: Goal[];
  /** Plantillas de misión propias (las prehechas viven en el código). */
  questTemplates?: QuestTemplate[];
  rewards: Reward[];
  purchases: Purchase[];
  bosses: Boss[];
  /** Duelos de la Arena, en orden (2026-12-25). */
  duels?: Duel[];
  /** El Daimon (id 'daimon') y su nombre. Los demás ids son mascotas antiguas, que ya no se usan. */
  pets?: { id: string; day: string; name?: string }[];
  /** Lo que llevas equipado para el próximo duelo. El título va en `title`. */
  loadout?: { relic?: string; pet?: string };
  /** Reliquias conseguidas (una por boss vencido): se apuntan para no perderlas si borras el boss. */
  relicsSeen?: { id: string }[];
  /** Tutoriales ya vistos ('intro', 'reinos', 'arena', 'gremios'). Viaja con la partida, no con el dispositivo. */
  tours?: string[];
  /** Última versión cuyo aviso de novedades ya viste. Viaja con la partida. */
  newsSeen?: string;
  /** XP perdido por inactividad, un apunte por día (src/decay.ts). Resta del XP total, no del historial. */
  decay?: { day: string; amount: number }[];
  /**
   * La versión más nueva cuyas novedades viste (desde la V3.1). Campo aparte de `newsSeen` porque
   * la V3.0 compara `newsSeen` con su versión exacta: si la web de prueba escribiera ahí «3.1»,
   * la web normal volvería a enseñar las novedades de la 3.0 cada vez.
   */
  newsLatest?: string;
  /** Minutos al día para repasar en Academy (sin campo = sin límite). */
  academyBudgetMin?: number;
  /** Minutos de Academy al día en periodo de exámenes. */
  academyExamBudgetMin?: number;
  /** Simulacros de Academy cuya misión borraste: no vuelve a crearse. */
  academyIgnored?: string[];
  /** Pausas de las tarjetas de Academy (vacaciones): esos días no vencen repasos ni cuenta el hábito. */
  studyPauses?: StudyPause[];
  /** Avatares a los que ya has ascendido con su ritual. Sin el campo (partidas antiguas) se calculan como antes. */
  ascended?: string[];
  /** Respuestas que diste a Hiperión en cada ritual de ascensión. */
  rituals?: Ritual[];
  /** Revisiones de Hiperión de los objetivos con fecha (días 30, 60, 90…). */
  reviews?: GoalReview[];
  /** Medidas de tu vida real (dinero, peso…): ya no salen en la app (2026-10-24); se conservan en partidas antiguas sin usarse. */
  metrics?: Metric[];
  metricEntries?: MetricEntry[];
  /** Prioridades del día («Las 3 de hoy»), las más recientes. */
  priorities?: DayPriorities[];
  /** Revisiones semanales. */
  weeklyReviews?: WeeklyReview[];
  /** Cierre del día: energía, ánimo y nota. */
  dayLogs?: DayLog[];
  /** Eventos del calendario: exámenes, lanzamientos, llamadas, bloques de tiempo… */
  events?: CalendarEvent[];
  /** Recordatorios: cosas pequeñas (comprar la cena, llevarme el cuaderno) con día y hora opcionales. */
  reminders?: Reminder[];
  /** Logros conseguidos y cuándo (una vez conseguido, no se pierde). */
  achievements?: { id: string; at: number }[];
  /** (V2) Retos de gremio cuya recompensa ya cobraste. */
  guildClaims?: string[];
  /** (V2) Trofeos sociales: encargos de gremio ganados, MVP y coronas semanales. Se quedan aunque dejes el gremio. */
  trophies?: Trophy[];
  /** (V2) Título equipado que ven tus amigos (sale de un trofeo). */
  title?: string | null;
}

/** Trofeo ganado con otros: estandarte de un encargo de gremio, MVP del encargo o corona de la semana entre amigos. */
export interface Trophy {
  id: string;
  kind: 'guild' | 'mvp' | 'crown' | 'friends';
  /** Encargo o semana que lo dio (no se gana dos veces el mismo). */
  sourceId: string;
  name: string;
  icon: string;
  at: number;
  /** «Orden del Alba», «Semana del 5 oct»… */
  detail?: string;
  /** Monedas extra que dio. */
  coins?: number;
  /** Título que desbloquea. */
  title?: string;
}

export interface Metric {
  id: string;
  name: string;
  unit: string;
  createdAt: number;
}

export interface MetricEntry {
  id: string;
  metricId: string;
  day: string; // YYYY-MM-DD; uno por día (el último manda)
  value: number;
  at: number;
}

export interface DayLog {
  day: string;
  at: number;
  energy?: number; // 1–5
  mood?: number; // 1–5
  sleep?: number; // horas; ya no se pide (2026-10-24), queda en partidas antiguas
  note?: string;
  /** ¿Qué has avanzado hoy? */
  advanced?: string;
  /** ¿Qué mejorarías mañana? */
  improve?: string;
  /** Agradecimiento del día (panel de cierre). */
  thanks?: string;
  /** Hora (ms) a la que cerraste el día con el panel de cierre. */
  closedAt?: number;
}

export type EventKind = 'bloque' | 'examen' | 'lanzamiento' | 'llamada' | 'reunion' | 'otro';

/** Repetición de un evento: cada día, de lunes a viernes, cada semana (mismo día de la semana) o personalizada. */
export type EventRepeat = 'daily' | 'weekdays' | 'weekly' | 'custom';

/** Repetición personalizada: cada `every` días, semanas (en los días `days`, 0 = domingo) o meses (mismo número de día). */
export interface RepeatRule {
  every: number;
  unit: 'day' | 'week' | 'month';
  days?: number[];
}

export interface CalendarEvent {
  id: string;
  title: string;
  day: string; // YYYY-MM-DD (primer día si se repite)
  time?: string; // HH:MM
  end?: string; // HH:MM; sin ella dura una hora
  kind: EventKind;
  repeat?: EventRepeat;
  /** Solo con repeat 'custom'. */
  rule?: RepeatRule;
  /** Último día en que se repite (incluido); sin él, para siempre. */
  until?: string;
  /** Días en que no se repite (se borró o se movió solo ese día). */
  skip?: string[];
  /** Color elegido (id de EVENT_COLORS); sin él, el del tipo. */
  color?: string;
  /** Bloques: misiones y hábitos que haces en ese bloque (valen para toda la serie). */
  tasks?: BlockTask[];
  /** Examen de Academy: el nombre y el día mandan en Academy (tabla study_exam_dates); hora y color son solo del calendario. */
  academy?: AcademyLink;
  createdAt: number;
}

export interface AcademyLink {
  examId: string;
  subjectId: string;
  /** Nombre de la asignatura, para enseñarlo en el calendario. */
  subject: string;
}

export interface BlockTask {
  kind: 'quest' | 'habit';
  id: string;
}

export interface Reminder {
  id: string;
  title: string;
  day?: string; // YYYY-MM-DD; sin día = «cuando puedas»
  time?: string; // HH:MM
  doneAt?: number;
  createdAt: number;
}

export interface GoalReview {
  batch: number; // createdAt de los objetivos revisados (los que se juraron juntos)
  day: number; // día de la revisión desde que se juraron
  at: number;
  note: string;
}

export interface RitualAnswer {
  q: string;
  a: string;
}

export interface Ritual {
  avatarId: string;
  at: number;
  answers: RitualAnswer[];
  oath: string;
}
