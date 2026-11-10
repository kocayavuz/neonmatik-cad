# SignFlex3D ↔ NEONMATIK comparison

Investigated live at `https://signflex3d.com/motor/index.html?lang=es` (2026-11-09).
3D preview is free without account; STL download requires account (not tested beyond UI).
Proprietary mesh algorithms were not inspected — only public controls, profile overlay, and stated dimensions.

## What SignFlex3D does correctly (observed)

### Gen 1 defaults (live sliders)
| Parameter | Value |
|-----------|-------|
| Channel internal width | **6.2 mm** |
| Cavity depth | **10 mm** |
| Wall | **1.5 mm** |
| Floor (fondo) | **1.0 mm** |
| NeonFlex W × H | **6 × 11 mm** |
| Base margin / height | **8 / 3 mm** |

Silicone is **narrower** than cavity (~0.2 mm clearance) and **taller** than cavity (11 vs 10) so the light face protrudes above the walls.

Dedicated **PERFIL DE CORTE** overlay annotates cavity, walls, floor, base flange, and totals.

### Gen 2 defaults (live sliders)
| Parameter | Value |
|-----------|-------|
| Channel internal width | **8 mm** |
| Cavity depth | **6.5 mm** |
| Wall | **1.5 mm** |
| Floor | **1.2 mm** |
| Retention bead (resalte) | **0.7 mm** into cavity |
| Bead height from floor | **4.5 mm** |
| Bead shape | V-tip (or straight) |
| Base | same 8 / 3 mm |

Lower, wider channel; LED flat on floor; silicone diffuser walls/locks on the bead.

### Workflow / UX
- Simple vs Complete view
- Drag SVG, live 3D, print-bed view
- Anchors, bridges, cables, tunnels, split, cover (Expert)
- Light on/off + color swatches
- Split closed curves (O/0) into two open arcs
- Round/semicircle channel ends; min bend radius field

## What NEONMATIK was getting wrong

1. Neon preview treated as LED strip / rectangular fill instead of silicone body sized independently of cavity.
2. Neon height often equal to cavity → no protruding light face.
3. No SignFlex-style **base flange** (margen/altura).
4. Gen2 lips modeled mainly as **top opening lips**, not a mid-height **retention bead**.
5. No dedicated annotated cross-section overlay.
6. Closed O paths not split into open arcs by default.
7. Corner/offset artifacts (miters) on curves — partially fixed with round joins + preserve-section sweeps.

## Algorithms to replace / extend

1. Gen1/2 section builders → match cavity vs neon dims + base flange solid.
2. Gen2 → mid-height retention bead geometry in section + Clipper cavity.
3. Preview neon → stadium silicone protruding above walls when height > depth.
4. UI → cross-section inspector panel driven by live nominal + preview dims.
5. Path option → optional split of closed loops into two open paths.

## Missing / lower priority vs SignFlex

- Drag-place anchors/bridges in 3D (partially present)
- Expert covers, rear covers, LED rails polish
- Print-bed packing visualization
- Part paint-by-segment colors

## Keep in NEONMATIK

- Local Manifold watertight export + printability gate
- Gen3 custom profile
- OFL font library + manufacturing warnings
- Free STL/3MF (no paywall)
