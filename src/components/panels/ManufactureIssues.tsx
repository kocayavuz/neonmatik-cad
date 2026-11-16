import { useMemo } from 'react';
import { analyzeManufacture, applyManufactureFix } from '../../geometry/paths/manufactureCheck';
import { type MessageKey } from '../../i18n/messages';
import { useT } from '../../i18n/useT';
import { useProject } from '../../state/store';

const MFG_KEYS = new Set<string>([
  'mfgSelfOverlap',
  'mfgSelfOverlapTip',
  'mfgPathCross',
  'mfgPathCrossTip',
  'mfgChannelClearance',
  'mfgChannelClearanceTip',
  'mfgChannelClearanceNearTip',
  'mfgTightBend',
  'mfgTightBendTip',
  'mfgProfilePinch',
  'mfgProfilePinchTip',
  'mfgFixScale',
  'mfgFixCorner',
  'manufactureMore',
]);

/** Compact manufacture warnings with optional one-click fixes (does not redesign the shell). */
export function ManufactureIssues() {
  const t = useT();
  const drawing = useProject((state) => state.drawing);
  const generation = useProject((state) => state.generation);
  const gen1 = useProject((state) => state.gen1);
  const gen2 = useProject((state) => state.gen2);
  const pathOptions = useProject((state) => state.pathOptions);
  const patchPath = useProject((state) => state.patchPath);

  const issues = useMemo(() => {
    if (!drawing?.paths.length) return [];
    const gen = generation === 2 ? gen2 : gen1;
    const inner =
      generation === 2
        ? gen2.internalMode === 'auto'
          ? gen2.diffuserWidth + gen2.insertionClearance + gen2.printingTolerance
          : gen2.channelWidth
        : gen1.internalMode === 'auto'
          ? gen1.neonWidth + gen1.insertionClearance + gen1.printingTolerance
          : gen1.internalChannelWidth;
    const outer = Math.max(1, inner) + Math.max(0.4, gen.wallThickness) * 2;
    return analyzeManufacture(drawing, {
      minBendRadius: pathOptions.minBendRadius,
      outerChannelWidth: outer,
      wallThickness: gen.wallThickness,
      currentCornerRadius: pathOptions.cornerRadius,
      currentScale: pathOptions.scale,
    });
  }, [drawing, generation, gen1, gen2, pathOptions]);

  if (!issues.length) return null;

  const text = (code: string, fallback: string, vars?: Record<string, string | number>) =>
    MFG_KEYS.has(code) ? t(code as MessageKey, vars) : fallback;

  return (
    <section className="sf-block manufacture-issues" aria-label={t('manufactureCheck')}>
      <h2 className="sf-block-title">{t('manufactureCheck')}</h2>
      <p className="note">{t('manufactureCheckHint')}</p>
      <ul className="issue-list">
        {issues.slice(0, 8).map((issue) => (
          <li key={issue.id} className={issue.level === 'error' ? 'issue-error' : 'issue-warn'}>
            <p>{text(issue.code, issue.message, issue.vars)}</p>
            <p className="note">{text(issue.suggestionCode, issue.suggestion, issue.suggestionVars)}</p>
            {issue.fix && (
              <button
                type="button"
                className="issue-fix"
                onClick={() => {
                  const next = applyManufactureFix(issue.fix!, {
                    cornerRadius: useProject.getState().pathOptions.cornerRadius,
                    scale: useProject.getState().pathOptions.scale,
                  });
                  patchPath(next);
                }}
              >
                {text(issue.fix.labelCode, issue.fix.label, issue.fix.labelVars)}
              </button>
            )}
          </li>
        ))}
      </ul>
      {issues.length > 8 && (
        <p className="note">{t('manufactureMore', { n: issues.length - 8 })}</p>
      )}
    </section>
  );
}
