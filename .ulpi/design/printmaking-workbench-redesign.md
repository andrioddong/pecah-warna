# PecahWarna Sablon: Printmaking Workbench Redesign

This specification is bound to [`DESIGN.md`](./DESIGN.md). Values, type, color, spacing, radius, iconography, and motion come only from that lock.

## Design Read

A print-production control desk: make alignment, ink count, and output readiness legible at a glance, with the live artboard as the working instrument rather than decoration.

## Aesthetic Direction

**Industrial / signage.** The redesign uses the visual grammar of screen-print registration and production equipment: calibrated rails, trim boundaries, ink labels, and strong typographic hierarchy. It stays light and precise, not dark or gritty. The visual system is specific to setting up and checking print plates, not a generic dashboard.

No inspiration sites were supplied. The direction is derived from the app's actual print workflow.

## Product Goals

- Make the current workflow stage and next action immediately clear.
- Give the SVG preview the strongest visual priority while leaving controls discoverable.
- Make dimensions, cross position, ink layers, and export setup easy to inspect.
- Improve information density and responsiveness without changing the existing behavior or data model.

## Non-Goals

- Do not replace the SVG processing pipeline, Supabase/local storage behavior, PDF exporter, or application state model.
- Do not add a new workflow stage or hide currently available capabilities.
- Do not remove supported keyboard, touch, pointer, crosshair, pan, mirror, undo, right-click deletion, zoom, layer, underbase, or PDF interactions.
- Do not make decorative interactions that imply a feature the app does not support.

## Screen Map and Layout

### Shared application shell

- Keep the existing three-step progress navigation: Gallery, Size & Cross, Review & PDF. Show completed, current, and unavailable states distinctly. Keep Home and Admin available in the header.
- Header remains compact and sticky on desktop. On mobile, use a compact brand mark and ensure progress, Home, design count, and Admin remain visible and keyboard reachable without horizontal overflow.
- Place the design count in the Home-adjacent header slot as a number only, with an accessible label announcing “N desain tersedia”.
- Use one 4px spacing rhythm, locked radii, and the same button, field, focus, and status language in all screens.

### Gallery

- Desktop: heading and search/upload actions share one baseline. Search aligns to the right of “Galeri Desain SVG”. Count remains in the header.
- Gallery uses five columns at wide desktop, four at medium desktop, three at tablet, and two on narrow mobile. Preserve the existing responsive breakpoints where possible; card content may wrap but the grid must not overflow.
- Cards prioritize the artwork thumbnail. Keep title, filename, detected color count/palette, selection action, and admin-only delete action. Use consistent thumbnail aspect behavior and avoid cropping actual artwork.
- Use a restrained border and hover/focus response instead of a large floating-card shadow. Hover reveals a subtle edge/raise; keyboard focus is always visible.
- Loading: a small set of skeleton cards with reserved thumbnail geometry; keep the header count stable and do not show zero as a misleading loaded count.
- Empty gallery: explain that there are no designs; admin gets Upload SVG action.
- Empty search: show the query and a clear action to clear search. No dead-end blank area.
- Upload and restore sample controls remain admin-only.

### Size & Cross configuration

- Desktop: two-column workbench. Left rail is a compact, stable control column; right side is the large live artboard. The artboard and its zoom bar own the main visual weight.
- Tablet/mobile: controls precede the artboard in a single column. Keep the viewport tall enough to work but constrain it to the available viewport; any scroll should be deliberate and avoid trapping the page.
- Selected design strip includes thumbnail, name, detected ink count, aspect ratio, and a clear “Ganti” action.
- Size inputs remain numeric, labeled Lebar/Tinggi in cm, with ratio lock state and direct keyboard entry.
- Cross controls remain: Crosshair toggle (label remains Crosshair while color/pressed state changes to communicate hand mode), Cermin mode, Reset, size in cm, and stroke thickness in pt. Keep size and thickness inputs side by side where each remains legible; stack only below a narrow width where fields would become cramped.
- Preserve recent changes: do not reintroduce Manual mode, the instructional paragraph removed from the cross controls, or header “Hapus Cross”. Undo stays in the zoom bar, immediately before zoom controls. Delete remains available by right-click/context menu on an individual cross.
- Preview toolbar: show undo, zoom percentage, zoom out/in, and fit in a single aligned bar. Disable controls at bounds and explain disabled state through native title/accessible names.
- Registration rail is the signature: fine ticks and a clear dashed trim boundary belong around the design. Keep the artboard white, the surrounding canvas in locked cool mineral tone, and registration orange reserved for active/selected cross state. Do not remove alignment guides or magnetic snapping.
- Cross mirror rule: a point outside the central horizontal band mirrors to the opposite left/right side at the same Y; a point in the central band mirrors top/bottom at the same X. Existing behavior and saved pair anchors remain authoritative.
- Pan tool mode only pans; Crosshair mode places, selects, and drags cross marks. Zoom does not alter physical print coordinates or PDF output.
- Validation errors for dimensions, size, thickness, or invalid draft values appear inline and must never silently coerce to a different valid value.
- Empty cross state has no ghost cross in the center. Keyboard placement preview appears only while keyboard placement is actively focused; deleting the final cross clears temporary guides and ghost state.
- Processing action stays the single primary action for this step. Disable it only for existing validation constraints and explain why.

### Review & PDF preparation

- Give the print result and plate previews a dominant area. Use a split workspace: one side for the print sheet preview and one side for controls/layers, with a mobile stacked variant.
- Layer list is a structured list/table, not nested cards. Each row exposes visibility, name/color, underbase participation where applicable, and selection state. Preserve selected layer merging and original-layer reset.
- Color/BW/both review modes are clear segmented options. Preview background is for inspection only; it must not recolor output layers.
- Underbase controls are grouped into a compact fieldset. Preserve enabled, name, color, placement, and choke input in mm; zero remains valid and has a plain-language explanation.
- Preserve artwork colors, cross marks, print size, and per-layer registration. Use a stable preview layout; do not make a decorative preview that differs from PDF geometry.
- One primary action opens PDF export. Back to configuration remains secondary and preserves current in-memory edits.
- Loading/processing: communicate work in progress and prevent duplicate processing. Error: keep layer edits and expose a retry. Success: show the generated plate count and provide the PDF action.

### Admin, upload, and export dialogs

- Use the same dialog frame, heading, spacing, focus treatment, and button hierarchy as the app shell.
- Modal title identifies the task; destructive confirmations identify the design being deleted.
- Admin dialog preserves local/demo notices, sign-in, sign-out, and password-update flows.
- Upload dialog preserves validation, drag/drop/file selection, SVG parsing errors, and success feedback.
- PDF dialog preserves color, black-and-white, both, margin, gap, labels, background, filename, and download behavior.
- Dialog states: idle, validating, submitting, success, and actionable error. Do not close on failed submission. On close, restore focus to the opening control.

## Primary User Flows

### Flow: Select artwork and configure print

**Goal:** Choose an SVG, define physical print size, place registration crosses, and inspect bounds before separation.

```text
Gallery loading → Gallery ready → Search/filter → Select design
     ↓ empty/error                         ↓
  Retry/Upload                       Configure size
                                          ↓
                                   Place cross / mirror
                                          ↓
                                   Review bounds → Process
```

1. Load gallery. If loading fails, keep the shell visible, show a useful error, and provide retry.
2. Search by title or filename. Clearing query restores all designs. Search with zero results shows a recoverable empty state.
3. Select a design. Preserve existing SVG validation/error feedback; on success enter configuration with current app defaults.
4. Set width/height and ratio lock. Validate numeric range and preserve current size semantics.
5. Toggle Crosshair/hand mode. In Crosshair mode click to place; Cermin auto-pairs to the intended opposite axis. Cross can be dragged as a pair, undone, or removed with context menu. In hand mode drag pans and never edits marks.
6. Zoom, fit, resize window, or change device orientation. Keep cross coordinates in centimeters and keep artwork stationary relative to marks.
7. Process colors. If no solid layers exist or another existing validation prevents processing, remain in configuration and explain how to recover.

### Flow: Review, adjust layers, export

**Goal:** Inspect registration and plates, adjust color layers/underbase, and download a valid PDF.

1. Enter review after processing. Preserve layer and print settings in memory.
2. Switch color/BW/both preview. Toggle layer visibility and select layers for merging. Auto-merge and reset-to-original remain available.
3. Configure underbase, placement, and choke. Zero choke is valid.
4. Open PDF dialog, choose supported output options, validate filename/layout values, and export.
5. On export failure, keep settings, show the error, and allow retry. On success, confirm download initiation.
6. Back returns to configuration without discarding in-memory choices. Home/Gallery navigation follows existing app behavior; do not invent persistent draft storage.

### Flow: Admin manages gallery

1. Open Admin from header. Show local/demo mode warning where applicable.
2. Authenticate or sign out; update password through existing flow.
3. Upload SVG or restore samples. Show validation, progress, success, and errors.
4. Delete a design only after a confirmation that names it. On failure, leave it in the gallery and show the error.

## State and Edge Coverage

| Surface | Loading | Empty | Success | Error/recovery |
|---------|---------|-------|---------|----------------|
| Gallery | Skeleton cards, shell and header stable | No designs or no matching search, with next action | Grid, live count, title/metadata | Fetch/upload/delete failure with retry or preserved data |
| Configure | SVG parsing/initial measurement feedback if async | No cross marks, no ghost cross | Size, artboard, marks, bounds, guides, snap | Invalid numeric draft inline; processing error stays in place |
| Cross interaction | No implicit loading | Clear visual canvas aside from artwork/bounds | Selected/paired marks and undo state | Cancelled pointer/touch gesture restores prior state |
| Review | Processing progress | No visible layers gives actionable recovery | Plate preview and layer controls | Processing/merge/export error preserves state and provides retry |
| Dialogs | Busy/disabled submit state | Required fields explained | Success feedback and focus restoration | Inline/API error, no success-shaped fallback |
| Auth/admin | Session initialization | Signed-out/demo state | Authenticated admin controls | Auth/storage errors visible without losing unrelated work |

Edge rules:

- Refresh mid-flow restarts according to current app behavior; do not claim draft persistence that does not exist.
- Browser back and in-app navigation must not cause a stale step or inaccessible modal. Preserve current state when moving between review and configure.
- Offline or Supabase failures show explicit status; local/demo mode continues using the existing local store.
- A design deleted while selected returns the user to the gallery as it does today.
- A zero-result filter is not the same state as an empty source gallery.
- Zoom, cross placement, mirror resize, undo, context-menu delete, keyboard placement, and PDF output remain independent of UI layout.
- Narrow viewport and mobile screen readers must not require horizontal scrolling to reach controls.

## Component Specifications

### App Header and Step Navigation

- **Purpose:** Persistent home, current progress, design count, and admin entry points.
- **States:** gallery/configure/review current; completed; unavailable; loading count; admin signed out/in.
- **Interaction:** Home goes to gallery; step buttons retain their current enablement rules. Count displays number only, with accessible label “N desain tersedia”.
- **Responsive:** Brand copy may compact before navigation; keep all actions visible at 320px width and preserve 8px minimum inter-control gap.
- **Accessibility:** Semantic header/nav; descriptive labels; active step uses `aria-current="step"`; disabled steps are truly disabled; visible focus.

### Gallery Search and Design Grid

- **Purpose:** Find and select an SVG.
- **States:** loading, loaded, search query, zero results, source empty, admin, non-admin.
- **Interaction:** Search updates results immediately; selecting card or action opens same design. Delete is admin-only and confirmed.
- **Responsive:** Five/four/three/two columns by available width; use minmax sizing, avoid clipped titles/buttons. Thumbnail maintains full SVG aspect without destructive crop.
- **Accessibility:** Search has an explicit label; cards have one unambiguous selection action; delete button is independently named; no nested interactive controls.

### Configuration Workbench

- **Purpose:** Set print dimensions and registration marks with the live design visible.
- **States:** no selection is not reachable; initial dimensions; invalid draft; Crosshair/hand; Cermin; no marks; paired marks; selected/dragging; zoom bounds; processing.
- **Interaction:** Exact current handlers, constraints, mirror-pair metadata, undo history, keyboard, touch, and context-menu behavior remain unchanged.
- **Responsive:** Two-column desktop; stacked tablet/mobile; artboard toolbar remains reachable and has no page-level horizontal overflow.
- **Accessibility:** Field labels and units programmatically associated; error messages described by inputs; cross marks keyboard-operable; announce placement, paired placement, movement, undo, and deletion without noisy pointer announcements.

### Review Plates and Layer Controls

- **Purpose:** Inspect and adjust separated inks and underbase.
- **States:** both/color/BW filter; visible/hidden layer; selected/unselected; merged; reset; underbase on/off; zero/nonzero choke.
- **Interaction:** Preserve exact layer order and export mapping. Preview actions cannot mutate export settings unless already intended.
- **Responsive:** Plate preview stacks above layer list on mobile; use horizontal scrolling only inside the plate preview where needed, never the whole page.
- **Accessibility:** Layer controls expose labels and checked/pressed states; colors also have text names; announce merge/reset results.

### Modal and Toast System

- **Purpose:** Admin, upload, confirmation, and PDF export tasks.
- **States:** idle, submitting, validation error, recoverable operation error, success.
- **Interaction:** Escape closes non-destructive dialogs; destructive confirmation requires explicit choice. Restore focus. Toasts do not steal focus.
- **Accessibility:** Dialog title/description, focus trap, Escape behavior, visible focus, `aria-live="polite"` for status and assertive only for urgent errors.

## Accessibility and Interaction Contract

- Minimum target size 44×44 CSS px for touch controls, with compact visual icon affordances allowed only when the hit target meets minimum.
- Text contrast at least 4.5:1; large text and non-text UI boundaries at least 3:1. Use locked colors only.
- Do not encode layer state, selected mode, or cross selection by color alone. Include labels, shape, border, or ARIA state.
- Full keyboard path through header, gallery, configuration, artboard marks, review layers, and dialogs. `Tab`, `Enter`, `Space`, arrow keys, and `Escape` retain their existing meanings.
- Focus must remain visible against the light canvas and white panels. Focus is not removed after actions.
- Respect `prefers-reduced-motion`; turn transitions into immediate state changes.
- Add no autoplay, looping motion, or pointer-only affordance.

## Motion

- Hover/focus: 120ms border/fill change.
- Modal enter: 240ms opacity/short translate; exit 120ms.
- Fit/zoom feedback: 240ms scale/pan only when it preserves pointer anchoring and does not interfere with drawing.
- Avoid page-load reveal animations. Reduce to none for `prefers-reduced-motion: reduce`.

## Design Pre-Flight

### Identity lock

- [x] Screens bind to locked `DESIGN.md`; implementation must use its palette, typography, scales, icons, and motion.
- [x] One accent, one radius scale, one icon family, one type pairing.
- [x] Identity remains the same across gallery, configure, review, and dialogs.
- [x] Existing `DESIGN.md` was re-read before updating the project-wide lock.

### Anti-slop

- [x] No purple/blue glow, cream background, gradient text, reflex default font, fake metrics, or decorative status dots.
- [x] No repeated row of three equal cards, nested cards, or generic glass panels.
- [x] Visible copy is functional Indonesian, with no buzzwords or unsupported claims.
- [x] Slop test passes: the registration rail, artboard hierarchy, and ink-oriented review are specific to print production.
- [x] Counterfactual test passes: this would not be the same visual answer for a generic dashboard.
- [x] Signature is present and constrained to the live artboard.
- [x] No external inspiration was supplied or copied.

### State, accessibility, and layout

- [x] Loading, empty, success, validation, and error/recovery states are specified for each interactive surface.
- [x] Refresh, back, session/auth failure, offline/local mode, deletion, touch, and narrow-screen cases are specified.
- [x] Contrast ratios are recorded in `DESIGN.md`; all listed pairs pass WCAG AA.
- [x] Keyboard paths, live announcements, labels, focus, target sizes, and reduced motion are specified.
- [x] Three distinct layout families exist: artwork-first grid, split control workbench, and plate/list review.
- [x] Primary action is unique per workflow step; form groups remain at or below four controls.

### Scored self-critique (0–4)

| Axis | Score | Rationale |
|------|-------|-----------|
| Distinctiveness | 3 | Specific printmaking instrument language, restrained to one signature |
| Hierarchy and focus | 4 | Artboard dominates configuration; gallery and review have separate priorities |
| Consistency with `DESIGN.md` | 4 | All screen roles, tokens, and interaction language are locked |
| Accessibility | 3 | Thorough interaction contract; implementation must verify target and focus behavior |
| State and edge coverage | 4 | Existing flows, recoverable states, and cross interactions are covered |
| Copy quality | 3 | Concise functional Indonesian; existing product naming is preserved |
| Restraint | 4 | One visual signature and no decorative motion |
| Motion motivation | 3 | Only meaningful transitions; implementation should keep reduced motion |
| **Total** | **28 / 32** | No axis is 2 or below |

Revise-and-justify: updated existing warm neutral tokens to cool mineral surfaces and made the registration rail the sole signature so the redesign reads as a production instrument rather than a generic SaaS theme.

## Build Handoff

- **Target agent:** `react-vite-tailwind-engineer` (this project is a client-only React/Vite SPA; preserve the existing CSS architecture).
- **Design system:** Radix UI primitives, selectively used for existing dialog/popover/menu interactions. No Tailwind migration. Keep the project's current component layer and theme it with locked tokens.
- **Instruction:** “Implement exactly this spec. Theme the design system with our locked tokens; do NOT redesign or re-implement its components.”
- **Scope:** Update shared tokens, typography loading, app shell, gallery, configuration workbench, review/plates, and admin/upload/PDF dialogs. Preserve all business logic and user-visible capabilities.
- **Acceptance criteria:**
  - [ ] Every current screen and modal follows `DESIGN.md` and this specification.
  - [ ] Existing selection, search, upload, delete, local/demo and Supabase modes remain functional.
  - [ ] Size fields, ratio lock, crosshair toggle, mirror axis, guides/snap, pan, zoom, fit, keyboard placement, undo, and context-menu delete behave exactly as before.
  - [ ] Processing, color/BW/both preview, layers, merge, reset, underbase/choke, and PDF export preserve output and state.
  - [ ] Five-column wide gallery and responsive column/workbench behavior have no unintended page overflow.
  - [ ] Loading, empty, validation, success, and error states are covered by tests or browser verification.
  - [ ] Keyboard and screen reader behavior, focus return, minimum targets, contrast, and reduced motion pass checks.
  - [ ] Run `npm run lint`, `npm run build`, and `git diff --check`; add focused interaction tests for all retained critical workflows.
