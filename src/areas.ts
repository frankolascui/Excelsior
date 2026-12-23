// Los 6 reinos de la vida y sus 20 áreas (Nicolas, 2026-12-23): cada ámbito es un reino y cada área, un subreino.
// Los caminos de Project Zero caen en un área: la que elijas aquí o, si no has elegido, la que propone su título.

export const BLOCKS = [
  { id: 'cuerpo', name: 'Cuerpo', areas: [['fisico', 'Físico'], ['salud', 'Salud y energía']] },
  { id: 'dinero', name: 'Dinero', areas: [['ingresos', 'Ingresos'], ['patrimonio', 'Patrimonio'], ['vocacion', 'Vocación']] },
  { id: 'mente', name: 'Mente', areas: [['palabra', 'Palabra'], ['foco', 'Foco'], ['conocimiento', 'Conocimiento'], ['coraje', 'Coraje']] },
  { id: 'relaciones', name: 'Relaciones', areas: [['pareja', 'Pareja'], ['familia', 'Familia'], ['amigos', 'Amigos'], ['sociales', 'Habilidades sociales']] },
  { id: 'espiritu', name: 'Espíritu', areas: [['frecuencia', 'Frecuencia'], ['gratitud', 'Gratitud'], ['presencia', 'Presencia'], ['sentido', 'Sentido']] },
  { id: 'vida', name: 'Vida', areas: [['aventura', 'Aventura'], ['libertad', 'Libertad'], ['impacto', 'Impacto']] },
] as const;

export type AreaId = (typeof BLOCKS)[number]['areas'][number][0];

/** Las 20 áreas en orden, con su reino. */
export const AREAS: { id: AreaId; name: string; block: string; blockName: string }[] =
  BLOCKS.flatMap((b) => b.areas.map(([id, name]) => ({ id, name, block: b.id, blockName: b.name })));

export const isArea = (x: unknown): x is AreaId => AREAS.some((a) => a.id === x);

/** Ámbitos de Project Zero → área por defecto, cuando el título no dice nada. */
const BY_SCOPE: Record<string, AreaId> = {
  salud: 'salud', mente: 'frecuencia', inteligencia: 'conocimiento', proposito: 'vocacion',
  relaciones: 'sociales', fisica: 'fisico', hobbies: 'aventura',
};

// Manda la primera que encaje.
const BY_TITLE: [RegExp, AreaId][] = [
  [/\b(ahorr|invert|inversion|patrimonio|deuda)/, 'patrimonio'],
  [/\b(ingreso|dinero|vender|ventas?\b|client|factur|sueldo)/, 'ingresos'],
  [/\b(usuario|marca personal|audiencia|voluntari|donar)/, 'impacto'],
  [/\b(pareja|novi[ao]|ligar|citas?\b)/, 'pareja'],
  [/\b(familia|padres?\b|madre|herman|abuel)/, 'familia'],
  [/\b(amig)/, 'amigos'],
  [/\b(desconocid|conversa|social|carisma|hablar)/, 'sociales'],
  [/\b(gratitud|agradec)/, 'gratitud'],
  [/\b(presencia|medita|atencion plena|mindful)/, 'presencia'],
  [/\b(filosof|proposito|sentido)/, 'sentido'],
  [/\b(miedo|valent|coraje|version real|verguenza)/, 'coraje'],
  [/\b(foco|movil|procrastin|sin ganas|concentra|deep work|distrac)/, 'foco'],
  [/\b(sueno|dormir|energia|descanso|cafeina|alimenta|comer\b)/, 'salud'],
  [/\b(gym|gimnasio|fuerza|volumen|musculo|calistenia|flexion|dominada|plancha|backflip|correr|\d+ ?km\b)/, 'fisico'],
  [/\b(pau\b|examen|estudi|libros?\b|lector|leer|lectura|memoria|razon|psicologia|idioma|ingles)/, 'conocimiento'],
  [/\b(viaj|aventura)/, 'aventura'],
];

/** Área que se propone para un camino por su título y, si no dice nada, por su ámbito de Project Zero. */
export function guessArea(title: string, scope?: string | null): AreaId {
  const t = title.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
  return BY_TITLE.find(([re]) => re.test(t))?.[1] ?? BY_SCOPE[scope ?? ''] ?? 'vocacion';
}

/** Construcción levantada por un paso superado. No es una misión que hicieras: no cuenta para logros ni avatares. */
export const BUILT_PREFIX = 'pz:built:';
export const isPathBuilding = (q: { id: string }) => q.id.startsWith(BUILT_PREFIX);

export const blockKingdomId = (block: string) => `pz:r:${block}`;
export const areaKingdomId = (area: string) => `pz:a:${area}`;
