import { useProject } from '../../state/store';

/** SignFlex-like Completa accessory strip for the generator. */
export function CompletaStrip() {
  const locale = useProject((s) => s.locale);
  const tr = locale === 'tr';
  const mfg = useProject((s) => s.manufacturing);
  const patchMfg = useProject((s) => s.patchMfg);
  const appearance = useProject((s) => s.appearance);
  const toggleShow = useProject((s) => s.toggleShow);

  const items: { id: string; label: string; on: boolean; onClick: () => void }[] = [
    {
      id: 'mounts',
      label: tr ? 'Ankraj' : 'Anchors',
      on: appearance.show.mounts,
      onClick: () => toggleShow('mounts'),
    },
    {
      id: 'bridges',
      label: tr ? 'Köprü' : 'Bridges',
      on: appearance.show.bridges,
      onClick: () => toggleShow('bridges'),
    },
    {
      id: 'cables',
      label: tr ? 'Kablo' : 'Cables',
      on: mfg.wiring.entries !== false,
      onClick: () =>
        patchMfg((m) => ({
          ...m,
          wiring: { ...m.wiring, entries: m.wiring.entries === false },
        })),
    },
    {
      id: 'tunnels',
      label: tr ? 'Tünel' : 'Tunnels',
      on: mfg.wiring.enabled,
      onClick: () => {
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
      on: mfg.split.enabled && ((mfg.split.cutsX?.length ?? 0) > 0 || (mfg.split.cutsY?.length ?? 0) > 0),
      onClick: () =>
        patchMfg((m) => ({
          ...m,
          split: {
            ...m.split,
            enabled: !m.split.enabled,
            keys: true,
            cutsX: m.split.cutsX ?? [],
            cutsY: m.split.cutsY ?? [],
          },
        })),
    },
    {
      id: 'cover',
      label: tr ? 'Kapak' : 'Cover',
      on: mfg.cover.mode !== 'none',
      onClick: () =>
        patchMfg((m) => ({
          ...m,
          cover: { ...m.cover, mode: m.cover.mode === 'none' ? 'rear' : 'none' },
        })),
    },
    {
      id: 'pins',
      label: tr ? 'Pim' : 'Pins',
      on: mfg.separatorPins,
      onClick: () => patchMfg((m) => ({ ...m, separatorPins: !m.separatorPins })),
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
        <button key={item.id} type="button" className={item.on ? 'on' : ''} title={item.label} onClick={item.onClick}>
          {item.label}
        </button>
      ))}
    </div>
  );
}
