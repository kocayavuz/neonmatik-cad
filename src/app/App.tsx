import { useEffect, useState } from 'react';
import { AppMenuBar } from '../components/chrome/AppMenuBar';
import { ContextToolBar } from '../components/chrome/ContextToolBar';
import { LeftPanel } from '../components/panels/LeftPanel';
import { ProjectsBar } from '../components/panels/ProjectsBar';
import { Viewport } from '../components/viewport/Viewport';
import { useModel } from '../hooks/useModel';
import { useT } from '../i18n/useT';
import { ProductShell } from '../shell/ProductShell';
import { useProject, type AppStage } from '../state/store';

const STAGES: AppStage[] = ['design', 'build', 'manufacture'];
const PRESETS_KEY = 'neonmatik-generator-presets';
const LEFT_COLLAPSE_KEY = 'neonmatik-left-collapsed';

export function App() {
  useModel();
  const t = useT();
  const locale = useProject((state) => state.locale);
  const name = useProject((state) => state.name);
  const generation = useProject((state) => state.generation);
  const undo = useProject((state) => state.undo);
  const redo = useProject((state) => state.redo);
  const result = useProject((state) => state.result);
  const status = useProject((state) => state.status);
  const drawing = useProject((state) => state.drawing);
  const stage = useProject((state) => state.stage);
  const setStage = useProject((state) => state.setStage);
  const [fullscreen, setFullscreen] = useState(false);
  const [leftCollapsed, setLeftCollapsed] = useState(() => {
    try {
      return localStorage.getItem(LEFT_COLLAPSE_KEY) === '1';
    } catch {
      return false;
    }
  });

  useEffect(() => {
    try {
      localStorage.setItem(LEFT_COLLAPSE_KEY, leftCollapsed ? '1' : '0');
    } catch {
      /* ignore */
    }
  }, [leftCollapsed]);

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (!(event.metaKey || event.ctrlKey) || event.key.toLowerCase() !== 'z') return;
      const tag = (event.target as HTMLElement | null)?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;
      if ((event.target as HTMLElement | null)?.isContentEditable) return;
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
  const neonMm = result?.material.neonMm || result?.material.centerlineMm || drawing?.length || 0;
  const bomM = neonMm / 1000;

  const savePreset = () => {
    const label = window.prompt(locale === 'tr' ? 'Preset adı' : 'Preset name', name || 'Preset');
    if (!label) return;
    const snap = {
      name: label,
      generation: useProject.getState().generation,
      gen1: useProject.getState().gen1,
      gen2: useProject.getState().gen2,
      pathOptions: useProject.getState().pathOptions,
      manufacturing: useProject.getState().manufacturing,
    };
    try {
      const prev = JSON.parse(localStorage.getItem(PRESETS_KEY) || '[]') as unknown[];
      const next = [...prev.filter((p: any) => p?.name !== label), snap];
      localStorage.setItem(PRESETS_KEY, JSON.stringify(next));
    } catch {
      /* ignore */
    }
  };

  return (
    <ProductShell
      route="generator"
      title={locale === 'tr' ? 'JENERATÖR' : 'GENERATOR'}
      subtitle={locale === 'tr' ? 'Monoline SVG → neon kanal' : 'Monoline SVG → neon channel'}
      fullscreen={fullscreen}
      onToggleFullscreen={() => setFullscreen((v) => !v)}
      actions={
        <>
          <button type="button" onClick={() => setLeftCollapsed((v) => !v)}>
            {leftCollapsed ? t('menuShowLeft') : t('menuHideLeft')}
          </button>
          <button type="button" onClick={savePreset}>{locale === 'tr' ? 'Preset kaydet' : 'Save preset'}</button>
          <button type="button" onClick={undo}>{t('undo')}</button>
          <button type="button" onClick={redo}>{t('redo')}</button>
        </>
      }
    >
      <div
        className={`app sf-shell product-app ${fullscreen ? 'product-app-fs' : ''} ${leftCollapsed ? 'left-collapsed' : ''}`}
      >
        <header className="top generator-subtop">
          <button
            type="button"
            className="left-collapse-btn"
            title={leftCollapsed ? t('menuShowLeft') : t('menuHideLeft')}
            aria-pressed={leftCollapsed}
            onClick={() => setLeftCollapsed((v) => !v)}
          >
            {leftCollapsed ? '»' : '«'}
          </button>
          <AppMenuBar
            leftCollapsed={leftCollapsed}
            onToggleLeft={() => setLeftCollapsed((v) => !v)}
            onSavePreset={savePreset}
          />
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
          <div className="bom-chip" title={locale === 'tr' ? 'NeonFlex metre' : 'NeonFlex metres'}>
            {bomM > 0 ? `${bomM.toFixed(3)} m` : '— m'}
          </div>
          <ProjectsBar />
        </header>

        <ContextToolBar />

        {!leftCollapsed && <LeftPanel />}

        <main className="workspace">
          <Viewport />
        </main>

        <footer className="status">
          <span>{result ? `${result.material.size.x.toFixed(1)} × ${result.material.size.y.toFixed(1)} × ${result.material.size.z.toFixed(1)} mm` : '—'}</span>
          <span className={bad ? 'warn' : ''}>
            {status === 'building' ? t('building') : bad ? t('checkMesh') : status === 'error' ? t('fault') : t('solid')}
          </span>
          <span>{stageLabels[stage]}</span>
          <span>{genLabel}</span>
          <span className="status-spacer" aria-hidden />
          <span className="status-metraj" title={locale === 'tr' ? 'NeonFlex metraj' : 'NeonFlex length'}>
            {bomM > 0 ? `${bomM.toFixed(3)} m` : '— m'}
          </span>
        </footer>
      </div>
    </ProductShell>
  );
}
