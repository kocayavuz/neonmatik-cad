import { useMemo, useState } from 'react';
import { NeonColors } from '../controls/NeonColors';
import { Check, NumberField, Section, Select } from '../controls/Fields';
import { useT } from '../../i18n/useT';
import {
  applyGlobalPreset,
  deleteGlobalPreset,
  readGlobalPresets,
  saveGlobalPreset,
} from '../../state/globalPresets';
import { activePrinter, toProject, useProject } from '../../state/store';
import { MATERIAL_PRESETS, type Appearance } from '../../types/project';
import { combineStl, download, meshTo3mf, meshToStl, mountsToSvg, outlineToSvg, toOrigin } from '../../geometry/export/files';
import { estimatePetgFilament } from '../../geometry/filamentEstimate';
import { buildProductionPdf, estimateCosts } from '../../export/productionPdf';
import type { MessageKey } from '../../i18n/messages';
import { projectJson, safe, zip } from './helpers';

const LAYER_KEYS: Record<keyof Appearance['show'], MessageKey> = {
  design: 'layerDesign',
  channel: 'layerChannel',
  led: 'layerLed',
  silicone: 'layerSilicone',
  cover: 'layerCover',
  tunnels: 'layerTunnels',
  mounts: 'layerMounts',
  bridges: 'layerBridges',
  parts: 'layerParts',
};

export function ExportPanel() {
  const t = useT();
  const state = useProject();
  const [presetTick, setPresetTick] = useState(0);
  const globalPresets = useMemo(() => readGlobalPresets(), [presetTick]);
  const result = state.result;
  const material = result?.material;
  const nominal = result?.nominal;
  const printability = result?.printability;
  const bad = result?.validation.some((item) => !item.watertight) || printability?.ready === false;
  const printable = Boolean(result && printability?.ready && !result.validation.some((item) => !item.watertight));
  const mount = state.manufacturing.mounts.find((item) => item.id === state.selectedMountId);
  const costs = material ? estimateCosts(material, state.manufacturing) : null;
  const petg = material
    ? estimatePetgFilament(material.solidVolumeMm3, material.density || state.manufacturing.filamentDensity)
    : null;
  const currency = state.manufacturing.costing.currency;
  const exportStl = () => {
    if (!printable) return;
    const meshes = (result?.meshes ?? []).filter((mesh) => mesh.export);
    if (!meshes.length) return;
    const art = (state.bodyStyle ?? 'channel') === 'art';
    // ART is always a single solid — download one STL without zip when possible.
    if (art && meshes.length === 1) {
      download(`${safe(state.name)}-art.stl`, meshToStl(toOrigin(meshes[0]!)), 'model/stl');
      return;
    }
    const files: Record<string, Uint8Array> = {};
    meshes.forEach((mesh, index) => {
      files[`${safe(state.name)}-${mesh.name.replace(/\s+/g, '-').toLowerCase()}-${index + 1}.stl`] = new Uint8Array(meshToStl(toOrigin(mesh)));
    });
    download(`${safe(state.name)}-stl.zip`, zip(files), 'application/zip');
  };

  return (
    <div className="stage-panel">
      <header className="stage-head">
        <h2>{t('stageExport')}</h2>
        <p>{t('stageExportHint')}</p>
      </header>

      <div className={`status-banner ${bad ? 'bad' : printable ? 'good' : ''}`}>
        {state.status === 'building'
          ? t('buildingSolid')
          : bad
            ? t('needsFix')
            : printable
              ? t('readyToExport')
              : t('uploadCenterline')}
      </div>

      {nominal && (
        <dl className="stats compact">
          <div><dt>{t('internalWidthLabel')}</dt><dd>{nominal.innerWidth.toFixed(2)} mm</dd></div>
          <div><dt>{t('externalWidth')}</dt><dd>{nominal.outerWidth.toFixed(2)} mm</dd></div>
          <div><dt>{t('depth')}</dt><dd>{nominal.channelDepth.toFixed(2)} mm</dd></div>
          <div><dt>{t('externalHeight')}</dt><dd>{nominal.outerHeight.toFixed(2)} mm</dd></div>
          <div><dt>{t('wall')}</dt><dd>{nominal.wallThickness.toFixed(2)} mm</dd></div>
          <div><dt>{t('floor')}</dt><dd>{nominal.bottomThickness.toFixed(2)} mm</dd></div>
        </dl>
      )}

      {material && (
        <dl className="stats compact">
          <div><dt>{t('centerline')}</dt><dd>{(material.centerlineMm / 1000).toFixed(3)} m</dd></div>
          <div><dt>{t('neonFlex')}</dt><dd>{material.neonMm ? `${(material.neonMm / 1000).toFixed(3)} m` : t('noSeparateTube')}</dd></div>
          <div><dt>{t('ledStrip')}</dt><dd>{material.ledMm ? `${(material.ledMm / 1000).toFixed(3)} m` : t('insideTube')}</dd></div>
          <div><dt>{t('solidVolume')}</dt><dd>{material.solidVolumeMm3.toFixed(0)} mm³</dd></div>
          <div><dt>{t('massAt', { d: material.density })}</dt><dd>{material.massG.toFixed(1)} g</dd></div>
          {petg ? (
            <>
              <div>
                <dt title={t('petgFilamentTip')}>{t('petgFilament')}</dt>
                <dd>
                  {petg.massG.toFixed(1)} g · {petg.lengthM.toFixed(2)} m
                </dd>
              </div>
              <div>
                <dt>{t('petgFilamentSpool')}</dt>
                <dd>Ø{petg.diameterMm.toFixed(2)} mm · {petg.densityGPerCm3.toFixed(2)} g/cm³</dd>
              </div>
            </>
          ) : null}
          <div><dt>{t('bedSections')}</dt><dd>{material.sections}</dd></div>
        </dl>
      )}

      <p className="note">{t('petgFilamentTip')}</p>
      <p className="note">{t('productionNote')}</p>

      {state.error && <p className="warn">{state.error}</p>}
      {result?.validation.map((item) => (
        <p key={item.name} className={item.watertight ? 'ok' : 'warn'}>
          {item.name}: {item.triangles} {t('triangles')}, {item.watertight ? t('closedSolid') : `${item.boundaryEdges} ${t('openEdges')}, ${item.nonManifoldEdges} ${t('nonManifold')}`}
        </p>
      ))}
      {printability?.issues.map((issue, index) => (
        <p key={`p-${index}`} className={issue.level === 'error' ? 'warn' : issue.level === 'warn' ? 'warn' : 'note'}>
          {issue.message} {issue.suggestion}
        </p>
      ))}
      {result?.warnings.map((warning, index) => (
        <p key={index} className="warn">{warning}</p>
      ))}

      {/* Nozzle / FDM knobs stay as silent defaults for printability checks — bed size is under Tabla. */}

      {mount && (
        <div className="block">
          <p className="kicker">{t('selectedMount')}</p>
          <p>{mount.kind} @ {mount.x.toFixed(1)}, {mount.y.toFixed(1)} mm</p>
          <NumberField
            label="X"
            value={mount.x}
            step={0.5}
            unit="mm"
            onChange={(x) => {
              state.updateMount(mount.id, { x });
              state.requestRebuild();
            }}
          />
          <NumberField
            label="Y"
            value={mount.y}
            step={0.5}
            unit="mm"
            onChange={(y) => {
              state.updateMount(mount.id, { y });
              state.requestRebuild();
            }}
          />
          <NumberField
            label={t('diameter')}
            value={mount.diameter}
            step={0.1}
            min={0.5}
            onChange={(diameter) => {
              state.updateMount(mount.id, { diameter });
              state.requestRebuild();
            }}
          />
          <button type="button" onClick={() => state.removeMount()}>{t('removeMount')}</button>
        </div>
      )}

      {!printable && result && <p className="warn">{t('exportBlocked')}</p>}

      <div className="action-stack">
        <button type="button" className="primary" onClick={exportStl} disabled={!printable || !result?.meshes.some((mesh) => mesh.export)}>
          {t('stlPackage')}
        </button>
        <button
          type="button"
          disabled={!printable}
          onClick={() => {
            const meshes = (result?.meshes ?? []).filter((mesh) => mesh.export);
            if (!meshes.length || !printable) return;
            download(`${safe(state.name)}-assembly.stl`, combineStl(meshes.map((mesh) => ({ positions: mesh.positions, indices: mesh.indices }))), 'model/stl');
          }}
        >
          {t('assemblyStl')}
        </button>
        <button
          type="button"
          disabled={!printable}
          onClick={() => {
            const meshes = (result?.meshes ?? []).filter((mesh) => mesh.export);
            if (!meshes.length || !printable) return;
            download(`${safe(state.name)}.3mf`, meshTo3mf(meshes.map((mesh) => ({ name: mesh.name, mesh: toOrigin(mesh) }))), 'model/3mf');
          }}
        >
          3MF
        </button>
        <button
          type="button"
          onClick={() => {
            const outline = result?.coverOutline ?? [];
            if (!outline.length) return;
            download(`${safe(state.name)}-cover.svg`, outlineToSvg(outline, material?.size.x ?? 100, material?.size.y ?? 100), 'image/svg+xml');
          }}
        >
          {t('coverSvg')}
        </button>
        <button
          type="button"
          disabled={!state.manufacturing.mounts.length}
          onClick={() => {
            const mounts = state.manufacturing.mounts;
            if (!mounts.length) return;
            download(
              `${safe(state.name)}-mounts.svg`,
              mountsToSvg(
                mounts,
                material?.size.x ?? 100,
                material?.size.y ?? 100,
                result?.coverOutline,
              ),
              'image/svg+xml',
            );
          }}
        >
          {t('mountSvg')}
        </button>
        <button type="button" onClick={() => download(`${safe(state.name)}.json`, JSON.stringify(projectJson(), null, 2), 'application/json')}>
          {t('saveJson')}
        </button>
        <button
          type="button"
          disabled={!result}
          onClick={() => {
            if (!result || !costs) return;
            const pdf = buildProductionPdf({
              project: toProject(useProject.getState()),
              result,
              printerName: activePrinter(state).name,
              costs,
            });
            download(`${safe(state.name)}-production.pdf`, pdf, 'application/pdf');
          }}
        >
          {t('productionPdf')}
        </button>
      </div>
      <p className="note">{t('exportNote')}</p>

      <Section title={t('savedPresets')} open={false}>
        <label className="field">
          <span>{t('partNamePrefix')}</span>
          <input
            value={state.name}
            onChange={(event) => state.patch({ name: event.target.value || 'Sign' })}
          />
        </label>
        <p className="note">{t('menuSavePresetTip')}</p>
        <div className="row">
          <button
            type="button"
            onClick={() => {
              const name = window.prompt(t('savePreset'), state.name) || '';
              if (name.trim() && saveGlobalPreset(name.trim())) setPresetTick((n) => n + 1);
            }}
          >
            {t('savePreset')}
          </button>
        </div>
        {globalPresets.length === 0 ? (
          <p className="note">{t('presetNone')}</p>
        ) : (
          globalPresets.map((preset) => (
            <div key={preset.name} className="row">
              <button
                type="button"
                title={t('menuLoadPresetTip')}
                onClick={() => {
                  applyGlobalPreset(preset);
                  setPresetTick((n) => n + 1);
                }}
              >
                {t('loadPreset')}: {preset.name}
              </button>
              <button
                type="button"
                onClick={() => {
                  deleteGlobalPreset(preset.name);
                  setPresetTick((n) => n + 1);
                }}
              >
                {t('deletePreset')}
              </button>
            </div>
          ))
        )}
      </Section>

      {costs && (
        <Section title={t('costing')} open>
          <NumberField label={t('neonPrice')} value={state.manufacturing.costing.neonPerMeter} min={0} step={0.1} unit={currency} onChange={(neonPerMeter) => state.patchMfg((mfg) => ({ ...mfg, costing: { ...mfg.costing, neonPerMeter } }), { rebuild: false })} />
          <NumberField label={t('ledPrice')} value={state.manufacturing.costing.ledPerMeter} min={0} step={0.1} unit={currency} onChange={(ledPerMeter) => state.patchMfg((mfg) => ({ ...mfg, costing: { ...mfg.costing, ledPerMeter } }), { rebuild: false })} />
          <NumberField label={t('filamentPrice')} value={state.manufacturing.costing.filamentPerGram} min={0} step={0.001} unit={currency} onChange={(filamentPerGram) => state.patchMfg((mfg) => ({ ...mfg, costing: { ...mfg.costing, filamentPerGram } }), { rebuild: false })} />
          <NumberField label={t('screwPrice')} value={state.manufacturing.costing.screwUnit} min={0} step={0.01} unit={currency} onChange={(screwUnit) => state.patchMfg((mfg) => ({ ...mfg, costing: { ...mfg.costing, screwUnit } }), { rebuild: false })} />
          <NumberField label={t('coverCost')} value={state.manufacturing.costing.coverPerPart} min={0} step={0.1} unit={currency} onChange={(coverPerPart) => state.patchMfg((mfg) => ({ ...mfg, costing: { ...mfg.costing, coverPerPart } }), { rebuild: false })} />
          <NumberField label={t('wattsPerMeter')} value={state.manufacturing.costing.wattsPerMeter} min={0} step={0.5} unit="W" onChange={(wattsPerMeter) => state.patchMfg((mfg) => ({ ...mfg, costing: { ...mfg.costing, wattsPerMeter } }), { rebuild: false })} />
          <NumberField label={t('laborHours')} value={state.manufacturing.costing.laborHours} min={0} step={0.1} unit="h" onChange={(laborHours) => state.patchMfg((mfg) => ({ ...mfg, costing: { ...mfg.costing, laborHours } }), { rebuild: false })} />
          <NumberField label={t('laborRate')} value={state.manufacturing.costing.laborRate} min={0} step={1} unit={currency} onChange={(laborRate) => state.patchMfg((mfg) => ({ ...mfg, costing: { ...mfg.costing, laborRate } }), { rebuild: false })} />
          <NumberField label={t('marginPercent')} value={Math.round((state.manufacturing.costing.marginPercent ?? 0) * 100)} min={0} max={200} step={1} unit="%" onChange={(pct) => state.patchMfg((mfg) => ({ ...mfg, costing: { ...mfg.costing, marginPercent: pct / 100 } }), { rebuild: false })} />
          <NumberField label={t('shippingCost')} value={state.manufacturing.costing.shipping} min={0} step={0.5} unit={currency} onChange={(shipping) => state.patchMfg((mfg) => ({ ...mfg, costing: { ...mfg.costing, shipping } }), { rebuild: false })} />
          <label className="field">
            <span>{t('currency')}</span>
            <input value={currency} onChange={(event) => state.patchMfg((mfg) => ({ ...mfg, costing: { ...mfg.costing, currency: event.target.value || 'USD' } }), { rebuild: false })} />
          </label>
          <dl className="stats compact">
            <div><dt>{t('costNeon')}</dt><dd>{costs.neon.toFixed(2)} {currency}</dd></div>
            <div><dt>{t('costLed')}</dt><dd>{costs.led.toFixed(2)} {currency}</dd></div>
            <div><dt>{t('costFilament')}</dt><dd>{costs.filament.toFixed(2)} {currency}</dd></div>
            <div><dt>{t('costScrews')}</dt><dd>{costs.screws.toFixed(2)} {currency}</dd></div>
            <div><dt>{t('coverCost')}</dt><dd>{costs.cover.toFixed(2)} {currency}</dd></div>
            <div><dt>{t('shippingCost')}</dt><dd>{costs.shipping.toFixed(2)} {currency}</dd></div>
            <div><dt>{t('marginPercent')}</dt><dd>{costs.margin.toFixed(2)} {currency}</dd></div>
            <div><dt>{t('costPower')}</dt><dd>{costs.powerW.toFixed(1)} W</dd></div>
            <div><dt>{t('costTotal')}</dt><dd>{costs.total.toFixed(2)} {currency}</dd></div>
          </dl>
          <p className="note">{t('costNote')}</p>
        </Section>
      )}

      <Section title={t('layers')} open>
        <div className="chip-row">
          {(Object.keys(state.appearance.show) as (keyof Appearance['show'])[]).map((key) => (
            <button type="button" key={key} className={state.appearance.show[key] ? 'on' : ''} onClick={() => state.toggleShow(key)}>
              {t(LAYER_KEYS[key])}
            </button>
          ))}
        </div>
        <Check label={t('explode')} checked={state.appearance.exploded} onChange={(exploded) => state.patchAppearance({ exploded })} />
        <p className="note">{t('assemblyNote')}</p>
      </Section>

      <Section title={t('previewColors')} open={false}>
        <Select
          label={t('previewBg')}
          value={state.appearance.background}
          onChange={(background) => state.patchAppearance({ background: background as Appearance['background'] })}
          options={[
            { id: 'studio', label: t('bgStudio') },
            { id: 'wall', label: t('bgWall') },
            { id: 'black', label: t('bgBlack') },
            { id: 'grid', label: t('bgGrid') },
          ]}
        />
        <Check label={t('showWall')} checked={state.appearance.showWall} onChange={(showWall) => state.patchAppearance({ showWall })} />
        <NeonColors compact />
        <div className="swatches">
          {MATERIAL_PRESETS.map((color) => (
            <button type="button" key={color.name} title={color.name} style={{ background: color.hex }} onClick={() => state.patchAppearance({ channel: color.hex, channelFinish: color.finish })} />
          ))}
          <input type="color" value={state.appearance.channel} aria-label={t('customChannel')} onChange={(event) => state.patchAppearance({ channel: event.target.value })} />
        </div>
        <Check label={t('dottedLeds')} checked={state.appearance.dotted} onChange={(dotted) => state.patchAppearance({ dotted })} />
      </Section>

      <div className="stage-nav">
        <button type="button" onClick={() => state.setStage('build')}>{t('stageProfile')}</button>
      </div>
    </div>
  );
}
