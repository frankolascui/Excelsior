// Las tres piezas del archivador, igual que las tablas de supabase/01-resumenes.sql.
/** Nivel de exigencia de una asignatura (supabase/03-niveles.sql). */
export type Level = 'minimo' | 'equilibrado' | 'detalle';

export interface Subject {
  id: string;
  name: string;
  color: string;
  position: number;
  level: Level;
}

export interface Topic {
  id: string;
  subject_id: string;
  title: string;
  position: number;
  exam_date: string | null; // 'AAAA-MM-DD'
}

export interface Page {
  id: string;
  /** Dueño de la hoja (las imágenes se guardan en su carpeta). */
  user_id?: string;
  topic_id: string;
  title: string;
  content: string; // Markdown
  position: number;
  updated_at: string;
  /** Contenido de antes de la última importación (supabase/08-hojas-version.sql). null = no hay nada que deshacer. */
  prev_content?: string | null;
}

/** Material de un tema (supabase/11-material.sql): un archivo subido o un documento escrito en la app. */
export interface Material {
  id: string;
  topic_id: string;
  kind: 'file' | 'doc';
  title: string;
  content: string; // doc: HTML limpio
  path: string | null;
  mime: string | null;
  size: number | null;
  position: number;
  updated_at: string;
}

/** Una hoja de ejercicios de un tema (supabase/10-ejercicios.sql). */
export interface ExerciseSheet {
  id: string;
  topic_id: string;
  title: string;
  content: string; // Markdown con preguntas numeradas
  marks: Record<string, 'ok' | 'fail'>;
  attempts: { at: string; ok: number; fail: number; total: number }[];
  position: number;
  updated_at: string;
}

/** Una flashcard con su estado de memoria (columnas de FSRS). */
export interface CardRow {
  id: string;
  topic_id: string;
  front: string;
  back: string;
  due: string; // fecha ISO
  stability: number;
  difficulty: number;
  elapsed_days: number;
  scheduled_days: number;
  learning_steps: number;
  reps: number;
  lapses: number;
  state: 0 | 1 | 2 | 3; // nueva, aprendiendo, repaso, reaprendiendo
  last_review: string | null;
  created_at: string;
  suspended?: boolean; // apartada: no sale en los repasos (06-repaso.sql)
  note_key?: string | null; // tarjetas hermanas comparten esta clave
}

/** Un simulacro (supabase/04-simulacros.sql). */
export interface Exam {
  id: string;
  subject_id: string;
  title: string;
  statement: string; // enunciado en Markdown
  topic_ids: string[];
  time_limit_min: number | null;
  answers: string;
  started_at: string | null;
  finished_at: string | null;
  duration_sec: number | null;
  correction: string; // Markdown
  grade: number | null; // sobre 10
  created_at: string;
}

/** Un examen real con fecha (supabase/05-fechas-examen.sql). */
export interface ExamDate {
  id: string;
  subject_id: string;
  title: string;
  date: string; // 'AAAA-MM-DD'
  topic_ids: string[]; // vacío = todos los temas de la asignatura
  created_at: string;
}
