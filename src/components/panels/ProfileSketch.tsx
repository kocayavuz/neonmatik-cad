import { useDeferredValue, useMemo } from 'react';
import { buildSection } from '../../geometry/profiles/section';
import { useT } from '../../i18n/useT';
import { useProject } from '../../state/store';

function stadiumPath(
  sx: (y: number) => number,
  sy: (z: number) => number,
  width: number,
  height: number,
  zFloor: number,
) {
  const half = width / 2;
  const rBot = Math.min(half * 0.42, height * 0.24);
  const rTop = Math.min(half * 0.98, height * 0.5);
  const z0 = zFloor;
  const z1 = zFloor + height;
  return [
    `M ${sx(-half + rBot)} ${sy(z0)}`,
    `L ${sx(half - rBot)} ${sy(z0)}`,
    `Q ${sx(half)} ${sy(z0)} ${sx(half)} ${sy(z0 + rBot)}`,
    `L ${sx(half)} ${sy(z1 - rTop)}`,
    `Q ${sx(half)} ${sy(z1)} ${sx(half - rTop)} ${sy(z1)}`,
    `L ${sx(-half + rTop)} ${sy(z1)}`,
    `Q ${sx(-half)} ${sy(z1)} ${sx(-half)} ${sy(z1 - rTop)}`,
    `L ${sx(-half)} ${sy(z0 + rBot)}`,
    `Q ${sx(-half)} ${sy(z0)} ${sx(-half + rBot)} ${sy(z0)}`,
    'Z',
  ].join(' ');
}

function diffuserPath(
  sx: (y: number) => number,
  sy: (z: number) => number,
  width: number,
  height: number,
  zFloor: number,
) {
  const half = width / 2;
  const foot = Math.min(1.1, height * 0.28);
  const dome = Math.max(0.6, height - foot);
  const zDome = zFloor + foot;
  const top = zDome + dome;
  return [
    `M ${sx(-half)} ${sy(zFloor)}`,
    `L ${sx(half)} ${sy(zFloor)}`,
    `L ${sx(half)} ${sy(zDome)}`,
    `Q ${sx(half)} ${sy(top)} ${sx(0)} ${sy(top)}`,
    `Q ${sx(-half)} ${sy(top)} ${sx(-half)} ${sy(zDome)}`,
    'Z',
  ].join(' ');
}

export function ProfileSketch({ compact = false }: { compact?: boolean }) {
  const t = useT();
  const generation = useProject((state) => state.generation);
  const gen1 = useProject((state) => state.gen1);
  const gen2 = useProject((state) => state.gen2);
  const gen3 = useProject((state) => state.gen3);
  // Keep the sketch responsive while gen params draft-update every slider tick.
  const deferredGen = useDeferredValue(
    useMemo(() => ({ generation, gen1, gen2, gen3 }), [generation, gen1, gen2, gen3]),
  );
  const section = useMemo(
    () => buildSection(deferredGen.generation, deferredGen.gen1, deferredGen.gen2, deferredGen.gen3),
    [deferredGen],
  );
  const points = section.loops.flat();
  let minY = Infinity;
  let maxY = -Infinity;
  let minZ = Infinity;
  let maxZ = -Infinity;
  for (const point of points) {
    minY = Math.min(minY, point.y);
    maxY = Math.max(maxY, point.y);
    minZ = Math.min(minZ, point.z);
    maxZ = Math.max(maxZ, point.z);
  }
  const neon = section.preview.neon;
  const led = section.preview.led;
  const silicone = section.preview.silicone;
  if (neon) {
    minY = Math.min(minY, -neon.width / 2);
    maxY = Math.max(maxY, neon.width / 2);
    minZ = Math.min(minZ, neon.z);
    maxZ = Math.max(maxZ, neon.z + neon.height);
  }
  if (led) {
    minY = Math.min(minY, -led.width / 2);
    maxY = Math.max(maxY, led.width / 2);
    minZ = Math.min(minZ, led.z);
    maxZ = Math.max(maxZ, led.z + led.height);
  }
  if (silicone) {
    minY = Math.min(minY, -silicone.width / 2);
    maxY = Math.max(maxY, silicone.width / 2);
    minZ = Math.min(minZ, silicone.z);
    maxZ = Math.max(maxZ, silicone.z + silicone.height);
  }

  const pad = 2.2;
  const width = Math.max(1, maxY - minY) + pad * 2;
  const height = Math.max(1, maxZ - minZ) + pad * 2;
  const sx = (y: number) => y - minY + pad;
  const sy = (z: number) => maxZ - z + pad;
  const d = section.loops
    .map((loop) => loop.map((point, index) => `${index ? 'L' : 'M'}${sx(point.y).toFixed(2)} ${sy(point.z).toFixed(2)}`).join(' ') + ' Z')
    .join(' ');

  const n = section.nominal;
  const labels: { x: number; y: number; text: string; anchor?: 'start' | 'middle' | 'end' }[] = [
    { x: sx(0), y: sy(n.outerHeight) - 0.35, text: `${n.outerHeight.toFixed(1)} mm`, anchor: 'middle' },
    { x: sx(n.outerWidth / 2 + n.baseMargin + 0.4), y: sy(n.outerHeight / 2), text: `${n.wallThickness.toFixed(1)} wall` },
    { x: sx(0), y: sy(n.floorZ) + 1.1, text: `${n.innerWidth.toFixed(1)} × ${n.channelDepth.toFixed(1)} cavity`, anchor: 'middle' },
  ];
  if (n.baseHeight > 0.05) {
    labels.push({ x: sx(0), y: sy(n.baseHeight / 2), text: `base ${n.baseHeight.toFixed(1)}`, anchor: 'middle' });
  }
  const wallProfile =
    generation === 2 ? gen2.wallProfile ?? 'straight' : generation === 1 ? gen1.wallProfile ?? 'straight' : 'straight';
  const endCap =
    generation === 2 ? gen2.endCap ?? 'round' : generation === 1 ? gen1.endCap ?? 'round' : 'round';
  if (wallProfile !== 'straight') {
    labels.push({
      x: sx(n.outerWidth / 2 + n.baseMargin + 0.4),
      y: sy(n.outerHeight) + 1.2,
      text: wallProfile,
    });
  }
  if (!compact) {
    labels.push({
      x: sx(-n.outerWidth / 2 - n.baseMargin - 0.2),
      y: sy(n.outerHeight / 2),
      text: `cap ${endCap}`,
      anchor: 'end',
    });
  }
  if (section.lip?.style === 'mid' && section.lip.fromFloor != null) {
    labels.push({
      x: sx(n.innerWidth / 2 - section.lip.width / 2),
      y: sy(n.floorZ + section.lip.fromFloor),
      text: `bead ${section.lip.width.toFixed(1)} @ ${section.lip.fromFloor.toFixed(1)}`,
      anchor: 'middle',
    });
  }

  return (
    <div className={`perfil ${compact ? 'perfil-compact' : ''}`}>
      {!compact && (
        <div className="perfil-head">
          <strong>{t('crossSection')}</strong>
          <span>{t('crossSectionHint')}</span>
        </div>
      )}
      <svg className="sketch perfil-svg" viewBox={`0 0 ${width} ${height}`} role="img" aria-label={t('crossSection')}>
        <path className="perfil-channel" d={d} />
        {neon && (
          <path
            className="perfil-neon"
            d={stadiumPath(sx, sy, neon.width, neon.height, neon.z)}
          />
        )}
        {led && (
          <rect className="perfil-led" x={sx(-led.width / 2)} y={sy(led.z + led.height)} width={led.width} height={led.height} />
        )}
        {silicone && (
          <path
            className="perfil-silicone"
            d={diffuserPath(sx, sy, silicone.width, silicone.height, silicone.z)}
          />
        )}
        <line className="perfil-dim" x1={sx(-n.outerWidth / 2)} y1={sy(0) + 0.7} x2={sx(n.outerWidth / 2)} y2={sy(0) + 0.7} />
        <text className="perfil-label" x={sx(0)} y={sy(0) + 1.55} textAnchor="middle">
          {n.outerWidth.toFixed(1)} mm
        </text>
        {labels.map((label, index) => (
          <text key={index} className="perfil-label" x={label.x} y={label.y} textAnchor={label.anchor ?? 'start'}>
            {label.text}
          </text>
        ))}
      </svg>
      {!compact && (
        <dl className="perfil-stats">
          <div><dt>{t('internalWidth')}</dt><dd>{n.innerWidth.toFixed(2)} mm</dd></div>
          <div><dt>{t('channelDepth')}</dt><dd>{n.channelDepth.toFixed(2)} mm</dd></div>
          <div><dt>{t('wallThickness')}</dt><dd>{n.wallThickness.toFixed(2)} mm</dd></div>
          <div><dt>{t('bottomThickness')}</dt><dd>{n.bottomThickness.toFixed(2)} mm</dd></div>
          <div><dt>{t('baseMargin')}</dt><dd>{n.baseMargin.toFixed(2)} mm</dd></div>
          <div><dt>{t('baseHeight')}</dt><dd>{n.baseHeight.toFixed(2)} mm</dd></div>
          <div><dt>{t('outerHeight')}</dt><dd>{n.outerHeight.toFixed(2)} mm</dd></div>
          <div><dt>{t('fitClearance')}</dt><dd>{n.insertionClearance.toFixed(2)} mm</dd></div>
        </dl>
      )}
    </div>
  );
}
