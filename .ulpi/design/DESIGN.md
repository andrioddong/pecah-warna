---
project: PecahWarna Sablon
register: product
aesthetic_direction: playful workshop / cobalt workflow
color_strategy: cobalt with warm print-shop accents
design_system: Existing PecahWarna CSS component system
design_variance: 5
motion_intensity: 2
visual_density: 4
---

## Design Read

A cheerful screen-printing workshop: cobalt guides the three-step path from artwork to print-ready sheets, while open, pale-blue surfaces keep the artwork easy to scan. Controls feel sturdy and direct, with small warm accents that suggest ink, paper, and the hands-on process.

## Signature

The navigation changes with the user's task: the gallery has a persistent left workbench rail for browsing, while sizing and review use a compact floating bottom dock that leaves the print workbench wide. The dock uses cobalt selection and restrained icon motion; the wide pale-cobalt hero and field of SVG proofs remain the gallery's visual anchor.

## Color (locked)

Use the existing application tokens in `src/index.css`.

| role | hex | use |
|------|-----|-----|
| background | `#f4f7ff` | Cool, open studio canvas |
| surface | `#ffffff` | Cards, header, and controls |
| subtle | `#edf2fb` | Quiet fills and inactive workflow steps |
| artwork canvas | `#f9fbff` | SVG preview and print work area |
| text | `#17233b` | Primary text |
| secondary text | `#45536b` | Supporting copy |
| muted text | `#64728a` | Metadata and labels |
| border | `#dce5f3` | Dividers and outlines |
| accent | `#155eef` | Primary action, current step, and focus ring |
| accent hover | `#0d4bc3` | Hovered primary action |
| accent soft | `#e9f1ff` | Selected navigation and filter states |
| warm highlight | `#ffbd4a` | Small, decorative workshop detail only |
| success | `#166534` | Completed processing and success feedback |
| warning | `#92400e` | Warnings |
| danger | `#b91c1c` | Destructive actions |

Keep text contrast strong and never use color alone to identify selection or state. Favor the cobalt accent; warm highlights belong only in small decorative details, not as a second action color.

## Type (locked)

| role | family | use | notes |
|------|--------|-----|-------|
| display and body | Plus Jakarta Sans | Headings, labels, instructions | Existing application family; use expressive display sizing and clear body rhythm |
| utility | JetBrains Mono | Coordinates and dimensions | Existing application mono token |

## Scales (locked)

- Header: sticky, 72px tall, with the three-step workflow centered.
- Desktop shell: gallery uses a 168px full-height left workbench rail aligned with the hero's top edge and extending to the viewport's bottom gutter, with a decorative, clipped full-wordmark watermark at its base; configure and review use a fluid canvas with a compact floating navigation dock centered near the bottom edge.
- Gallery: compact 180px pale-cobalt hero, mutually exclusive horizontal filter strip, and five columns when space permits.
- Mobile: compact step header, two-column gallery at 520–767px, one column below 520px, and a four-item bottom navigation dock on every step.
- Spacing: existing 4px rhythm (`0, 4, 8, 12, 16, 20, 24, 32, 40, 48, 64`).
- Radius: existing tokens `6, 9, 12, 16, 999px`; use softer radii for the hero and card surfaces.
- Motion: existing `--ease: cubic-bezier(0.22, 1, 0.36, 1)`; transitions are brief and functional. Respect `prefers-reduced-motion`.
- Icons: Lucide React, one consistent stroke weight.

## Voice

Register: plain, practical Indonesian, with the light confidence of a working studio. Use direct verbs such as “Pilih”, “Atur”, “Cermin”, and “Reset”. Avoid unexplained jargon and inflated promises.

The gallery can feel playful; configure and review should remain clear, steady tools for the same printmaking workflow.
