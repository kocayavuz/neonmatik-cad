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
  const active = useProject((s) => litLevelFromAppearance(s.appearance));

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
          onPointerDown={(e) => e.stopPropagation()}
          onClick={(e) => {
            e.stopPropagation();
            const appearance = useProject.getState().appearance;
            useProject.getState().patchAppearance(appearanceForLitLevel(level.id, appearance));
          }}
        >
          {t(level.key)}
        </button>
      ))}
    </div>
  );
}
