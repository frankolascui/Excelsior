// Personalizar el XP de misiones y hábitos. Vacío = automático: el XP del tipo o el de siempre del hábito.
import { useState, type FormEvent, type ReactNode } from 'react';
import { Icon } from './icons';

export interface CustomValue {
  xp?: number;
}

export function XpEditor({
  autoXp, value, onChange, maxXp, idPrefix,
}: {
  autoXp: number;
  value: CustomValue;
  onChange: (v: CustomValue) => void;
  maxXp: number;
  idPrefix: string;
}) {
  const custom = value.xp !== undefined;
  return (
    <div className="reward-editor">
      <label className="re-field re-xp" htmlFor={`${idPrefix}-xp`}>
        <span>XP</span>
        <input
          id={`${idPrefix}-xp`} type="number" min={0} max={maxXp} inputMode="numeric"
          placeholder={String(autoXp)} value={value.xp ?? ''}
          onChange={(e) => onChange({ xp: e.target.value === '' ? undefined : Number(e.target.value) })}
        />
      </label>
      <button type="button" className="link re-reset" disabled={!custom} onClick={() => onChange({})}>
        {custom ? 'Volver a automático' : 'Automático'}
      </button>
      <p className="re-hint">XP hasta {maxXp}. Los topes diarios siguen contando.</p>
    </div>
  );
}

/** Botón que despliega el editor dentro de un formulario de alta. */
export function CustomizeToggle({ open, onToggle, custom, label = 'XP' }: { open: boolean; onToggle: () => void; custom: boolean; label?: string }) {
  return (
    <button type="button" className={custom ? 'ghost small customize on' : 'ghost small customize'} aria-expanded={open} onClick={onToggle} title={`Ajustar: ${label}`}>
      <Icon name="sliders" /> {custom ? 'A medida' : label}
    </button>
  );
}

/** Editor en línea (nombre + XP) para una misión o hábito ya creado. */
export function InlineEdit({
  name, label, autoXp, initial, maxXp, idPrefix, onSave, onCancel, extra,
}: {
  name: string;
  label: string;
  autoXp: number;
  initial: CustomValue;
  maxXp: number;
  idPrefix: string;
  onSave: (name: string, v: CustomValue) => void;
  onCancel: () => void;
  extra?: ReactNode;
}) {
  const [title, setTitle] = useState(name);
  const [value, setValue] = useState<CustomValue>(initial);
  function submit(e: FormEvent) {
    e.preventDefault();
    if (!title.trim()) return;
    onSave(title, { xp: value.xp });
  }
  return (
    <form className="inline-edit" onSubmit={submit}>
      <input id={`${idPrefix}-name`} value={title} onChange={(e) => setTitle(e.target.value)} maxLength={80} aria-label={label} />
      {extra}
      <XpEditor autoXp={autoXp} value={value} onChange={setValue} maxXp={maxXp} idPrefix={idPrefix} />
      <div className="inline-edit-actions">
        <button type="button" className="ghost" onClick={onCancel}>Cancelar</button>
        <button type="submit" className="primary">Guardar</button>
      </div>
    </form>
  );
}
