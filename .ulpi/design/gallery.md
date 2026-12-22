# Gallery Redesign

## Build target
React + Vite SPA. Implement on the existing `GalleryView`, `Header`, and `index.css`; do not replace the color-processing or PDF flow.

## Desktop Structure
- Left sidebar: 168px, fixed under header, brand at top, 5-item navigation, demo message at bottom.
- Header: 72px, centered 3-step workflow, brand area, home, credits/status, admin menu.
- Main: fluid canvas with 24px outer gutter and a 5-column design grid where available.
- Gallery hero: 220px, rounded 20px, pale cobalt field, headline on left, compact search control, and an animated print-workshop illustration on the right. The screen floats gently, the cobalt blob breathes slowly, and decorative sparks pulse at staggered intervals.
- Filter strip: All, Favorite, Terbaru, Populer, Kategori, grid/list view.
- Cards: image area checkerboard 4:3, title, filename, palette dots, Preview and Pilih actions.

## Mobile
- Sidebar becomes a fixed bottom navigation of 4 items.
- Header hides the brand copy and step labels below 640px; step numbers remain.
- Hero collapses to copy and search, decorative art hidden below 768px.
- Filters horizontally scroll; card grid is 2 columns at 520-767px and 1 column below 520px.

## Component states
- Search: live filtering, clear state, no-result card with retry upload action for admins.
- Loading: 5 skeleton cards and a skeleton hero.
- Card: default, hover, selected, deleting, favorite toggled.
- Favorite/filters: categories remain within existing design data; show empty state if no data matches.
- Upload: only admin can see upload action and delete controls.

## Accessibility
- Search has label and visible 3px focus ring.
- Card actions remain real buttons, and preview thumb is not the sole action target.
- Sidebar and filters use semantic nav/buttons with aria-current or aria-pressed.
- Touch targets are at least 44px; contrast uses locked tokens.
- `prefers-reduced-motion` disables card translation and smooth scrolling.

## Acceptance criteria
- Gallery matches the supplied reference's overall composition without cloning artwork or copy.
- Existing SVG selection and processing behavior remains unchanged.
- Search and upload/delete flows remain functional.
- No horizontal overflow at 375px, 768px, and 1280px.
- Build and lint pass.

## Handoff
Target agent: general-purpose React/Vite implementation.
Implement exactly this spec. Theme the existing UI with the locked tokens and do not redesign the configure or PDF flows beyond shell/navigation consistency.
