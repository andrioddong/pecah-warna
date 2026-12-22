---
project: PecahWarna Sablon
register: product
aesthetic_direction: technical / utilitarian
color_strategy: full-palette
design_system: Existing PecahWarna CSS component system
design_variance: 3
motion_intensity: 2
visual_density: 5
---

## Design Read

A practical printmaking workbench: familiar controls stay quiet so artwork dimensions and registration marks remain the focus.

## Signature

The live SVG artboard is the product's signature. It shows the artwork, print bounds, registration marks, and their placement together before export.

## Color (locked)

Use the existing application tokens in `src/index.css`. This feature adds no new palette values.

| role | OKLCH | hex | use |
|------|-------|-----|-----|
| background | `oklch(0.964 0.007 89)` | `#f5f3ee` | Application background |
| surface | `oklch(1.000 0.000 90)` | `#ffffff` | Panels and controls |
| subtle | `oklch(0.940 0.010 88)` | `#eeebe4` | Quiet fills |
| text | `oklch(0.199 0.004 107)` | `#161614` | Primary text |
| secondary text | `oklch(0.409 0.010 92)` | `#4c4a44` | Supporting text |
| muted text | `oklch(0.556 0.013 90)` | `#76736b` | Labels and metadata |
| border | `oklch(0.907 0.013 87)` | `#e4e0d7` | Dividers and outlines |
| accent | `oklch(0.562 0.178 31)` | `#c83e2b` | Primary action and selected mark |
| accent hover | `oklch(0.490 0.157 31)` | `#a73120` | Hovered accent action |
| success | `oklch(0.448 0.108 151)` | `#166534` | Success |
| warning | `oklch(0.473 0.125 46)` | `#92400e` | Warning |
| danger | `oklch(0.505 0.190 28)` | `#b91c1c` | Destructive action |

Contrast pairs used by this feature: primary text on app background, 15.1:1; secondary text on white, 8.1:1; muted text on white, 4.7:1; white on accent, 5.0:1. Keep selected marks additionally identifiable by their position and focus outline, not color alone.

## Type (locked)

| role | family | use | notes |
|------|--------|-----|-------|
| display and body | Plus Jakarta Sans | Headings, labels, instructions | Existing application family; preserve current weights |
| utility | JetBrains Mono | Coordinates and dimensions | Existing application mono token |

## Scales (locked)

- Spacing: existing 4px rhythm (`0, 4, 8, 12, 16, 20, 24, 32, 40, 48, 64`).
- Radius: existing tokens `6, 9, 12, 16, 999px`; do not introduce new radii.
- Motion: existing `--ease: cubic-bezier(0.22, 1, 0.36, 1)`; transitions are brief and functional. Respect `prefers-reduced-motion`.
- Icons: existing Lucide React family.

## Voice

Register: plain, practical Indonesian. Use consistent action words such as “Pilih”, “Geser”, “Cermin”, “Manual”, and “Reset”. Avoid unexplained jargon.

Every screen must read as the same product if placed side by side.
