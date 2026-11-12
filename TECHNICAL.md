# NEONMATIK CAD

Browser CAD for turning a monoline SVG into a 3D-printable NeonFlex mounting channel. Geometry runs locally. There is no account, subscription, or remote API.

## Run

```bash
npm install
npm test
npm run dev
```

Open the local Vite URL. The sample monoline is loaded. Upload an SVG whose paths are open centerline strokes (`fill="none"`), not filled text or filled outlines.

The UI language toggles with **EN / TR** in the top bar. The choice is stored in `localStorage` as `neonmatik-cad-locale`. The first visit follows the browser language when it starts with `tr`.

Workflow stages: **Design → Build → Manufacture**. Design supports SVG import, a curated OFL/Apache/built-in font library (categories, search, favorites, custom TTF/OTF import, live preview, manufacturing compatibility warnings), and scale/offset/rotation. Build holds Gen 1 / 2 / 3 and manufacturing options. Manufacture runs FDM printability checks (nozzle, layer height, min wall), costs with your unit prices, and exports STL / 3MF / JSON / production PDF only when the mesh is closed and printability has no errors.

The 3D viewport uses silicone-like materials, bloom when LEDs are on, optional wall/ground planes, studio/wall/black/grid backgrounds, layer visibility, section cut, and exploded assembly. Export meshes remain the Manifold channel/cover solids. NeonFlex / LED / diffuser inserts in the viewport are non-exported sweeps sized to the cavity for assembly preview. Camera framing uses the channel bbox origin + size. Reference notes: `reports/reference-comparison.md`.

## Geometry

- SVG commands M, L, H, V, C, S, Q, T, A, plus transforms, viewBox scaling, and groups.
- Generation 1 and 2: Clipper stroke offset with round joins (butt ends on open paths), then Manifold extrude and boolean subtraction for the cavity, lips, rails, tunnels, mounts, and bed cuts. NeonFlex preview bodies are swept stadium/diffuser profiles with section-preserving frames (no miter twist).
- Generation 3: a separate flared cross-section (drafted walls, wedge or bead lip, optional slotted skin). It is swept and accepted only if Manifold can build a solid.
- Units are millimeters. Straight Generation 1 test stock is a 100 mm line, 6 mm tube, 0 clearance, 1.2 mm walls, 1.5 mm floor, 6 mm depth. Section area is 27 mm². Target solid volume is 2700 mm³. The automated test requires a watertight mesh within 2600–2800 mm³ and an external width of 8.4 mm.

## Bed size

No brand printer presets. The user sets bed X × Y × Z (mm) under **Tabla boyutu / Bed size**. Default 220 × 220 × 250.

## Limits

- Paths are planar. The channel opens upward, which is the print orientation.
- Fit clearances (0.15 / 0.35 / 0.60 mm) are starting points. Real fit depends on the filament, calibration, shrinkage, and the measured NeonFlex.
- Generation 1 does not add a separate LED-strip length. The LEDs are inside the silicone.
- Mass is the CAD solid volume times the density you enter. It is not a slicer estimate. The default 1.24 g/cm³ is a typical PLA solid density.
- A cable link is bored only through a bridge you confirm.
- Self-crossing centerlines are unioned for Generation 1 and 2. Inspect the crossing before printing.
- The 3MF file is a millimeter mesh package, not a full printer project.
- These tests do not certify production tooling. Read `reports/geometry-validation.md`.

## Desktop (Mac) — Tauri

Web (Vercel) and desktop are separate build paths:

- **Vercel / site:** `npm run build` → `dist/` (unchanged)
- **Mac app + DMG:** `npm run tauri:build` → copy/open from `desktop-dist/` (or Tauri’s `bundle/` output)

Requires Rust (`rustup`) and Xcode Command Line Tools. Does not change the Vercel deploy.

Dev desktop window: `npm run tauri:dev`

Unsigned DMGs may show macOS Gatekeeper warnings until Apple notarization (Apple Developer account).

App Store / iPad (Capacitor) is a later step and also stays separate from Vercel.
