import { LED_PRESETS } from '../../types/project';
import { useProject } from '../../state/store';
import { LitLevelKeys } from './LitLevelKeys';
import { useT } from '../../i18n/useT';

export function NeonColors({ compact = false }: { compact?: boolean }) {
  const t = useT();
  const appearance = useProject((state) => state.appearance);
  const paintByPath = useProject((state) => state.manufacturing.paintByPath);
  const selectedPathId = useProject((state) => state.selectedPathId);
  const patchAppearance = useProject((state) => state.patchAppearance);

  const paintTarget = paintByPath && selectedPathId;
  const activeHex = paintTarget
    ? appearance.pathColors[selectedPathId] ?? appearance.led
    : appearance.led;

  const applyColor = (hex: string) => {
    if (paintTarget) useProject.getState().setPathColor(selectedPathId, hex);
    else patchAppearance({ led: hex });
  };

  return (
    <div className={`neon-colors ${compact ? 'compact' : ''}`}>
      {paintTarget ? <p className="note">{t('paintByPathEditing')}</p> : null}
      <div className="neon-swatches" role="listbox" aria-label={t('neonColor')}>
        {LED_PRESETS.map((color) => (
          <button
            type="button"
            key={color.name}
            role="option"
            title={color.name}
            aria-selected={activeHex.toLowerCase() === color.hex.toLowerCase()}
            className={activeHex.toLowerCase() === color.hex.toLowerCase() ? 'on' : ''}
            style={{ background: color.hex, boxShadow: appearance.ledOn ? `0 0 12px ${color.glow ?? color.hex}` : 'none' }}
            onClick={() => applyColor(color.hex)}
          />
        ))}
      </div>
      <div className="neon-custom row">
        <label className="field">
          <span>HEX</span>
          <input
            value={activeHex}
            onChange={(event) => {
              const value = event.target.value.trim();
              if (/^#([0-9a-fA-F]{3}|[0-9a-fA-F]{6})$/.test(value)) applyColor(value);
              else if (value.startsWith('#') && !paintTarget) patchAppearance({ led: value.slice(0, 7) });
            }}
          />
        </label>
        <label className="field">
          <span>RGB</span>
          <input
            type="color"
            value={/^#([0-9a-fA-F]{6})$/.test(activeHex) ? activeHex : '#FFB86B'}
            aria-label={t('customLed')}
            onChange={(event) => applyColor(event.target.value)}
          />
        </label>
      </div>
      <LitLevelKeys />
    </div>
  );
}

function isWhiteFamily(hex: string): boolean {
  const p = parseHex(hex);
  if (!p) return false;
  const [r, g, b] = p;
  const max = Math.max(r, g, b);
  const min = Math.min(r, g, b);
  // High luminance + low saturation (warm cream or cool blue-white).
  return max >= 140 && max - min <= 110;
}

export function resolveNeonLook(hex: string): { glow: string; core: string; off: string } {
  const preset = LED_PRESETS.find((item) => item.hex.toLowerCase() === hex.toLowerCase());
  const glow = preset?.glow ?? hex;
  // Whites: barely bleach — daylight vs cool white used to wash to the same white.
  const bleach = isWhiteFamily(hex) || isWhiteFamily(glow) ? 0.08 : 0.42;
  return {
    glow,
    core: preset?.glow ? mixHex(glow, '#ffffff', bleach) : mixHex(hex, '#ffffff', Math.min(0.32, bleach + 0.12)),
    off: preset?.off ?? '#d7dde4',
  };
}

function mixHex(a: string, b: string, t: number): string {
  const pa = parseHex(a);
  const pb = parseHex(b);
  if (!pa || !pb) return a;
  const m = (x: number, y: number) => Math.round(x + (y - x) * t);
  return `#${[m(pa[0], pb[0]), m(pa[1], pb[1]), m(pa[2], pb[2])]
    .map((n) => n.toString(16).padStart(2, '0'))
    .join('')}`;
}

function parseHex(hex: string): [number, number, number] | null {
  const h = hex.replace('#', '');
  const full = h.length === 3 ? h.split('').map((c) => c + c).join('') : h;
  if (!/^([0-9a-fA-F]{6})$/.test(full)) return null;
  return [parseInt(full.slice(0, 2), 16), parseInt(full.slice(2, 4), 16), parseInt(full.slice(4, 6), 16)];
}
