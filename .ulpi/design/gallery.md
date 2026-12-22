# Gallery Redesign

## Build target
React + Vite SPA. Implement on the existing `GalleryView`, `Header`, and `index.css`; do not replace the color-processing or PDF flow.

## Desktop Structure
- Gallery (`step === 'gallery'`): show the 168px left workbench rail with brand, vertical navigation, and a decorative full-wordmark watermark at its base; align its top edge with the hero card and extend it down to the viewport's bottom gutter, allowing internal scrolling when its contents need more room; hide the desktop bottom dock.
- Branding: show the supplied complete PecahWarna logo (g1) in the desktop header, horizontally centered over the standalone G2 mark at the top of the Gallery sidebar. Replace the sidebar's supporting note with a grayscale, very low-opacity version of the full wordmark, slightly rotated and oversized so it is clipped within its own footer area. Keep the header and sidebar brand marks unchanged.
- Browser tab favicon: use the supplied G2 sidebar logo PNG (`assets/pecahwarna-sidebar-logo.png`) via the Vite base URL; keep the in-app header/sidebar placements unchanged.
- Configure and review: hide the left rail and show a compact floating dock centered at the bottom, with 5 actions: Galeri, Atur ukuran, Review, Ekspor PDF, Akun admin.
- Dock uses the existing Lucide icons, translucent white surface, subtle border/shadow, cobalt active state, and restrained icon magnification on hover/focus. Text labels appear as small tooltips on hover/focus; keep accessible names available at all times.
- Dock does not cover content: reserve safe-area-aware bottom space in the main canvas. On short viewports, allow the dock to stay in the bottom safe area without obscuring controls.
- Header: 72px, centered 3-step workflow, brand area, home, credits/status, admin menu.
- Browser scrollbar: use a slim rounded thumb in a muted blue-gray that blends into the pale studio canvas; keep it visible enough to find, with a slightly stronger cobalt-tinted hover state.
- Main: fluid canvas with 24px outer gutter and a 5-column design grid where available.
- Gallery hero: compact, approximately 180px tall on wide desktop and 170px at tablet widths, rounded 20px, pale cobalt field, headline on left, compact search control separated from the headline by a clear 12–16px gap, and a proportionally reduced animated print-workshop illustration on the right. Remove the supporting sentence “Temukan karya untuk proyek sablon berikutnya, lalu siapkan warna dan ukurannya.” The screen floats gently, the cobalt blob breathes slowly, and decorative sparks pulse at staggered intervals.
- Filter strip is one mutually exclusive group with four equal-width pills and consistent Lucide icons: Gambar Semua shows every design alphabetically by title; Gambar Terbaru shows every design newest-first by `createdAt`; Gambar Hitam Putih shows designs with exactly one color; Gambar Berwarna shows designs with more than one color. Search composes with the selected filter. Grid/list is a separate display control.
- Cards: grid mode retains the checkerboard 4:3 image area, title, color count, palette dots, and Pilih action. In list mode use a compact proof-row: fixed 160px-wide thumbnail, a grouped title/color-count block, palette preview, and a right-sized Pilih action; center contents vertically and avoid large empty horizontal zones. Hide filename subtext.

## Mobile
- Keep the compact four-action mobile bottom navigation, restyled as a floating dock centered above the safe area to match the desktop dock.
- Header hides the brand copy and step labels below 640px; step numbers remain.
- Hero collapses to copy and search, decorative art hidden below 768px.
- Filters horizontally scroll; card grid is 2 columns at 520-767px and 1 column below 520px.

## Component states
- Search: live filtering, clear state, no-result card with retry upload action for admins.
- Hero stays compact after the supporting sentence is removed; the heading, search control, and illustration remain vertically centered without clipping.
- Hero heading and search control retain a visible 12–16px vertical gap on desktop and mobile, avoiding a cramped stack.
- Loading: 5 skeleton cards and a skeleton hero.
- Card: default, hover (border/shadow feedback without translating the card), selected, deleting. No favorite controls or favorite filter.
- List card: compact horizontal row on desktop/tablet with a 160px thumbnail, grouped metadata and palette, and a button no wider than needed; stack cleanly on narrow mobile screens.
- Gallery filter states: exactly one of Semua, Terbaru, Gambar Hitam Putih, and Gambar Berwarna is active. The color-count filters use design metadata and do not alter artwork. Empty states explain when a color-count filter has no matches.
- Upload: only admin can see upload action and delete controls.

## Accessibility
- Search has label and visible 3px focus ring.
- Logo images have meaningful alt text when their parent is not already named; if wrapped by the existing home button, avoid duplicate screen-reader announcements and preserve its accessible name.
- Card actions remain real buttons, and preview thumb is not the sole action target.
- Gallery filter controls are keyboard-operable toggle buttons with `aria-pressed`; exactly one of the four gallery filters is active at a time.
- All four filter pills have equal widths, consistent icon treatment, and horizontally scroll as a group when the viewport is too narrow to show them all.
- List view aligns each thumbnail, metadata, palette, and action consistently; its button does not stretch across the row and its thumbnail does not dominate the available width.
- Switching filters must not shift the page horizontally when the result count changes; reserve stable scrollbar space and avoid card translation on hover during content replacement.
- Sidebar, dock, and filters use semantic nav/buttons with aria-current or aria-pressed.
- Dock tooltips appear on hover and keyboard focus; disabled actions remain visibly disabled and cannot activate.
- Desktop gallery sidebar labels remain inline with their icons on hover and keyboard focus; dock tooltip positioning applies only when navigation is in dock mode.
- Touch targets are at least 44px; contrast uses locked tokens.
- `prefers-reduced-motion` disables card translation and smooth scrolling.

## Acceptance criteria
- Gallery matches the supplied reference's overall composition without cloning artwork or copy.
- Existing SVG selection and processing behavior remains unchanged.
- The hearts and Favorit/Populer/Kategori controls are absent; all/newest sorting and grid/list controls remain.
- Semua displays all designs alphabetically by title; Terbaru sorts by `createdAt` descending; Gambar Hitam Putih displays only one-color designs; Gambar Berwarna displays only designs with more than one color.
- Filter labels are Gambar Semua, Gambar Terbaru, Gambar Hitam Putih, and Gambar Berwarna; all pills have equal widths and an icon.
- List view uses compact aligned rows, readable metadata, and a content-sized selection action on desktop; on mobile it stacks without clipping or horizontal overflow.
- Search and upload/delete flows remain functional.
- The specified supporting sentence is absent and the desktop hero is reduced from its previous 220px minimum to approximately 180px; tablet hero is approximately 170px, while mobile remains content-driven.
- No horizontal overflow at 375px, 768px, and 1280px.
- Gallery has a left navigation rail and no desktop dock; configure/review have the bottom dock and no left rail.
- Both supplied logo variants appear at their specified header/sidebar positions at desktop widths.
- The dock is fixed, centered, and does not obscure the last content row.
- Build and lint pass.

## Handoff
Target agent: general-purpose React/Vite implementation.
Implement exactly this spec. Theme the existing UI with the locked tokens and do not redesign the configure or PDF flows beyond shell/navigation consistency.
