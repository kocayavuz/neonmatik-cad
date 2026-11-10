import { ChannelLightControls } from '../controls/ChannelLightControls';
import { useT } from '../../i18n/useT';
import { useProject } from '../../state/store';
import { ExportPanel } from './ExportPanel';
import { ProfilePanel } from './ProfilePanel';

export function RightPanel() {
  const t = useT();
  const stage = useProject((state) => state.stage);
  const exportMode = stage === 'manufacture';

  return (
    <aside className="panel panel-right">
      <div className="panel-head">
        <h1>{exportMode ? t('stageExport') : t('stageProfile')}</h1>
      </div>
      <div className="panel-pin">
        <ChannelLightControls />
      </div>
      <div className="panel-body">
        {exportMode ? <ExportPanel /> : <ProfilePanel />}
      </div>
    </aside>
  );
}
