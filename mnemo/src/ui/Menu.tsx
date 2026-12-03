import { useEffect, useRef, type KeyboardEvent } from 'react';
import { NAME } from '../content';
import type { Mode } from '../types';

export type MenuChoice = 'where' | 'todo' | 'progress' | 'who' | 'settings';

const ITEMS: { id: MenuChoice; label: string }[] = [
  { id: 'where', label: 'Où suis-je ?' },
  { id: 'todo', label: 'Que faire ici ?' },
  { id: 'progress', label: 'Ma progression' },
  { id: 'who', label: 'Qui es-tu ?' },
  { id: 'settings', label: 'Réglages…' },
];

/** Opened by a click on Mnémo: focus moves into it (user-initiated), arrows navigate, Esc/Tab close (focus returns to Mnémo). */
export function Menu({ id, onPick, onClose }: { id: string; onPick: (c: MenuChoice) => void; onClose: () => void }) {
  const ref = useRef<HTMLUListElement>(null);
  useEffect(() => {
    ref.current?.querySelector<HTMLButtonElement>('button')?.focus();
  }, []);
  const onKey = (e: KeyboardEvent) => {
    const items = [...(ref.current?.querySelectorAll<HTMLButtonElement>('button') ?? [])];
    const i = items.indexOf(document.activeElement as HTMLButtonElement);
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      e.preventDefault();
      const n = items.length;
      items[(i + (e.key === 'ArrowDown' ? 1 : n - 1)) % n]?.focus();
    } else if (e.key === 'Home') {
      e.preventDefault();
      items[0]?.focus();
    } else if (e.key === 'End') {
      e.preventDefault();
      items[items.length - 1]?.focus();
    } else if (e.key === 'Tab') {
      e.preventDefault();
      onClose();
    }
  };
  return (
    <ul ref={ref} id={id} className="mnemo-menu" role="menu" aria-label={`Demander à ${NAME}`} lang="fr" onKeyDown={onKey}>
      {ITEMS.map((it) => (
        <li key={it.id} role="none">
          <button type="button" role="menuitem" className="mnemo-menu__item" onClick={() => onPick(it.id)}>
            {it.label}
          </button>
        </li>
      ))}
    </ul>
  );
}

export interface SettingsProps {
  id: string;
  mode: Mode;
  snoozed: boolean;
  voice: boolean;
  onMode: (m: Mode) => void;
  onSnooze: () => void;
  onVoice: (on: boolean) => void;
  onClose: () => void;
}

/** Non-modal settings popover. */
export function Settings({ id, mode, snoozed, voice, onMode, onSnooze, onVoice, onClose }: SettingsProps) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    ref.current?.querySelector<HTMLInputElement>('input:checked, input')?.focus();
  }, []);
  const current = snoozed ? 'snooze' : mode;
  const opt = (value: string, label: string, hint: string, onChange: () => void) => (
    <label className="mnemo-radio">
      <input type="radio" name={`${id}-mode`} value={value} checked={current === value} onChange={onChange} />
      <span><strong>{label}</strong> <small>{hint}</small></span>
    </label>
  );
  return (
    <div ref={ref} id={id} className="mnemo-settings" role="dialog" aria-label={`Réglages de ${NAME}`} lang="fr">
      <fieldset>
        <legend>Présence de {NAME}</legend>
        {opt('on', 'Actif', 'conseille au bon moment', () => onMode('on'))}
        {opt('quiet', 'Discret', 'répond seulement si on le touche', () => onMode('quiet'))}
        {opt('off', 'Muet', 'dort dans un coin', () => onMode('off'))}
        {opt('snooze', 'Sieste', 'dort 15 minutes', onSnooze)}
      </fieldset>
      <label className="mnemo-check">
        <input type="checkbox" checked={voice} onChange={(e) => onVoice(e.target.checked)} />
        <span>Voix (le texte reste affiché)</span>
      </label>
      <p className="mnemo-settings__keys">Raccourcis : <kbd>M</kbd> muet / réveil, <kbd>Échap</kbd> fermer.</p>
      <button type="button" className="mnemo-btn" onClick={onClose}>Fermer</button>
    </div>
  );
}
