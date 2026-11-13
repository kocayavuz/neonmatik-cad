import { EMPTY_ARRAY } from '../../state/emptyRefs';
import { LED_PRESETS } from '../../types/project';
import { useT } from '../../i18n/useT';
import { useProject } from '../../state/store';

/** Hint + swatches for the NeonFlex currently selected in the CAD view. */
export function PathNeonColors() {
  const t = useT();
  const paintOn = useProject((s) => s.manufacturing.paintByPath);
  const selectedPathId = useProject((s) => s.selectedPathId);
  const paths = useProject((s) => s.drawing?.paths ?? EMPTY_ARRAY);
  const pathColors = useProject((s) => s.appearance.pathColors);
  const led = useProject((s) => s.appearance.led);

  if (!paintOn) {
    return <p className="note">{t('paintByPathOffHint')}</p>;
  }

  if (!paths.length) {
    return <p className="note">{t('pathColorsEmpty')}</p>;
  }

  const index = selectedPathId ? paths.findIndex((p) => p.id === selectedPathId) : -1;
  const current = selectedPathId ? pathColors[selectedPathId] ?? led : led;

  return (
    <div className="path-neon-colors">
      <p className="note">{t('paintByPathPick')}</p>
      {selectedPathId && index >= 0 ? (
        <>
          <p className="path-neon-selected">{t('pathLetter', { n: index + 1 })}</p>
          <div className="neon-swatches path-neon-swatches" role="listbox" aria-label={t('pathColorPick')}>
            {LED_PRESETS.map((color) => (
              <button
                type="button"
                key={color.name}
                role="option"
                title={color.name}
                aria-selected={current.toLowerCase() === color.hex.toLowerCase()}
                className={current.toLowerCase() === color.hex.toLowerCase() ? 'on' : ''}
                style={{
                  background: color.hex,
                  boxShadow: `0 0 8px ${(color.glow ?? color.hex)}88`,
                }}
                onClick={() => useProject.getState().setPathColor(selectedPathId, color.hex)}
              />
            ))}
          </div>
          <div className="neon-custom row path-neon-custom">
            <label className="field">
              <span>HEX</span>
              <input
                value={current}
                onChange={(event) => {
                  const value = event.target.value.trim();
                  if (/^#([0-9a-fA-F]{3}|[0-9a-fA-F]{6})$/.test(value)) {
                    useProject.getState().setPathColor(selectedPathId, value);
                  }
                }}
              />
            </label>
            <label className="field">
              <span>RGB</span>
              <input
                type="color"
                value={/^#([0-9a-fA-F]{6})$/.test(current) ? current : '#FFB86B'}
                aria-label={t('pathColorPick')}
                onChange={(event) => useProject.getState().setPathColor(selectedPathId, event.target.value)}
              />
            </label>
          </div>
        </>
      ) : null}
      <div className="row path-neon-actions">
        <button type="button" onClick={() => useProject.getState().applyLedToAllPaths()}>
          {t('pathColorsApplyAll')}
        </button>
        <button
          type="button"
          disabled={!Object.keys(pathColors).length}
          onClick={() => useProject.getState().clearPathColors()}
        >
          {t('pathColorsClear')}
        </button>
      </div>
    </div>
  );
}
