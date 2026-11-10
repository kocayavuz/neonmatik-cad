import { useEffect } from 'react';
import { LeftPanel } from '../components/panels/LeftPanel';
import { Viewport } from '../components/viewport/Viewport';
import { useModel } from '../hooks/useModel';
import { useT } from '../i18n/useT';
import { useProject, type AppStage } from '../state/store';

const STAGES: AppStage[] = ['design', 'build', 'manufacture'];

export function App() {
  useModel();
  const t = useT();
  const locale = useProject((state) => state.locale);
  const setLocale = useProject((state) => state.setLocale);
  const name = useProject((state) => state.name);
  const generation = useProject((state) => state.generation);
  const undo = useProject((state) => state.undo);
  const redo = useProject((state) => state.redo);
  const result = useProject((state) => state.result);
  const status = useProject((state) => state.status);
  const drawing = useProject((state) => state.drawing);
  const stage = useProject((state) => state.stage);
  const setStage = useProject((state) => state.setStage);

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (!(event.metaKey || event.ctrlKey) || event.key.toLowerCase() !== 'z') return;
      event.preventDefault();
      if (event.shiftKey) redo();
      else undo();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [redo, undo]);

  const genLabel = generation === 1 ? t('gen1') : generation === 2 ? t('gen2') : t('gen3');
  const stageLabels = {
    design: t('stageDesign'),
    build: t('stageProfile'),
    manufacture: t('stageExport'),
  };
  const bad = result?.validation.some((item) => !item.watertight);

  return (
    <div className="app sf-shell">
      <header className="top">
        <div className="brand">
          Neonmatik <em>CAD</em>
        </div>
        <input
          className="name"
          value={name}
          aria-label={t('projectName')}
          onChange={(event) => useProject.getState().patch({ name: event.target.value })}
        />

        <nav className="stage-seg" aria-label="Workflow">
          {STAGES.map((id, index) => (
            <button type="button" key={id} className={stage === id ? 'on' : ''} onClick={() => setStage(id)}>
              <span className="step">{index + 1}</span>
              {stageLabels[id]}
            </button>
          ))}
        </nav>

        <div className="top-spacer" />
        <div className="top-actions">
          <button type="button" onClick={undo}>{t('undo')}</button>
          <button type="button" onClick={redo}>{t('redo')}</button>
          <div className="lang" title={t('language')}>
            <button type="button" className={locale === 'en' ? 'on' : ''} onClick={() => setLocale('en')}>EN</button>
            <button type="button" className={locale === 'tr' ? 'on' : ''} onClick={() => setLocale('tr')}>TR</button>
          </div>
        </div>
      </header>

      <LeftPanel />

      <main className="workspace">
        <Viewport />
      </main>

      <footer className="status">
        <span>{result ? `${result.material.size.x.toFixed(1)} × ${result.material.size.y.toFixed(1)} × ${result.material.size.z.toFixed(1)} mm` : '—'}</span>
        <span>{drawing ? `${(drawing.length / 1000).toFixed(3)} m` : '—'}</span>
        <span className={bad ? 'warn' : ''}>
          {status === 'building' ? t('building') : bad ? t('checkMesh') : status === 'error' ? t('fault') : t('solid')}
        </span>
        <span>{stageLabels[stage]}</span>
        <span>{genLabel}</span>
        <span>mm</span>
      </footer>
    </div>
  );
}
