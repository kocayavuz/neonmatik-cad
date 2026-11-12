import { useMemo, useState } from 'react';
import { useT } from '../../i18n/useT';
import { useProject } from '../../state/store';

/** Compact project switcher: new / open / reset / delete. */
export function ProjectsBar() {
  const t = useT();
  const projectId = useProject((s) => s.projectId);
  const name = useProject((s) => s.name);
  const [open, setOpen] = useState(false);
  const [tick, setTick] = useState(0);
  const projects = useMemo(() => useProject.getState().listProjects(), [open, tick, projectId, name]);

  const refresh = () => setTick((n) => n + 1);

  return (
    <div className="projects-bar">
      <button type="button" className="projects-toggle" onClick={() => setOpen((v) => !v)} title={t('projectsTip')}>
        {t('projects')}
      </button>
      <button
        type="button"
        title={t('newProjectTip')}
        onClick={() => {
          const label = window.prompt(t('newProjectPrompt'), t('newProjectDefault'));
          if (label === null) return;
          useProject.getState().newProject(label.trim() || undefined);
          refresh();
          setOpen(true);
        }}
      >
        {t('newProject')}
      </button>
      <button
        type="button"
        title={t('resetProjectTip')}
        onClick={() => {
          if (!window.confirm(t('resetProjectConfirm'))) return;
          useProject.getState().resetProject();
          refresh();
        }}
      >
        {t('resetProject')}
      </button>
      {open && (
        <div className="projects-menu" role="listbox" aria-label={t('projects')}>
          {projects.length === 0 ? (
            <p className="note">{t('noProjects')}</p>
          ) : (
            projects.map((item) => (
              <div key={item.id} className={`projects-row ${item.id === projectId ? 'on' : ''}`}>
                <button
                  type="button"
                  className="projects-open"
                  onClick={() => {
                    useProject.getState().openProject(item.id);
                    refresh();
                    setOpen(false);
                  }}
                >
                  <strong>{item.name || t('newProjectDefault')}</strong>
                  <span>{new Date(item.updatedAt).toLocaleString()}</span>
                </button>
                <button
                  type="button"
                  className="danger"
                  title={t('deleteProjectTip')}
                  disabled={projects.length <= 1 && item.id === projectId}
                  onClick={() => {
                    if (!window.confirm(t('deleteProjectConfirm', { name: item.name || t('newProjectDefault') }))) return;
                    useProject.getState().deleteProject(item.id);
                    refresh();
                  }}
                >
                  {t('delete')}
                </button>
              </div>
            ))
          )}
        </div>
      )}
    </div>
  );
}
