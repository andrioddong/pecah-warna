# Symmetric Cross Placement

Bound to [DESIGN.md](./DESIGN.md). The feature improves registration-mark placement in the existing printmaking workbench without changing the app's visual identity.

## Design Read

Technical / utilitarian: users place one registration mark and let the artboard preserve its opposing alignment.

## User Flow

### Flow: Place a mirrored registration pair

**Goal:** Add and position a pair of opposing registration marks without manually aligning both.

1. Select **Custom**. Existing preset marks clear as before.
2. The default **Cermin** mode is enabled. A short instruction explains that placing or dragging one mark moves its opposite partner.
3. Click the artboard to add one mark. The app creates its reflected partner across the corresponding design centerline:
   - A point on a left or right edge is reflected horizontally; both marks share Y.
   - A point on a top or bottom edge is reflected vertically; both marks share X.
   - If the click is nearer a corner, use the closest edge axis consistently; do not generate duplicate marks at the centerline.
4. Drag either member of a linked pair. The partner follows in real time, maintaining equal spacing from the centerline. Existing snap guides still apply.
5. Toggle **Manual** to unlink marks and edit or delete them independently. Switching back to **Cermin** only links an unpaired mark when a valid reflected location can be determined; it must not silently overwrite an existing unrelated point.
6. Review artboard bounds and export. The paired marks are ordinary cross points for artwork preview and PDF output.

### Branches and recovery

- **Empty Custom canvas:** show a concise prompt to click the canvas; no cross is rendered.
- **Delete linked point in Cermin mode:** delete both members to avoid leaving a misleading incomplete pair.
- **Delete in Manual mode:** delete only the selected point.
- **Resize artwork:** keep manually placed points in their existing absolute cm coordinates; preserve pair reflection about the updated centerline and refresh the paired coordinate.
- **Refresh/back:** current state behavior remains unchanged; do not add persistence.
- **Pointer cancel or lost capture:** stop dragging and clear alignment guides without corrupting either coordinate.
- **Offline/session expiry:** no additional network calls are introduced by this feature.
- **Invalid numeric coordinate:** retain the last valid value; never emit NaN to SVG or PDF.

## Component: Custom cross placement controls and SVG artboard

### Purpose

Let users place cross marks on the live artboard, keeping opposing marks mirrored by default and offering an explicit manual alternative.

### Variants

- `Cermin` (default): each new placement forms a linked opposite pair; dragging either linked mark updates both.
- `Manual`: clicks and drags affect one mark only, preserving existing free-placement behavior.

### States

| State | Visual | Behavior |
|-------|--------|----------|
| Empty | Existing artboard, placement instruction | Click places the first cross or pair |
| Mirrored pair | Both marks visible; active member uses accent | Either member drags the pair with reflection preserved |
| Selected | Accent mark and visible keyboard focus | Coordinate controls and delete target the selected mark/pair |
| Manual | Existing custom cursor and independent points | Add, move, edit, and delete independently |
| Dragging | Pointer cursor; guides shown when snapped | Update coordinates continuously; release commits current position |
| Error | Existing inline error style | Invalid coordinate retains last valid position and announces a concise error |
| Reset | Existing reset action | Restore four-side preset positions and leave custom mode |

### Interaction and responsive behavior

- Keep all current shape, size, stroke, artboard, and export controls.
- Replace separate ad-hoc mirror commands with one clearly labeled mode control, “Cermin” / “Manual”. Preserve a way to create free independent points.
- Keep point coordinate inputs useful in both modes. In Cermin mode, editing a point updates its linked counterpart.
- No extra installation or component library. Use existing button, chip, focus, and artboard styles from `src/index.css`.
- On narrow screens the controls remain stacked as today; keep the artboard interaction usable with touch and do not reduce the existing hit area.
- Use a visible selected state and existing focus ring. Do not rely on color alone.

### Accessibility

- Mode selector is keyboard-operable and exposes its selected state (`aria-pressed` for two buttons or a labeled radio group).
- Each mark is reachable as an accessible control with an accessible label including its index, side, and coordinates.
- Arrow keys move the selected mark by a small, consistent increment; Shift+Arrow uses a larger increment. The linked partner follows in Cermin mode.
- Delete/Backspace deletes the selected mark, with linked-pair deletion in Cermin mode.
- Announce mode changes and pair placement/movement with a polite live region; do not announce every pointer-move coordinate.
- Keep visible keyboard focus and respect `prefers-reduced-motion`.

## Addendum: Undo and delete misplaced crosses

Bound to the product language in [DESIGN.md](./DESIGN.md). Keep these as compact utility actions within the existing Custom controls; do not add a dialog, new panel, or new visual system.

### Flow: Correct a misplaced cross

1. In Custom, click a cross to select it or drag it to a new position.
2. **Undo** reverses the most recent cross placement, move, coordinate edit, mode link/unlink, or deletion. A drag gesture is one undo step regardless of pointer-move event count.
3. **Hapus Cross** deletes the selected mark. In Cermin mode, deleting either member deletes the linked pair together. In Manual mode, delete only that mark.
4. After deletion, clear selection and focus the next sensible remaining cross, or return focus to the placement canvas when none remain.
5. Undoing deletion restores the removed mark(s), their coordinates, and pair relationship, and selects the restored anchor.

### States and edge cases

- No history: Undo is disabled.
- No selected cross: delete is disabled.
- Repeated undo: restore one complete user action per activation until history is empty.
- New edit after undo: discard the redo branch; redo is out of scope.
- Preset change / Reset: clear the custom-cross undo history so stale custom actions cannot reappear in another preset. This does not undo unrelated size, garment color, shape, or artwork changes.
- Pointer cancel/lost capture: cancel the incomplete drag and do not add an undo entry.
- Empty cross list after deletion: retain Custom mode and show the existing empty-canvas placement instruction.
- History is bounded to 30 committed actions to avoid unbounded memory growth.

### Control specification

- **Undo**: secondary compact button using existing Lucide `Undo2` icon and label `Undo`. Disabled when history is empty. `Ctrl+Z` / `Cmd+Z` invokes it while focus is within cross controls/artboard, except when focus is in a text or numeric input being edited.
- **Hapus Cross**: danger-ghost compact button using existing `Trash2` icon and label `Hapus Cross`. Disabled without a selected point. No confirmation for a reversible action.
- Keep buttons in the Custom control cluster beside `Tambah Pasangan` / `Tambah Titik` and `Reset`; on narrow screens allow wrapping without clipping.
- Announce successful undo and deletion briefly with the existing polite live region. Do not announce every pointer movement.
- Buttons use current token colors, radius, typography, and focus styling from `src/index.css`.

### Acceptance criteria

- [ ] Undo restores the previous cross coordinates after a drag, in both Cermin and Manual modes.
- [ ] One whole drag counts as one undo, not one entry per pointer move.
- [ ] Undo restores the correct number and positions of marks after placement and deletion.
- [ ] Delete is disabled until a cross is selected.
- [ ] Deleting either member in Cermin mode removes the whole pair; Undo restores the exact pair.
- [ ] Deleting in Manual mode removes only the selected mark.
- [ ] Right-clicking a cross suppresses the native context menu and deletes that cross (or its linked pair in Cermin mode) as one undoable action; right-clicking empty canvas keeps its existing behavior.
- [ ] Reset/preset change cannot be undone into stale custom state.
- [ ] Ctrl/Cmd+Z works from cross interaction controls and does not intercept editing in numeric inputs.
- [ ] Keyboard and screen-reader users receive button states and concise action announcements.
- [ ] Build and lint pass; verify empty history, undo placement, undo one drag, pair deletion/undo, manual deletion, and history after Reset.

### Pre-Flight addendum

- Identity lock: pass; reuse existing compact and danger-ghost buttons and tokens.
- State coverage: pass; empty history, no selection, pair/manual behavior, reset, repeated undo, redo-branch discard, and pointer cancellation covered.
- Accessibility: pass at handoff level; disabled semantics, keyboard shortcut, focus restoration, and polite announcements specified.
- Cognitive load: pass; two direct, contextual actions, no confirmation or extra dialog.
- Scored critique: hierarchy 3, consistency 4, accessibility 3, state coverage 4, restraint 4. No axis is 2 or below.

## Addendum: Live guides and cross magnet snapping

Bound to [DESIGN.md](./DESIGN.md). Keep the live SVG artboard fixed; use its existing alignment guides and snap behavior without adding panels or changing artwork scale.

### Flow: Align a cross to another installed cross

1. While in Custom, pointer entry into the artboard immediately displays a horizontal and vertical guide intersecting at the pointer's artboard coordinate, even when no cross is near.
2. As the pointer moves, both guides track it continuously.
3. When either guide approaches the center coordinate of an installed cross, that axis snaps to the exact coordinate and the corresponding guide locks visibly to the installed cross. The other axis remains free unless it independently snaps.
4. Search every eligible installed cross regardless of its screen/artboard side. For example, dragging a cross on the left must snap to an existing cross on the right when their guide coordinates align.
5. Use the same live preview and magnetic snap during adding and dragging, in both Cermin and Manual modes. In Cermin mode, keep the linked partner reflected after the anchor snaps.
6. On pointer leave, hide guides; during an active drag, keep guides visible until release/cancel.

### States and edge cases

- **Hover without nearby cross:** show two free guides following pointer; do not alter any point.
- **One-axis magnet:** snap only that axis, even when the cross that provides it is on the opposite side.
- **Both-axis magnet:** snap both coordinates independently, which may use different reference crosses.
- **Dragging a linked pair:** exclude both members of the dragged pair as snap references, preventing self-snapping; all other installed crosses remain eligible.
- **First cross / no eligible references:** guides still follow the pointer and placement stays unsnapped.
- **Pointer leave:** hide guides when idle; never clear them mid-drag.
- **Pointer cancel/lost capture:** finish/cancel interaction cleanly and hide guides.
- **Touch:** preserve pointer-based placement and dragging; guides update on touch movement without hover-only assumptions.

### Interaction and accessibility

- Reuse the existing horizontal and vertical SVG guide lines and their contrast behavior.
- Free guides follow the pointer; snapped guides align exactly with the reference cross coordinate. Preserve existing snap tolerance, unless actual artboard-coordinate conversion shows it is too small for usable magnetic feedback.
- Do not add per-frame screen-reader announcements. Existing placement/move announcements remain action-based.
- Keyboard coordinate editing and Undo are unchanged.

### Acceptance criteria

- [ ] Entering the preview in Custom immediately shows both guide lines at the pointer; moving the pointer moves both.
- [ ] With an installed cross on the right, moving a cross on the left within snap tolerance snaps to the right cross's X or Y coordinate as the corresponding guide crosses it.
- [ ] X and Y snap independently; two different reference crosses may supply each axis.
- [ ] Snapping works when placing and dragging in both Cermin and Manual modes.
- [ ] Dragging a linked pair does not snap to either member of that same pair but can snap to any other cross.
- [ ] Snapped coordinates are exact; visual guides reflect snap state, not only proximity.
- [ ] Leaving the artboard hides idle guides; active drag keeps them visible until completion.
- [ ] Existing artwork position/scale, cross undo, right-click delete, and PDF coordinates remain correct.
- [ ] Build and lint pass; test opposite-side snap on X and Y, one/both-axis snap, and drag/placement.

### Pre-Flight addendum

- Identity lock: pass; existing artboard and guide styling only.
- State coverage: pass; free hover, one/two-axis snap, opposite-side reference, empty reference set, linked-pair exclusion, leave, touch, and cancel covered.
- Accessibility: pass; no noisy per-frame announcements and existing keyboard controls remain unchanged.
- Cognitive load: pass; guides provide direct visual feedback without new controls.
- Scored critique: hierarchy 3, consistency 4, accessibility 3, state coverage 4, restraint 4. No axis is 2 or below.

## Addendum: Numeric cross size and stroke controls

Bound to [DESIGN.md](./DESIGN.md). Replace slider controls for cross size and stroke thickness with labeled numeric fields only. Keep the existing compact utility styling and unit treatment; do not add alternate slider controls.

### Flow: Enter cross dimensions

1. The user types the cross size in centimeters in the **Ukuran Cross** number field.
2. The user types the stroke thickness in points in the **Tebal Garis Cross** number field; show `pt` as the unit.
3. Valid changes immediately update the cross preview and PDF using the existing configuration shape.

### Behavior and states

- **Ukuran Cross:** numeric input, cm; preserve the existing range `0.5`–`2.2` cm and `0.1` cm step.
- **Tebal Garis Cross:** numeric input, pt; keep the underlying `strokeMm` storage and convert accurately using `1 pt = 25.4 / 72 mm`. Preserve the existing effective range of `0.15`–`1.0 mm` (approximately `0.43`–`2.83 pt`); use `0.01 pt` input precision.
- Use native number inputs with explicit labels, `min`, `max`, and `step`. Do not render any range/slider input for these two properties.
- Reject empty, non-finite, or out-of-range values without sending invalid values to the SVG or PDF. Use the app's existing form-field error/validation pattern if feedback is needed; do not silently write NaN.
- Display current values using the input itself and existing mono/unit styling. The size unit remains `cm`; thickness unit is `pt`.
- On narrow screens, fields stack naturally with the existing control column. Keyboard users can focus and adjust values with native number-input behavior; labels and units remain programmatically associated.
- Preset offset slider and unrelated controls are unchanged.

### Acceptance criteria

- [ ] Ukuran Cross is a number field in cm and no longer a slider.
- [ ] Tebal Garis Cross is a number field with visible `pt` unit and no longer a slider.
- [ ] Editing either field immediately updates rendered marks and PDF geometry.
- [ ] Point-to-millimeter conversion is accurate and the existing effective thickness limits/default survive display and editing.
- [ ] Empty/invalid/out-of-range values do not change the current cross configuration or emit invalid geometry.
- [ ] Labels, focus state, and unit are accessible; mobile layout does not clip fields.
- [ ] Other sliders, including cross offset, remain unchanged; build and lint pass.

### Pre-Flight addendum

- Identity lock: pass; reuse existing number-input and mono/unit styles.
- State coverage: pass; valid edit, empty/invalid value, bounds, precision conversion, keyboard, and narrow layout covered.
- Accessibility: pass; explicit labels, native number semantics, and visible unit.
- Cognitive load: pass; direct numeric entry replaces imprecise sliders without extra controls.
- Scored critique: hierarchy 3, consistency 4, accessibility 4, state coverage 4, restraint 4. No axis is 2 or below.

## Addendum: Numeric choke / kerut control

Bound to [DESIGN.md](./DESIGN.md). In the Underbase controls, replace only the Choke / Kerut Vektor slider with a numeric input field. Follow the supplied visual reference's compact label/value row and existing app input styles; do not alter the Underbase card, toggle, color, or layer-order controls.

### Flow and states

1. The user enters choke amount directly in the **Choke / Kerut Vektor** number field.
2. Display and edit the existing millimeter value (`mm`) with one decimal place.
3. Valid input updates the Underbase configuration and preview/export immediately.
4. Preserve the current range of `0.0`–`1.0 mm` in `0.1 mm` increments. Empty, invalid, or out-of-range input must not write invalid configuration.
5. Keep the existing explanatory hint for the zero value.

### Accessibility and responsive behavior

- Use a native `type="number"` field with an explicit associated label, `min="0"`, `max="1"`, and `step="0.1"`.
- Show `mm` next to the input using the established input-unit pattern; retain mono styling for the value.
- Keep keyboard operation, visible focus, and readable label/unit on narrow layouts.
- Do not change other range controls, including unrelated sliders elsewhere in Review.

### Acceptance criteria

- [ ] Choke / Kerut Vektor uses a numeric field only; the slider is removed.
- [ ] The field displays `mm` and preserves the 0.0–1.0 mm range and 0.1 mm increments.
- [ ] Valid changes update preview and export; invalid/empty/out-of-range values leave the previous value intact.
- [ ] Zero-value helper text remains and accurately describes the effect.
- [ ] Underbase color, enable switch, layer order, and unrelated sliders remain unchanged.
- [ ] Build, lint, and `git diff --check` pass.

### Pre-Flight addendum

- Identity lock: pass; reuse existing number/unit input styles and the supplied reference's row hierarchy.
- State coverage: pass; valid, empty, invalid, min/max, zero, keyboard, and narrow layouts covered.
- Accessibility: pass; native numeric input, explicit label, visible unit and focus.
- Cognitive load: pass; precise direct entry replaces slider interaction without adding controls.
- Scored critique: hierarchy 3, consistency 4, accessibility 4, state coverage 4, restraint 4. No axis is 2 or below.

## Addendum: Zoomable artboard preview

Bound to [DESIGN.md](./DESIGN.md). Make the Configure view's live artboard preview zoomable for closer inspection and cross placement. Zoom is view-only: it must not change print dimensions, cross coordinates, artwork scale in the exported PDF, or the fixed relationship between installed crosses and the artwork.

### Flow: Inspect the preview

1. The artboard starts at **100%** (fit-to-preview).
2. The user zooms in/out with compact `−` / `+` buttons near the preview and can return to fit with **Ajustar**.
3. Mouse/trackpad wheel over the preview zooms around the pointer; on touch screens, pinch zooms around the gesture midpoint.
4. At every zoom level, a primary click/tap on empty artboard places a cross in Custom mode. At zoom above 100%, pan using touch drag after the movement threshold, middle-mouse drag, or viewport scrolling; cross marks remain individually draggable.
5. Resetting to fit recenters the artboard and returns zoom to 100%.

### Component and interaction rules

- Reuse the existing technical/utilitarian style, compact buttons, Lucide icons, and tokens in [DESIGN.md](./DESIGN.md). Do not redesign the artboard or introduce new color treatments.
- Zoom range: 50% to 300%; button increments: 25%; clamp rather than wrap. Display the current percentage in a concise, readable label.
- Provide accessible button names (`Perkecil preview`, `Perbesar preview`, `Sesuaikan preview`), disabled state at limits, and a visible focus ring.
- Wheel/pinch handling must be scoped to the preview so page scrolling remains normal elsewhere. Avoid intercepting browser zoom gestures with modifier keys.
- Zoom/pan must preserve existing SVG pointer-to-cm conversion, cross placement, right-click deletion, drag snapping, and guide behavior at every zoom level.
- Ensure the preview remains navigable at high zoom on narrow screens, with no page-level horizontal overflow.
- Do not add per-frame screen-reader announcements. The zoom percentage is available in the accessible status label; button interaction must keep its focus.
- Zoom is ephemeral view state and resets to 100% when changing designs or leaving the Configure view. It must not enter export data.

### States and edge cases

- **Fit (100%):** show whole artboard centered.
- **Zoomed:** show enlarged artboard with a usable way to reach every region.
- **Minimum/maximum:** corresponding zoom button disabled; wheel/pinch clamps to the same limits.
- **Pointer over cross:** custom cross dragging takes precedence over panning; pointer-to-coordinate mapping stays exact.
- **Pointer over empty canvas:** primary click places at any zoom; pan only with the dedicated pan gesture or viewport scrolling.
- **Touch pinch:** zoom around midpoint; one-finger tap places a cross and one-finger drag pans only when zoomed.
- **Wheel outside preview / Ctrl or Cmd wheel:** leave browser/page zoom and scrolling behavior untouched.
- **Reset:** restore fit and centered content without changing any design or cross state.

### Acceptance criteria

- [ ] Preview can zoom from 50% to 300% using visible buttons and preview wheel; touch pinch works where supported.
- [ ] Zoom indicator and fit action reflect current state; limits disable/clamp correctly.
- [ ] At high zoom, users can reach all artboard regions by panning/scrolling without page-level horizontal overflow.
- [ ] Placement, drag, guides, snap, and delete hit-testing remain accurate at 50%, 100%, and 300%.
- [ ] Custom click-to-place works at 50%, 100%, and 300%; the dedicated pan gesture does not trigger placement.
- [ ] Zoom only changes preview rendering; print size, cross coordinates, and PDF export output are unchanged.
- [ ] Zoom resets on design change/Configure exit; build, lint, and diff check pass.

### Pre-Flight addendum

- Identity lock: pass; only compact functional controls are added, using existing tokens and icon family.
- State coverage: pass; fit, zoom limits, pan, cross hit testing, touch, wheel, reset, and route/design changes covered.
- Accessibility: pass; named controls, disabled limits, visible focus, readable status, keyboard operation.
- Cognitive load: pass; familiar zoom controls and one fit action, with no extra panel.
- Scored critique: hierarchy 3, consistency 4, accessibility 4, state coverage 4, restraint 4. No axis is 2 or below.

## Addendum: Compact Crosshair-first Configure workflow

Bound to [DESIGN.md](./DESIGN.md) and the user's supplied Configure screenshot. Design Read: a focused registration workbench where the Crosshair tool, artboard click, and automatic mirror pair are the whole primary workflow. Keep the technical/utilitarian identity; remove redundant choice surfaces instead of replacing them with new decoration.

### Primary flow

1. Enter Configure with **Crosshair** as the only available mark tool and active by default; the cursor visibly communicates cross placement.
2. The user clicks the desired coordinate on the artboard. In default **Cermin** mode, place the selected cross and its reflected partner automatically; distance from the design edge is exactly the user's clicked position, not a separate offset value.
3. **Manual** remains available for independent cross placement/movement.
4. User selects a cross on the artboard, then uses **Undo** or **Hapus Cross** in the preview header. Right-click and keyboard deletion continue to work.
5. **Reset** clears placed crosses and remains in empty Custom/Cermin, ready for a new placement. It must not switch to a hidden four-sides preset.

### Compact control specification

- **Tool:** hide every alternative cross model; show one compact, selected **Crosshair** tool button (crosshair is the default and only supported shape in this workflow). Keep its active styling/focus and accessible selected state.
- **Position presets:** hide Kiri & Kanan, Atas & Bawah, 4 Sisi, and Custom pills. Custom is the only Configure placement workflow and starts empty.
- **Distance from design:** remove the offset slider and its value input. Click location is the authoritative distance; do not retain a dead control or change the clicked coordinate based on an offset.
- **Mirror behavior / Reset:** keep mirrored placement as the default active behavior without displaying a separate Cermin pill. Place the Crosshair tool and Reset button side by side in one aligned control row. Reset clears marks and restores the default mirrored behavior. Preserve any existing mode logic; do not make a visual or behavioral redesign beyond hiding the redundant Cermin control.
- **Add Pasangan / Add Titik:** hide the button; canvas click is the single add action and preserves mirrored/manual behavior.
- Remove the red **“Mode Custom aktif”** alert container and status prose. Replace it, if needed, with one short neutral helper line: “Klik di preview untuk memasang cross; mode Cermin memasang pasangannya otomatis.” No red box or bold active-mode banner.
- Move **Undo** and **Hapus Cross** to the preview header above the artboard, keeping accessible labels, disabled states, delete-selection behavior, and live announcements. Keep the existing zoom controls and stats usable without crowding; allow responsive wrapping.
- Hide the per-cross X/Y coordinate input list. Preserve cross selection, drag, keyboard arrow movement, Delete/Backspace, right-click delete, snap guides, mirrored movement, and Undo. Keep accessible point labels with current coordinates on the artboard.
- Keep **Ukuran Cross** and **Tebal Garis Cross** numeric fields (cm and pt respectively); they remain visible and functional.

### States and edge cases

- Initial Configure state: Crosshair active, empty Custom, Cermin active, Undo/delete disabled, zoom at fit.
- Selected cross: enable Hapus Cross; Undo enabled only when history exists.
- Empty reset: no marks, empty Custom, Cermin selected, no stale undo action, preview remains fit/zoom state as already specified.
- Manual mode: clicking places one cross and drag/edit/delete remains independent; clicking Cermin restores pair behavior as existing implementation specifies.
- Centerline click: keep existing no-duplicate behavior.
- Keyboard: Crosshair tool is reachable and exposes its selected state; artboard placement/selection, arrows, Delete/Backspace, Undo shortcut, and zoom buttons remain usable.
- Responsive header: Undo/delete sit above preview and wrap without overlap with design stats, shirt color, or zoom controls.

### Acceptance criteria

- [ ] Crosshair is the only visible mark-shape option and is active by default; preview cursor communicates placement.
- [ ] Position preset buttons are hidden; Configure opens in empty Custom mode.
- [ ] Clicking an artboard point places a cross; in default Cermin mode the reflected partner appears automatically.
- [ ] Manual mode remains available and preserves independent behavior.
- [ ] Distance from design is controlled by click location; no slider or dead offset input remains.
- [ ] The Cermin pill is hidden while default mirrored placement remains functional; Crosshair and Reset are aligned side by side; no Add Pasangan/Add Titik action remains.
- [ ] Reset clears marks and stays in empty Custom/Cermin.
- [ ] Red custom-mode status box/banner is removed; a concise neutral instruction is used if helpful.
- [ ] Undo and Hapus Cross appear in the preview header with correct enabled/disabled and selected-cross behavior.
- [ ] Coordinate editor list is hidden but dragging, keyboard movement/deletion, context-menu deletion, undo, snap, and mirror work.
- [ ] Existing size and stroke numeric inputs, guide/snapping behavior, preview zoom, export geometry, and PDF output remain correct.
- [ ] Header and control row remain readable at desktop and narrow widths; no clipping/overflow.
- [ ] Build, lint, and `git diff --check` pass; browser-check place, mirrored placement, manual placement, selected delete/undo, reset, and responsive header.

### Pre-Flight addendum

- Identity lock: pass; existing PecahWarna controls, spacing, colors, and typography only.
- State coverage: pass; empty/default, selected, mirrored/manual, reset, keyboard, right-click, undo, zoom, and responsive layout covered.
- Accessibility: pass; selected tool/mode semantics, point labels, keyboard behaviors, focus-visible controls, disabled actions, and concise announcements retained.
- Layout craft and cognitive load: pass; one placement tool and one click-to-place action replace redundant presets and pair-add action.
- Scored critique: hierarchy 4, consistency 4, accessibility 4, state coverage 4, restraint 4. No axis is 2 or below.

## Addendum: Toggle Crosshair placement and Hand pan tools

Bound to [DESIGN.md](./DESIGN.md). Make the Crosshair tool explicitly toggleable and add a Hand pan tool. This resolves the conflict between placing marks and moving a zoomed preview without making a click do both.

### Flow: Choose a preview tool

1. Configure starts with **Crosshair** active. The cursor changes to crosshair/placement guard and a click in the preview adds a cross (plus its mirror in Cermin mode).
2. User clicks **Crosshair** again to turn placement off. The preview then shows the **Hand** tool as active.
3. With Hand active, pointer drag pans the preview at any zoom level; clicks and drags never add, select, move, or delete crosses.
4. User selects Crosshair again to return to placement mode.
5. Crosses remain selectable/draggable only while Crosshair mode is active, preserving current drag, magnet, mirrored-pair, delete and undo behavior.

### Component and interaction rules

- Present compact, adjacent **Crosshair** and **Tangan** toggle buttons in the Penempatan Cross card. Exactly one mode is active.
- Default mode is Crosshair for every new design/Configure entry.
- Active tool uses existing accent/focus styling and `aria-pressed`; inactive tool uses existing secondary control styling.
- Crosshair cursor appears only in Crosshair mode. Hand cursor appears only in Tangan mode; while panning, use a closed/grabbing hand cursor.
- In Tangan mode, pointer drag captures and scrolls the preview viewport. Panning never changes cross state or records a cross undo entry.
- In Crosshair mode, click on empty preview adds; click/drag an existing point selects/moves it. Crosshair click must not start panning.
- Wheel zoom, pinch zoom, zoom buttons, fit/reset zoom, and keyboard accessible mark operations remain available in both tool modes.
- Touch: Crosshair mode tap places; Tangan mode one-finger drag pans; two-finger pinch zooms in either mode.
- Do not use zoom percentage itself to implicitly change tool behavior.
- Mode is ephemeral UI state; changing tool does not clear crosses or change Cermin/Manual.

### States and edge cases

- **Crosshair active:** click-to-place and cross drag/select enabled; pan drag disabled.
- **Tangan active:** pan drag enabled at every zoom; cross hit actions disabled.
- **Crosshair disabled toggle:** clicking the active Crosshair button activates Tangan; no ambiguous neutral mode.
- **Hand drag on an existing cross:** pan the viewport and leave that cross untouched.
- **Panning at 100%:** allow pointer drag to move the artboard within its viewport; if no overflow exists, movement is naturally clamped.
- **Tool switch during drag:** finish/cancel capture cleanly and do not leave stale dragging/panning state.
- **Keyboard:** both tool buttons are keyboard-operable with selected state; current canvas keyboard placement and cross movement/deletion remain available when Crosshair is selected. Hand mode does not intercept arrow keys intended for page controls.

### Acceptance criteria

- [ ] Crosshair and Tangan are visible tool toggles, with exactly one selected and Crosshair active on entry.
- [ ] Active Crosshair click places; active Tangan click/drag never places or changes cross selection.
- [ ] Tangan drag pans at 50%, 100%, and 300%; Crosshair drag moves an existing cross at those zooms.
- [ ] Cermin/Manual, snap guides, mirrored drag, undo, delete, zoom, and touch pinch remain functional.
- [ ] Tool switching does not clear crosses or change placement mode; interrupted gestures leave no stale pointer capture.
- [ ] Accessible names, `aria-pressed`, focus styling, keyboard operation, and touch behavior are correct.
- [ ] Build, lint, diff check, and browser tests for both tools at multiple zoom values pass.

### Pre-Flight addendum

- Identity lock: pass; existing compact controls, icon family, and tokens only.
- State coverage: pass; both tools, selected/inactive, zoom levels, touch, existing marks, and pointer cancellation covered.
- Accessibility: pass; native buttons, pressed semantics, visible focus, keyboard and touch preserved.
- Cognitive load: pass; explicit tools prevent click-to-place/pan ambiguity.
- Scored critique: hierarchy 4, consistency 4, accessibility 4, state coverage 4, restraint 4. No axis is 2 or below.

## Addendum: Clean zoomed artwork rendering and taller workspace

Bound to [DESIGN.md](./DESIGN.md) and the user's supplied screenshot. The defect is thin white streaks/seams rendered through the artwork at zoom, not the dark dashed alignment guides. Preserve alignment guides and magnetic snapping. Diagnose and fix the artboard's visual rendering/compositing so zooming does not produce white lines that are absent from the source artwork. Use more of the available desktop viewport height for the preview so the artboard does not end with a large unused region below it.

### Interaction and layout rules

- Preserve the dark dashed cursor/alignment guide lines and existing magnetic snap feedback; these are not the defect.
- Inspect the SVG source, generated `designDataUrl`, artboard `<image>` rendering, SVG clip/bounds, compositing, and zoom CSS for the cause of white streaks. Fix only the rendering cause; do not cover the artwork with a mask or hide meaningful artwork details.
- Verify the white streaks are absent both at fit and at zoom, and that the actual source artwork remains otherwise pixel/visually consistent.
- Do not alter the dashed design bounds rectangle or artwork content.
- Keep preview height responsive to available viewport height; on desktop, increase the canvas viewport to use most of the available vertical room after header, stats, and zoom controls. Retain a practical minimum, avoid a fixed oversized height, and ensure the page can scroll when necessary.
- On narrow/mobile viewports, use a moderate height that keeps controls and the preview usable without forcing the page into excessive scrolling.
- Preserve zoom, pan, Crosshair/Tangan tool behavior, pointer coordinate mapping, placement, snap, and export.

### Acceptance criteria

- [ ] The screenshot-like white streaks/seams through artwork are absent at 100% and zoomed levels; source artwork detail is preserved.
- [ ] Dark dashed alignment guides remain available and magnetic snapping still works on X/Y.
- [ ] Leaving the artboard, changing tools, or ending placement/drag cannot leave stale alignment guides.
- [ ] Existing design-boundary dashed rectangle and actual artwork remain unchanged.
- [ ] Preview extends substantially farther down on tall desktop screens, using available viewport height while keeping its zoom controls visible.
- [ ] Responsive/mobile height remains practical and there is no horizontal overflow.
- [ ] Preview zoom, pan, click placement, mark drag, mirror/manual, undo/delete, build, lint, and diff checks remain correct.

### Pre-Flight addendum

- Identity lock: pass; no visual redesign, only correct rendering artifacts and use available canvas space.
- State coverage: pass; zoomed idle, snap drag, pointer leave, tool change, tall desktop, and mobile covered.
- Accessibility: pass; controls and active snap feedback remain available; no new keyboard interaction.
- Cognitive load: pass; remove idle visual noise and reduce unused workspace.
- Scored critique: hierarchy 4, consistency 4, accessibility 4, state coverage 4, restraint 4. No axis is 2 or below.

### Acceptance criteria

- [ ] Custom starts empty, preserving the existing behavior requested for preset marks.
- [ ] Cermin mode is the default in Custom.
- [ ] Clicking near left/right creates two cross marks reflected horizontally, with equal Y.
- [ ] Clicking near top/bottom creates two cross marks reflected vertically, with equal X.
- [ ] Dragging either mark preserves reflection and snap-guide behavior.
- [ ] Centerline placement does not create overlapping duplicate marks.
- [ ] Manual mode allows independent add, drag, coordinate edit, and deletion.
- [ ] Switching between modes, resizing artwork, and resetting never produces NaN or misaligned linked coordinates.
- [ ] Preview bounds and PDF output include the exact cross coordinates and sizes.
- [ ] Keyboard and touch users can select, move, and delete marks; live announcements are concise.
- [ ] Build and lint pass; test both horizontal and vertical pairs and both modes.

## Pre-Flight

- Identity lock: pass. This uses only the existing PecahWarna tokens and controls.
- Anti-slop: pass for this scoped tool change. No new visual motifs, gradients, cards, colors, or copy are added.
- States and edge cases: pass. Empty, selected, dragging, manual, reset, invalid coordinate, resize, and pointer cancellation are specified.
- Accessibility: pass at handoff level. Keyboard movement, focus, labels, announcements, touch, and reduced motion are specified.
- Layout craft and cognitive load: pass. One mode decision replaces two mirror actions; existing artboard and panel layout stays intact.
- Scored critique: distinctiveness 3, hierarchy 3, consistency 4, accessibility 3, state coverage 4, copy 3, restraint 4, motion 3. Total 27/32; no axis is 2 or below.
- Revise-and-justify: separate mirror commands are replaced by one explicit mode because a single default reduces setup effort while Manual preserves precision.

## Build Handoff

- **Target:** React/Vite engineering agent.
- **Design system:** Existing PecahWarna CSS component system. Reuse its controls and tokens; do not add or reimplement a component library.
- **Implementation:** Update custom cross behavior, bounded undo history, live guides, magnetic snapping, zoom, the compact Crosshair-first workflow, explicit Crosshair/Hand preview tools, and responsive preview workspace sizing in `src/components/ConfigureView.tsx`, `src/App.tsx`, and `src/index.css`; add pair metadata/helpers in `src/types.ts` and `src/lib/crossMarks.ts` only as needed. Ensure PDF/export paths consume the resulting point list without changes to mark geometry.
- **Instruction:** Implement exactly this spec. Theme the design system with our locked tokens; do not redesign or re-implement its components.
