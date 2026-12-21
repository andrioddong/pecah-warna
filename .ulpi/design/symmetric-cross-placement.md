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
- **Implementation:** Update the custom cross behavior in `src/components/ConfigureView.tsx`; add pair metadata/helpers in `src/types.ts` and `src/lib/crossMarks.ts` only as needed. Ensure PDF/export paths consume the resulting point list without changes to mark geometry.
- **Instruction:** Implement exactly this spec. Theme the design system with our locked tokens; do not redesign or re-implement its components.
