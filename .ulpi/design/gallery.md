# Gallery Redesign

## Build target
React + Vite SPA. Implement on the existing `GalleryView`, `Header`, and `index.css`; do not replace the color-processing or PDF flow.

## Desktop Structure
- Gallery (`step === 'gallery'`): show the 168px left workbench rail with brand, vertical navigation, and supporting note; match its outer height to the rendered hero card and allow internal scrolling when its contents need more room; hide the desktop bottom dock.
- Branding: show the supplied complete PecahWarna logo (g1) at the upper-left of the desktop header in place of its current icon and text. At the top of the Gallery sidebar, show the supplied standalone G2 mark in place of the blue icon and wordmark. Keep both image assets crisp, correctly proportioned, and contained within their available space.
- Configure and review: hide the left rail and show a compact floating dock centered at the bottom, with 5 actions: Galeri, Atur ukuran, Review, Ekspor PDF, Akun admin.
- Dock uses the existing Lucide icons, translucent white surface, subtle border/shadow, cobalt active state, and restrained icon magnification on hover/focus. Text labels appear as small tooltips on hover/focus; keep accessible names available at all times.
- Dock does not cover content: reserve safe-area-aware bottom space in the main canvas. On short viewports, allow the dock to stay in the bottom safe area without obscuring controls.
- Header: 72px, centered 3-step workflow, brand area, home, credits/status, admin menu.
- Main: fluid canvas with 24px outer gutter and a 5-column design grid where available.
- Gallery hero: content-driven with a 220px minimum on wide desktop, rounded 20px, pale cobalt field, headline on left, compact search control, and an animated print-workshop illustration on the right. The screen floats gently, the cobalt blob breathes slowly, and decorative sparks pulse at staggered intervals.
- Filter strip: All, Favorite, Terbaru, Populer, Kategori, grid/list view.
- Cards: image area checkerboard 4:3, title, filename, palette dots, Preview and Pilih actions.

## Mobile
- Keep the compact four-action mobile bottom navigation, restyled as a floating dock centered above the safe area to match the desktop dock.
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
- Logo images have meaningful alt text when their parent is not already named; if wrapped by the existing home button, avoid duplicate screen-reader announcements and preserve its accessible name.
- Card actions remain real buttons, and preview thumb is not the sole action target.
- Sidebar, dock, and filters use semantic nav/buttons with aria-current or aria-pressed.
- Dock tooltips appear on hover and keyboard focus; disabled actions remain visibly disabled and cannot activate.
- Touch targets are at least 44px; contrast uses locked tokens.
- `prefers-reduced-motion` disables card translation and smooth scrolling.

## Acceptance criteria
- Gallery matches the supplied reference's overall composition without cloning artwork or copy.
- Existing SVG selection and processing behavior remains unchanged.
- Search and upload/delete flows remain functional.
- No horizontal overflow at 375px, 768px, and 1280px.
- Gallery has a left navigation rail and no desktop dock; configure/review have the bottom dock and no left rail.
- Both supplied logo variants appear at their specified header/sidebar positions at desktop widths.
- The dock is fixed, centered, and does not obscure the last content row.
- Build and lint pass.

## Handoff
Target agent: general-purpose React/Vite implementation.
Implement exactly this spec. Theme the existing UI with the locked tokens and do not redesign the configure or PDF flows beyond shell/navigation consistency.
