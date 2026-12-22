---
project: PecahWarna Sablon
register: product
aesthetic_direction: industrial / signage
color_strategy: full-palette
design_system: Radix UI primitives, themed with the existing CSS component layer
design_variance: 6
motion_intensity: 3
visual_density: 6
---

## Design Read

A print-production control desk: make alignment, ink count, and output readiness legible at a glance, with the live artboard as the working instrument rather than decoration.

## Direction and Counterfactual

The chosen direction is **industrial / signage**. PecahWarna is a production tool for screen-print separation, so its visual language borrows from registration marks, calibrated rulers, ink labels, and shop-floor control surfaces. It does not imitate generic SaaS dashboards or a print shop website. The signature registration rail and ink-specific evidence make this identity specific to this workflow.

Counterfactual test: this would not be the default look for another dashboard. Its calibrated artboard frame, registration geometry, and print-plate preview are specific to color separation and screen-print preparation.

## Signature

The live SVG artboard is framed by a **registration rail**: fine measurement ticks, a clear trim boundary, and restrained registration-orange indicators. It makes cross placement and print bounds feel like precise working instruments. Keep this visual detail on the artboard and its immediate controls only; do not decorate unrelated cards with ticks or crosshairs.

## Color (locked)

Use the 60-30-10 balance: cool mineral mist for the app background, white for work surfaces, and registration orange for active actions and selected state. Artwork and detected ink colors are data and must retain their source colors; they are not brand accents.

| role | OKLCH | hex | use |
|------|-------|-----|-----|
| background | `oklch(0.965 0.008 164)` | `#EFF4F2` | App shell and page background |
| surface | `oklch(1.000 0.000 90)` | `#FFFFFF` | Panels, cards, and controls |
| subtle | `oklch(0.930 0.015 164)` | `#E2EBE7` | Quiet fills and inactive wells |
| canvas surround | `oklch(0.900 0.018 164)` | `#D5E0DB` | Preview viewport behind the white artboard |
| text | `oklch(0.245 0.022 174)` | `#172522` | Primary text |
| secondary text | `oklch(0.430 0.025 174)` | `#52615D` | Body copy and labels |
| muted text | `oklch(0.505 0.023 174)` | `#65716C` | Metadata and helper text on white |
| border | `oklch(0.875 0.016 164)` | `#D0DBD6` | Dividers and control outlines |
| border strong | `oklch(0.790 0.018 164)` | `#B7C5BF` | Emphasized outlines |
| accent | `oklch(0.532 0.164 31.445)` | `#B83B28` | Primary action, selected state, active registration indicator |
| accent hover | `oklch(0.460 0.142 31.134)` | `#972F20` | Hover and pressed action |
| accent soft | `oklch(0.949 0.019 33.365)` | `#FBEAE6` | Subtle selected backgrounds |
| success | `oklch(0.472 0.090 166.431)` | `#166B50` | Completed and successful states |
| warning | `oklch(0.503 0.100 73.459)` | `#865A12` | Caution and unsaved validation |
| danger | `oklch(0.500 0.182 29.513)` | `#B42318` | Destructive actions and errors |
| info | `oklch(0.439 0.076 227.908)` | `#175A73` | Informational states |

Contrast pairs measured using WCAG relative luminance:

| foreground | background | ratio | requirement |
|------------|------------|-------|-------------|
| `#172522` | `#EFF4F2` | 14.42:1 | AA |
| `#52615D` | `#FFFFFF` | 6.51:1 | AA |
| `#65716C` | `#FFFFFF` | 5.08:1 | AA |
| `#FFFFFF` | `#B83B28` | 5.68:1 | AA |
| `#FFFFFF` | `#972F20` | 7.65:1 | AA |
| `#FFFFFF` | `#865A12` | 6.03:1 | AA |
| `#FFFFFF` | `#166B50` | 6.46:1 | AA |
| `#FFFFFF` | `#B42318` | 6.57:1 | AA |
| `#FFFFFF` | `#175A73` | 7.65:1 | AA |

Do not use muted text below 4.5:1 on its actual surface. Non-text controls and focus boundaries must reach 3:1. Keep the contrast test for any component-specific surface pairing.

## Type (locked)

| role | family | use | notes |
|------|--------|-----|-------|
| display | IBM Plex Sans | Screen titles and important section headings | Semibold/bold; no oversized marketing typography |
| body | IBM Plex Sans | Forms, labels, instructions, and dialogs | Regular/medium; readable at 14px or larger |
| utility | IBM Plex Mono | Dimensions, coordinates, zoom, counts, and filenames | Tabular numbers; preserve units beside values |

Load IBM Plex Sans and IBM Plex Mono through the project font pipeline. Provide metric-compatible sans and monospace fallbacks to avoid layout shift. Do not use the current Plus Jakarta Sans after migration.

## Scales (locked)

- Spacing: one 4px rhythm: `0, 4, 8, 12, 16, 20, 24, 32, 40, 48, 64, 80`.
- Radius: one scale only: `4, 8, 12, 16, 999px`. Use 4px for inputs and compact controls, 8px for grouped surfaces, 12px for major panels, and 999px only for circular ink swatches.
- Elevation: `0 1px 2px rgb(23 37 34 / 5%)` for controls; `0 8px 24px rgb(23 37 34 / 8%)` for floating panels. Prefer borders over nested shadows.
- Motion: `120ms / 240ms / 400ms`, `cubic-bezier(0.2, 0.8, 0.2, 1)`. Use motion for state feedback, preview fitting, and modal transitions only. No bounce. Honor `prefers-reduced-motion`.
- Breakpoints: `sm 640px`, `md 768px`, `lg 1024px`, `xl 1280px`, `2xl 1536px`.
- Icons: Lucide React, consistent 16px controls and 20px major navigation.
- Layering: base 0, dropdown 20, sticky 30, fixed 40, modal backdrop 45, modal 50, tooltip 60, toast 70, skip link 80.

## Components and System

Use Radix UI primitives for dialogs, popovers, menus, and other interaction primitives where those patterns are already needed. Keep the existing React/Vite architecture and CSS component layer; do not introduce Tailwind or replace working application components solely to adopt a library. Theme primitives with these locked tokens. Do not build fake controls that look interactive but lack behavior.

## Voice

Register: concise, calm, production-oriented Indonesian. Prefer exact action labels: “Pilih”, “Cermin”, “Reset”, “Proses Pecah Warna”, “Kembali”, and “Ekspor PDF”. Keep units visible and explain validation in place. Avoid marketing claims and redundant helper paragraphs.

## Consistency Lock

Every screen must read as the same product if placed side by side.
