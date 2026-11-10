# Reference comparison (SignFlex3D · LetraMaker · NEONMATIK)

Public product pages and demos only. No proprietary source was copied. Claims below are limited to what could be verified from public marketing, screenshots, and product copy.

## SignFlex3D (signflex3d.com) — verified from public site

Observed / stated publicly:

- Local-browser NeonFlex channel generator: SVG monotrazo (open stroke) required; filled text rejected.
- Text/logo/photo upload paths; design library for starters.
- **Gen 1**: solid silicone press-fit tube in a measured channel; example marketing dims `canal 6,2 × 10 mm · pared 1,5 · admite tapa`.
- **Gen 2**: lower/wider channel; strip in floor + separate silicone diffuser/hose with retention lip (`resalte`); example `canal 8 × 6,5 mm · pared 1,5 · resalte 0,7`.
- Gen switch preserves per-generation tweaks.
- Instant 3D preview with explode-style assembly storytelling (channel, bridges, anchors, tunnels, covers, LED rails).
- Manufacturing features marketed: measured channel fit, diffuser covers (internal/external/walled), hidden wiring tunnels, bed split, keyhole/screw anchors, letter bridges, LED guide rails, material list + costing with user prices.
- STL download is part of their commercial product (account/subscription); not free on their site.
- Also markets non-NeonFlex letter/lightbox box workflows (acrylic face, LED modules, spacers) — out of NEONMATIK’s NeonFlex-channel scope.

Useful ideas incorporated into NEONMATIK:

- Separate Gen 1 / Gen 2 settings that persist when switching.
- Monoline SVG honesty + clear rejection of filled text as centerline.
- Bridges, mounts, tunnels, covers, bed split, material list, user-priced costing.
- Fit clearances as starting points for *your* tube, not a universal NeonFlex standard.
- Exploded / layered assembly preview: channel/cover export is the Manifold solid; NeonFlex inserts are cavity-sized visual sweeps.

Not claimed without verification: exact proprietary mesh algorithms, private font libraries, paywalled STL internals, or that their example channel numbers apply to every commercial NeonFlex SKU.

## LetraMaker (letramaker.comunicacao3d.com) — partially verified

Publicly associated with channel-letter / lightbox CAD (text + fonts, SVG, STL/DXF, PDF tech sheets, bed packing, cable holes, spacer pins, parametric walls). Live page fetch timed out during this pass; earlier public demo/docs review still informs:

Useful ideas incorporated:

- Typography as a first-class design input (catalog + custom OFL fonts).
- Production PDF with measured geometry and estimates clearly separated.
- Costing with user unit prices.
- Part split / bed awareness.

NEONMATIK remains NeonFlex-channel focused (not a full acrylic lightbox style matrix). Features that could not be re-verified live in this pass are not asserted as “already matched.”

## Geometry priority (NEONMATIK)

1. Watertight Manifold solids with validated walls and cavities.
2. Configurable cross-section (width, depth, wall, base, lips, clearance, NeonFlex size).
3. Path quality (sampling, fillets, bend checks, self-intersection warnings).
4. Typography manufacturing warnings (sharp corners, tight curves, small enclosures, disconnected components) without auto-rewriting artwork.
5. Preview materials must not alter export meshes.
6. FDM readiness gate: do not label STL manufacturing-ready if validation fails.
