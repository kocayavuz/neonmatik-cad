import {
  appearanceForLitLevel,
  litLevelFromAppearance,
  type LitLevel,
} from '../../types/project';
import { useT } from '../../i18n/useT';
import { useProject } from '../../state/store';
import type { MessageKey } from '../../i18n/messages';

const LEVELS: { id: LitLevel; key: MessageKey }[] = [
  { id: 'off', key: 'litLevel_off' },
  { id: 'low', key: 'litLevel_low' },
  { id: 'mid', key: 'litLevel_mid' },
  { id: 'high', key: 'litLevel_high' },
];

/** Four-key neon light control: off · low · mid · high. */
export function LitLevelKeys({ compact = false }: { compact?: boolean }) {
  const t = useT();
  const appearance = useProject((s) => s.appearance);
  const patchAppearance = useProject((s) => s.patchAppearance);
  const active = litLevelFromAppearance(appearance);

  return (
    <div
      className={`lit-level-keys ${compact ? 'compact' : ''}`}
      role="group"
      aria-label={t('litLook')}
    >
      {!compact && <span className="lit-level-label">{t('litLook')}</span>}
      {LEVELS.map((level) => (
        <button
          type="button"
          key={level.id}
          className={active === level.id ? 'on' : ''}
          title={t(level.key)}
          onClick={() => patchAppearance(appearanceForLitLevel(level.id, appearance))}
        >
          {t(level.key)}
        </button>
      ))}
    </div>
  );
}
