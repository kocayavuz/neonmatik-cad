import { useT } from '../../i18n/useT';
import { useProject } from '../../state/store';

type ViewId = 'top' | 'bottom' | 'front' | 'back' | 'side' | 'left' | 'iso';

/** Corner view cube — click faces for top/bottom/side instead of camera toolbar presets. */
export function ViewCube() {
  const t = useT();
  const view = useProject((s) => s.appearance.view);

  const go = (next: ViewId) => {
    const appearance = useProject.getState().appearance;
    useProject.getState().patchAppearance({
      view: next,
      fitNonce: (appearance.fitNonce || 0) + 1,
    });
  };

  return (
    <div className="view-cube" aria-label={t('viewCube')}>
      <button type="button" className={`vc-face vc-top ${view === 'top' ? 'on' : ''}`} title={t('viewTop')} onClick={() => go('top')}>
        {t('viewTopShort')}
      </button>
      <div className="vc-mid">
        <button type="button" className={`vc-face ${view === 'left' ? 'on' : ''}`} title={t('viewLeft')} onClick={() => go('left')}>
          {t('viewLeftShort')}
        </button>
        <button type="button" className={`vc-face ${view === 'front' ? 'on' : ''}`} title={t('viewFront')} onClick={() => go('front')}>
          {t('viewFrontShort')}
        </button>
        <button type="button" className={`vc-face ${view === 'side' ? 'on' : ''}`} title={t('viewSide')} onClick={() => go('side')}>
          {t('viewRightShort')}
        </button>
        <button type="button" className={`vc-face ${view === 'back' ? 'on' : ''}`} title={t('viewBack')} onClick={() => go('back')}>
          {t('viewBackShort')}
        </button>
      </div>
      <button type="button" className={`vc-face vc-bottom ${view === 'bottom' ? 'on' : ''}`} title={t('viewBottom')} onClick={() => go('bottom')}>
        {t('viewBottomShort')}
      </button>
      <button type="button" className={`vc-face vc-iso ${view === 'iso' ? 'on' : ''}`} title={t('viewIso')} onClick={() => go('iso')}>
        {t('viewIsoShort')}
      </button>
    </div>
  );
}
