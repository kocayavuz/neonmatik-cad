import { useEffect, useRef, useState, type ReactNode } from 'react';
import {
  appearanceForPresentation,
  SAMPLE_SVG,
  type PresentationMode,
  type SurfaceMode,
} from '../../types/project';
import { useT } from '../../i18n/useT';
import { deleteGlobalPreset, type GlobalPreset } from '../../state/globalPresets';
import { useProject } from '../../state/store';

type MenuId = 'file' | 'edit' | 'tools' | 'view' | null;

function Menu({
  id,
  label,
  open,
  activeOpen,
  onOpen,
  children,
}: {
  id: Exclude<MenuId, null>;
  label: string;
  open: boolean;
  activeOpen: boolean;
  onOpen: (id: MenuId) => void;
  children: ReactNode;
}) {
  return (
    <div className={`app-menu ${open ? 'is-open' : ''}`}>
      <button
        type="button"
        className="app-menu-trigger"
        aria-expanded={open}
        aria-haspopup="menu"
        onClick={() => onOpen(open ? null : id)}
        onMouseEnter={() => {
          if (activeOpen) onOpen(id);
        }}
      >
        {label}
      </button>
      {open && (
        <div className="app-menu-dropdown" role="menu">
          {children}
        </div>
      )}
    </div>
  );
}

function Item({
  label,
  onClick,
  checked,
  disabled,
  tip,
}: {
  label: string;
  onClick: () => void;
  checked?: boolean;
  disabled?: boolean;
  tip?: string;
}) {
  return (
    <button
      type="button"
      role="menuitem"
      className={checked ? 'on' : ''}
      disabled={disabled}
      title={tip}
      onClick={onClick}
    >
      {checked != null && (
        <span className="app-menu-check" aria-hidden>
          {checked ? '✓' : ''}
        </span>
      )}
      <span>{label}</span>
    </button>
  );
}

function Sep() {
  return <div className="app-menu-sep" role="separator" />;
}

/** Photoshop-style header menus — tools live here, not in the viewport chrome. */
export function AppMenuBar({
  leftCollapsed,
  onToggleLeft,
  onSavePreset,
  presets,
  onLoadPreset,
  onPresetsChanged,
}: {
  leftCollapsed: boolean;
  onToggleLeft: () => void;
  onSavePreset: () => void;
  presets: GlobalPreset[];
  onLoadPreset: (preset: GlobalPreset) => void;
  onPresetsChanged: () => void;
}) {
  const t = useT();
  const [open, setOpen] = useState<MenuId>(null);
  const rootRef = useRef<HTMLDivElement>(null);
  const fileRef = useRef<HTMLInputElement>(null);

  const uiTool = useProject((s) => s.uiTool);
  const paintByPath = useProject((s) => s.manufacturing.paintByPath);
  const appearance = useProject((s) => s.appearance);
  const show = appearance.show;
  const manufacturing = useProject((s) => s.manufacturing);
  const drawing = useProject((s) => s.drawing);
  const selectedMountId = useProject((s) => s.selectedMountId);
  const selectedBridgeId = useProject((s) => s.selectedBridgeId);
  const undo = useProject((s) => s.undo);
  const redo = useProject((s) => s.redo);

  useEffect(() => {
    if (!open) return;
    const onDoc = (event: MouseEvent) => {
      const el = event.target as Node | null;
      if (rootRef.current && el && !rootRef.current.contains(el)) setOpen(null);
    };
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setOpen(null);
    };
    document.addEventListener('mousedown', onDoc);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('mousedown', onDoc);
      document.removeEventListener('keydown', onKey);
    };
  }, [open]);

  const close = () => setOpen(null);
  const run = (fn: () => void) => {
    fn();
    close();
  };

  const setTool = (tool: typeof uiTool) => {
    run(() => {
      useProject.getState().setPaintByPath(false);
      useProject.getState().setUiTool(tool);
    });
  };

  const anyMenuOpen = open != null;

  return (
    <div className="app-menu-bar" ref={rootRef} role="menubar" aria-label={t('toolbar')}>
      <input
        ref={fileRef}
        hidden
        type="file"
        accept=".svg,image/svg+xml"
        onChange={(event) => {
          const file = event.target.files?.[0];
          if (!file) return;
          const name = file.name;
          file
            .text()
            .then((content) => useProject.getState().setSvg(content, name))
            .catch((err: unknown) => {
              useProject.getState().setResult(null, err instanceof Error ? err.message : String(err));
            });
          event.target.value = '';
        }}
      />

      <Menu id="file" label={t('menuFile')} open={open === 'file'} activeOpen={anyMenuOpen} onOpen={setOpen}>
        <Item label={t('uploadSvg')} onClick={() => run(() => fileRef.current?.click())} />
        <Item
          label={t('loadSample')}
          onClick={() => run(() => useProject.getState().setSvg(SAMPLE_SVG, t('sampleName')))}
        />
        <Item
          label={t('clearDesign')}
          disabled={!drawing}
          tip={t('clearDesignTip')}
          onClick={() =>
            run(() => {
              if (window.confirm(t('clearDesignConfirm'))) useProject.getState().clearDesign();
            })
          }
        />
        <Sep />
        <Item label={t('menuSavePreset')} tip={t('menuSavePresetTip')} onClick={() => run(onSavePreset)} />
        {presets.length === 0 ? (
          <Item label={t('presetNone')} disabled onClick={() => undefined} />
        ) : (
          presets.map((preset) => (
            <div key={preset.name} className="app-menu-preset-row">
              <button
                type="button"
                role="menuitem"
                className="app-menu-preset-load"
                title={t('menuLoadPresetTip')}
                onClick={() => run(() => onLoadPreset(preset))}
              >
                {t('loadPreset')}: {preset.name}
              </button>
              <button
                type="button"
                className="app-menu-preset-del"
                title={t('deletePreset')}
                aria-label={`${t('deletePreset')} ${preset.name}`}
                onClick={() =>
                  run(() => {
                    deleteGlobalPreset(preset.name);
                    onPresetsChanged();
                  })
                }
              >
                ×
              </button>
            </div>
          ))
        )}
      </Menu>

      <Menu id="edit" label={t('menuEdit')} open={open === 'edit'} activeOpen={anyMenuOpen} onOpen={setOpen}>
        <Item label={t('undo')} onClick={() => run(undo)} />
        <Item label={t('redo')} onClick={() => run(redo)} />
        <Sep />
        <Item
          label={t('deleteSelection')}
          tip={t('deleteSelectionTip')}
          disabled={!selectedMountId && !selectedBridgeId}
          onClick={() => run(() => useProject.getState().deleteSelection())}
        />
        <Item
          label={t('clearBridges')}
          tip={t('clearBridgesTip')}
          disabled={
            !manufacturing.bridges.manual.length &&
            !manufacturing.bridges.enabledIds.length &&
            !(drawing?.bridges.length)
          }
          onClick={() => run(() => useProject.getState().clearBridges())}
        />
        <Item
          label={t('clearMounts')}
          tip={t('clearMountsTip')}
          disabled={!manufacturing.mounts.length}
          onClick={() => run(() => useProject.getState().clearMounts())}
        />
      </Menu>

      <Menu id="tools" label={t('menuTools')} open={open === 'tools'} activeOpen={anyMenuOpen} onOpen={setOpen}>
        <Item
          label={t('selectTool')}
          tip={t('selectToolTip')}
          checked={uiTool === 'select' && !paintByPath}
          onClick={() => setTool('select')}
        />
        <Item
          label={t('orbitTool')}
          tip={t('orbitToolTip')}
          checked={uiTool === 'orbit' && !paintByPath}
          onClick={() => setTool('orbit')}
        />
        <Sep />
        <Item
          label={t('paintByPath')}
          tip={t('paintByPathTip')}
          checked={paintByPath}
          onClick={() =>
            run(() => {
              const on = !useProject.getState().manufacturing.paintByPath;
              useProject.getState().setPaintByPath(on);
              if (on) useProject.getState().setUiTool('select');
            })
          }
        />
        <Item label={t('bridgeTool')} tip={t('bridgeToolTip')} checked={uiTool === 'bridge'} onClick={() => setTool('bridge')} />
        <Item
          label={t('tunnelTool')}
          tip={t('tunnelToolTip')}
          checked={manufacturing.wiring.enabled || uiTool === 'tunnel'}
          onClick={() =>
            run(() => {
              const state = useProject.getState();
              if (state.manufacturing.wiring.enabled && state.uiTool !== 'tunnel') {
                state.patchMfg((mfg) => ({
                  ...mfg,
                  wiring: { ...mfg.wiring, enabled: false, placing: false },
                }));
                state.setUiTool('select');
                return;
              }
              state.patchMfg((mfg) => ({
                ...mfg,
                wiring: {
                  ...mfg.wiring,
                  enabled: true,
                  entries: true,
                  showGuides: true,
                  linkIds: Array.from(new Set([...mfg.wiring.linkIds, ...mfg.bridges.enabledIds])),
                },
              }));
              if (!state.appearance.show.tunnels) {
                state.patchAppearance({ show: { ...state.appearance.show, tunnels: true } });
              }
              state.setUiTool('select');
            })
          }
        />
        <Item label={t('holeTool')} tip={t('holeToolTip')} checked={uiTool === 'hole'} onClick={() => setTool('hole')} />
        <Item label={t('cutTool')} tip={t('cutToolTip')} checked={uiTool === 'cut'} onClick={() => setTool('cut')} />
        <Item label={t('pinTool')} tip={t('pinToolTip')} checked={uiTool === 'pin'} onClick={() => setTool('pin')} />
        <Sep />
        <Item label={t('autoAnchors')} tip={t('autoAnchorsReplaceTip')} onClick={() => run(() => useProject.getState().autoAnchors())} />
        <Item
          label={t('rearCover')}
          checked={manufacturing.cover.mode === 'rear'}
          onClick={() =>
            run(() =>
              useProject.getState().patchMfg((mfg) => ({
                ...mfg,
                cover: { ...mfg.cover, mode: mfg.cover.mode === 'rear' ? 'none' : 'rear' },
              })),
            )
          }
        />
      </Menu>

      <Menu id="view" label={t('menuView')} open={open === 'view'} activeOpen={anyMenuOpen} onOpen={setOpen}>
        <Item label={leftCollapsed ? t('menuShowLeft') : t('menuHideLeft')} onClick={() => run(onToggleLeft)} />
        <Sep />
        {(['3d', '2d', 'cotas'] as const).map((layout) => (
          <Item
            key={layout}
            label={t(layout === '3d' ? 'view3d' : layout === '2d' ? 'view2d' : 'viewCotas')}
            checked={(appearance.viewLayout ?? '3d') === layout}
            onClick={() =>
              run(() =>
                useProject.getState().patchAppearance({
                  viewLayout: layout,
                  ...(layout === '2d' || layout === 'cotas'
                    ? { view: 'top' as const, projection: 'ortho' as const, show: { ...show, design: true } }
                    : {}),
                }),
              )
            }
          />
        ))}
        <Sep />
        <Item
          label={t('layerDesign')}
          checked={show.design !== false}
          onClick={() =>
            run(() => useProject.getState().patchAppearance({ show: { ...show, design: show.design === false } }))
          }
        />
        <Item
          label={t('layerChannel')}
          checked={!!show.channel}
          onClick={() =>
            run(() => useProject.getState().patchAppearance({ show: { ...show, channel: !show.channel } }))
          }
        />
        <Item
          label={t('layerNeon')}
          checked={!!show.silicone}
          onClick={() =>
            run(() => useProject.getState().patchAppearance({ show: { ...show, silicone: !show.silicone } }))
          }
        />
        <Item
          label={t('layerBridges')}
          checked={!!show.bridges}
          onClick={() =>
            run(() => {
              const on = !show.bridges;
              useProject.getState().patchAppearance({
                show: { ...show, bridges: on, tunnels: on || show.tunnels },
              });
            })
          }
        />
        <Item
          label={t('layerAll')}
          onClick={() =>
            run(() =>
              useProject.getState().patchAppearance({
                show: { ...show, design: true, channel: true, silicone: true, led: true, cover: true, parts: true },
              }),
            )
          }
        />
        <Sep />
        <Item
          label={t('viewProduct')}
          checked={(appearance.presentation ?? 'product') === 'product'}
          onClick={() =>
            run(() =>
              useProject.getState().patchAppearance(
                appearanceForPresentation('product' as PresentationMode, useProject.getState().appearance),
              ),
            )
          }
        />
        <Item
          label={t('viewManufacturing')}
          checked={appearance.presentation === 'manufacturing'}
          onClick={() =>
            run(() =>
              useProject.getState().patchAppearance(
                appearanceForPresentation('manufacturing' as PresentationMode, useProject.getState().appearance),
              ),
            )
          }
        />
        <Item
          label={t('viewCad')}
          checked={(appearance.surfaceMode ?? 'cad') === 'cad'}
          onClick={() => run(() => useProject.getState().patchAppearance({ surfaceMode: 'cad' as SurfaceMode }))}
        />
        <Item
          label={t('viewPrinted')}
          checked={appearance.surfaceMode === 'printed'}
          onClick={() => run(() => useProject.getState().patchAppearance({ surfaceMode: 'printed' as SurfaceMode }))}
        />
        <Sep />
        <Item
          label={t('wire')}
          checked={appearance.wireframe}
          onClick={() => run(() => useProject.getState().patchAppearance({ wireframe: !appearance.wireframe }))}
        />
        <Item
          label={t('section')}
          checked={appearance.section}
          onClick={() => run(() => useProject.getState().patchAppearance({ section: !appearance.section }))}
        />
        <Item
          label={appearance.projection === 'ortho' ? t('ortho') : t('persp')}
          onClick={() =>
            run(() =>
              useProject.getState().patchAppearance({
                projection: appearance.projection === 'ortho' ? 'perspective' : 'ortho',
              }),
            )
          }
        />
        <Item
          label={t('fitView')}
          onClick={() =>
            run(() =>
              useProject.getState().patchAppearance({
                fitNonce: (useProject.getState().appearance.fitNonce || 0) + 1,
              }),
            )
          }
        />
        <Item
          label={t('bedPrinter')}
          tip={t('bedSizeHint')}
          checked={(appearance.bedMode ?? 'modelo') === 'bed'}
          onClick={() =>
            run(() =>
              useProject.getState().patchAppearance({
                bedMode: (appearance.bedMode ?? 'modelo') === 'bed' ? 'modelo' : 'bed',
              }),
            )
          }
        />
      </Menu>
    </div>
  );
}
