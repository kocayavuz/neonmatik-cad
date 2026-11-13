import { useEffect, useRef, useState } from 'react';
import { useProject } from '../state/store';
import { THEME_IDS, THEMES, type ThemeId } from '../theme/themes';

export function ThemePicker() {
  const locale = useProject((s) => s.locale);
  const uiTheme = useProject((s) => s.uiTheme);
  const setUiTheme = useProject((s) => s.setUiTheme);
  const [open, setOpen] = useState(false);
  const rootRef = useRef<HTMLDivElement>(null);
  const tr = locale === 'tr';
  const active = THEMES[uiTheme];

  useEffect(() => {
    if (!open) return;
    const onPointer = (event: MouseEvent) => {
      if (!rootRef.current?.contains(event.target as Node)) setOpen(false);
    };
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setOpen(false);
    };
    window.addEventListener('mousedown', onPointer);
    window.addEventListener('keydown', onKey);
    return () => {
      window.removeEventListener('mousedown', onPointer);
      window.removeEventListener('keydown', onKey);
    };
  }, [open]);

  const pick = (id: ThemeId) => {
    setUiTheme(id);
    setOpen(false);
  };

  return (
    <div className={`theme-picker ${open ? 'open' : ''}`} ref={rootRef}>
      <button
        type="button"
        className="theme-picker-toggle"
        aria-haspopup="listbox"
        aria-expanded={open}
        title={tr ? 'Tema' : 'Theme'}
        onClick={() => setOpen((v) => !v)}
      >
        <span className="theme-swatches" aria-hidden>
          {active.swatches.map((color) => (
            <i key={color} style={{ background: color }} />
          ))}
        </span>
        <span className="theme-picker-label">{tr ? 'Tema' : 'Theme'}</span>
        <span className="theme-picker-chevron" aria-hidden>
          {open ? '▴' : '▾'}
        </span>
      </button>
      {open && (
        <ul className="theme-picker-list" role="listbox" aria-label={tr ? 'Temalar' : 'Themes'}>
          {THEME_IDS.map((id) => {
            const theme = THEMES[id];
            const selected = id === uiTheme;
            return (
              <li key={id} role="option" aria-selected={selected}>
                <button type="button" className={selected ? 'on' : ''} onClick={() => pick(id)}>
                  <span className="theme-swatches" aria-hidden>
                    {theme.swatches.map((color) => (
                      <i key={color} style={{ background: color }} />
                    ))}
                  </span>
                  <span>{tr ? theme.tr : theme.en}</span>
                </button>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
