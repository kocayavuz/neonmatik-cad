import { useProject } from '../../state/store';

/** SignFlex-like Completa accessory strip for the generator. */
export function CompletaStrip() {
  const locale = useProject((s) => s.locale);
  const tr = locale === 'tr';
  const bodyStyle = useProject((s) => s.bodyStyle ?? 'channel');
  const art = useProject((s) => s.art);
  const mfg = useProject((s) => s.manufacturing);
  const patchMfg = useProject((s) => s.patchMfg);
  const patchArt = useProject((s) => s.patchArt);
  const appearance = useProject((s) => s.appearance);
  const toggleShow = useProject((s) => s.toggleShow);
  const isArt = bodyStyle === 'art';

  type Item = {
    id: string;
    label: string;
    on: boolean;
    title?: string;
    disabled?: boolean;
    onClick: () => void;
  };

  const channelOnlyTip = tr
    ? 'Yalnızca standart kanal gövdesinde etkili'
    : 'Only applies to standard channel body';

  const items: Item[] = [
    {
      id: 'mounts',
      label: tr ? 'Ankraj' : 'Anchors',
      on: appearance.show.mounts,
      disabled: isArt,
      title: isArt ? channelOnlyTip : undefined,
      onClick: () => {
        if (isArt) return;
        toggleShow('mounts');
      },
    },
    {
      id: 'bridges',
      label: tr ? 'Köprü' : 'Bridges',
      on: appearance.show.bridges,
      disabled: isArt,
      title: isArt ? channelOnlyTip : undefined,
      onClick: () => {
        if (isArt) return;
        toggleShow('bridges');
      },
    },
    {
      id: 'cables',
      label: tr ? 'Kablo' : 'Cables',
      on: isArt ? art.cableHoleMm > 0.05 : mfg.wiring.entries !== false,
      title: isArt
        ? tr
          ? 'ART kablo deliği (Ø)'
          : 'ART cable hole (Ø)'
        : undefined,
      onClick: () => {
        if (isArt) {
          patchArt({ cableHoleMm: art.cableHoleMm > 0.05 ? 0 : 3.8 });
          return;
        }
        patchMfg((m) => ({
          ...m,
          wiring: { ...m.wiring, entries: m.wiring.entries === false },
        }));
      },
    },
    {
      id: 'tunnels',
      label: tr ? 'Tünel' : 'Tunnels',
      on: mfg.wiring.enabled,
      disabled: isArt,
      title: isArt ? channelOnlyTip : undefined,
      onClick: () => {
        if (isArt) return;
        const enabled = !mfg.wiring.enabled;
        patchMfg((m) => ({
          ...m,
          wiring: {
            ...m.wiring,
            enabled,
            entries: enabled ? true : m.wiring.entries,
            showGuides: enabled ? true : m.wiring.showGuides,
            linkIds: enabled
              ? Array.from(new Set([...(m.wiring.linkIds ?? []), ...m.bridges.enabledIds]))
              : m.wiring.linkIds,
            placing: false,
          },
        }));
        if (enabled && !appearance.show.tunnels) {
          useProject.getState().patchAppearance({
            show: { ...appearance.show, tunnels: true },
          });
        }
        useProject.getState().setUiTool('select');
      },
    },
    {
      id: 'split',
      label: tr ? 'Elle kes' : 'Manual cut',
      on: mfg.split.enabled,
      disabled: isArt,
      title: isArt
        ? channelOnlyTip
        : tr
          ? 'Açınca kesim aracına geçin; düzlem ekleyin'
          : 'Turns on split — use Cut tool to place planes',
      onClick: () => {
        if (isArt) return;
        const enabled = !mfg.split.enabled;
        patchMfg((m) => ({
          ...m,
          split: {
            ...m.split,
            enabled,
            keys: true,
            cutsX: m.split.cutsX ?? [],
            cutsY: m.split.cutsY ?? [],
          },
        }));
        if (enabled) useProject.getState().setUiTool('cut');
      },
    },
    {
      id: 'cover',
      label: tr ? 'Kapak' : 'Cover',
      on: mfg.cover.mode !== 'none',
      disabled: isArt,
      title: isArt ? channelOnlyTip : undefined,
      onClick: () => {
        if (isArt) return;
        patchMfg((m) => ({
          ...m,
          cover: { ...m.cover, mode: m.cover.mode === 'none' ? 'rear' : 'none' },
        }));
      },
    },
    {
      id: 'pins',
      label: tr ? 'Pim' : 'Pins',
      on: mfg.separatorPins,
      disabled: isArt || !mfg.split.enabled,
      title: isArt
        ? channelOnlyTip
        : !mfg.split.enabled
          ? tr
            ? 'Önce elle kesim açın'
            : 'Enable manual cut first'
          : undefined,
      onClick: () => {
        if (isArt || !mfg.split.enabled) return;
        patchMfg((m) => ({ ...m, separatorPins: !m.separatorPins }));
      },
    },
    {
      id: 'channel',
      label: tr ? 'Kanal' : 'Channel',
      on: appearance.show.channel,
      onClick: () => toggleShow('channel'),
    },
  ];

  return (
    <div className="completa-strip" role="toolbar" aria-label={tr ? 'Completa araçları' : 'Completa tools'}>
      {items.map((item) => (
        <button
          key={item.id}
          type="button"
          className={item.on ? 'on' : ''}
          title={item.title ?? item.label}
          disabled={item.disabled}
          onClick={item.onClick}
        >
          {item.label}
        </button>
      ))}
    </div>
  );
}
