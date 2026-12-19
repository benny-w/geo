# Interaction contracts

[Documentation map](../README.md#documentation-map) · [User guide](user-guide.md) · [Architecture](architecture.md)

This reference owns state, gestures, cancellation, and persistence. Function
signatures and mathematical edge cases belong in [Language](language.md).

- [Construction sessions](#construction-sessions)
- [Editor](#editor)
- [Selection](#selection)
- [Object dragging](#object-dragging)
- [Appearance and labels](#appearance-and-labels)
- [History and persistence](#history-and-persistence)
- [Clipboard, images, and notes](#clipboard-images-and-notes)
- [Configuration wizard](#configuration-wizard)
- [Asymptote wizard](#asymptote-wizard)
- [Inversion wizard](#inversion-wizard)

## Construction sessions

Toolbar tools normally repeat; Search tools runs the chosen tool once.
**Return to Select after construction** changes the repeat policy. The construction
bar shows the next input; value fields appear after geometric inputs. Tools reuse
eligible visible objects and create points when the input allows a new position.

**Back** removes only the latest input/provisional name or point. Escape at a
later step resets the tool; Escape at step 1 returns to Select. Undo during an
unfinished construction resets its inputs without navigating document history.
Immediately after completion, Ctrl+Z or Cmd+Z removes the construction and
opens the same tool at step 1, including when the tool used the selected objects
and returned to Select. Pressing undo again closes the construction bar and
returns to Select. Unrelated text fields retain native undo.
Switching tools, editing source, and cancellation discard provisional
inputs, preserving reused objects. Completion and all newly created inputs form
one undo step; cancelled inputs must never reappear through redo.

Clicks commit on release. Dragging pans without placing a point, including while
a value field is open. Panning preserves inputs/previews; cancelled panning restores
the view. Wheel zoom works while idle and is suppressed during a held construction
pointer. Variable-length tools expose **Finish** once their minimum is met;
Polygon also finishes by clicking the initial vertex after at least three inputs.

### Snapping and previews

Existing points take priority. Otherwise nearby intersections precede single-curve
snapping, using the configured CSS-pixel tolerance (default 6). Hidden geometry
does not snap. Segment endpoints and ray origins count; parallel/coincident curves
fall back to a single curve. Highlights show the impending placement and clear on
exit/mode changes. Free placements write four significant digits; curve placements
retain full-precision parameters. An intersection placement uses a tracked list
branch and remains fixed.

Previews use isolated evaluation: they must not mutate source, inputs, selection,
history, or branch tracking. Hover previews require that every remaining input
method expects a point next; mixed object choices have no speculative preview.
Fully specified numeric drafts may preview. Angle previews use a continuous,
translucent marker. Invalid previews disappear and recover.

### Generated definitions

Free points use unused `A`…`Z`, then `A_1`…`Z_1`, etc.; line names use `a`…`z`,
then `a1`…`z1`, etc. Failed definitions reserve names too. Reusing a standalone
point gives it a name without changing its position, editability, or appearance.
Completed results and newly created inputs are selected; reused inputs are excluded.

Triangle sides use lowercase opposite-vertex names and region `t`, adding suffixes
for collisions: `c,a,b,t=Polygon(A,B,C)`. Other polygons use a region name and
numbered edges, such as `a1,a2,a3,a4,a=Polygon(...)`. Center tools prefer their
conventional names (circumcenters O/P/Q, incenters I/J/K, orthocenters H/H_1/…,
excenters I_a/…), skipping occupied names.

List-producing tools create named extractions. Tangent tools create separate
one-based selector calls for every line; tangent-list functions are language-only.
Fixed-length segments use `Point(Circle(A,length))` for a rotatable second endpoint.
The restriction builder separates the adjustable target from the condition's
objects, always requires **Apply restriction**, and preserves editable inputs on
failure. Type changes retain the target and clear other inputs.

## Editor

The editor is unwrapped and scrolls in both directions; result tags never obscure
source or create another editable column. Primary clicks and selection drags pass
through result tags to the textarea. Right-clicking a tag opens its full result
and a copy action. Shift+F10 or the context menu key opens the same menu for the
caret's row when it has a result tag. Optional grayscale shading follows the
result type. Syntax/value errors retain their kind through reevaluation,
appear on the source row, and have accessible summaries. Hidden results remain
available to dependents but cannot be picked on the canvas.
Mouse selection scrolling follows the moving endpoint, including backward drags
when the browser reports no selection direction.

Typing/repeated deletion joins edits of the same kind less than 500 ms apart.
Pauses, caret/selection movement, clicks, and blur start a new chunk. Newlines,
pastes, replacements, completions, comment toggles, and each IME composition are
separate steps. Editor and canvas use the same history.

Missing closing parentheses/brackets may evaluate provisionally when appending
them yields a valid row. Suggested brackets stay outside source until Enter at
that row's end commits them and a newline as one step. Selections, mid-line Enter,
unfinished operands, mismatched closers, and quoted strings retain ordinary editing.

Editing only a single definition's name updates references, including graph strings,
coordinate access, and quoted restrictions, in the same undo chunk when enabled.
Deleting/retyping the name is supported. Full replacements or expression edits are
ordinary edits. Invalid/occupied/reserved names leave references unchanged until
a valid available name is entered; malformed rows are not rewritten.

The resize edge supports pointer movement and keyboard arrows/Home/End. Spatial
steps use the [shared policy](development.md#shared-controls); collapsing the
editor preserves source and drawing.

## Selection

A click picks one visible object: points before curves before polygon regions;
movable points before fixed points; later definitions first within each priority,
including aliases. Plain clicks replace selection; modifier clicks toggle only
the winner; empty clicks clear it. Visible point labels are pick targets before
geometry behind them. Selected-label clicks preserve the group. Hollow polygon
interiors pass Select clicks through; polygon-accepting construction tools can use
the interior regardless of fill.

Right-button rectangle selection includes point centers, touching/crossing curves,
and overlapping filled areas, including geometry surrounding the rectangle.
Modifiers add to the selection. Escape/capture loss/cancellation preserves the
previous selection. A right drag must not also open a context menu.

Gutter clicks select source rows, including blank/error/numeric/hidden rows.
Ctrl/Command toggles; Shift selects an inclusive range from the retained anchor.
Source edits, cleared selections, and canvas selection reset that anchor. Clicking
source text clears row/object selection; visibility controls and attributes preserve it.
Select-all includes visible offscreen geometry and sliders; text fields keep native
selection. The selection glow extends around overlapping points when a larger
marker would otherwise cover it. An overlapping point selected on its own is
identified by its name or source line. Selected curves retain a glow around
coincident strokes, including thicker ones. Offscreen selections have arrows at
the canvas edge with the same identification for a single selected row. Selection
leaves pan and zoom in place. Click an arrow to zoom out enough to keep the
current frame and reveal the indicated geometry. At the zoom limit, the camera
prioritizes showing the selection. Undo restores the previous view.
The right-click menu's Delete option and Delete/Backspace remove selected source
rows in one undo step, leaving dependents to show errors.
Deleting an alias removes only its row, except for the
restricted-point operation described below.

## Object dragging

### Free points and groups

Top-level `Point()`, `CP()`, literal `CP(x,y)`/`CP(X,Y,Z)` constructors, or coordinate pairs of numeric literals/unary signs
(with optional parentheses) are free points. Calculations/references produce
fixed points. Aliases drag the original definition. Nested/list-extracted points
and transformation outputs remain fixed.

Lines/rays/segments defined by two free points and polygons/regions entirely
formed from free points translate through those original inputs. Inline,
calculated, constrained, or locked vertices prevent whole-shape translation.
Polygon edge/region aliases preserve the polygon's translation targets.

Dragging a selected movable object translates the union of selected movable
objects' free inputs once. A selected shape's free vertex can act as a group handle
without itself being selected. Fixed/constrained inputs do not translate
independently; their dependents still update. Apply all group inputs before one
prepared evaluation. Multi-selection disables construction/slider gestures.

Free/group dragging preserves grab offset; constrained dragging projects the
pointer directly. Fixed-point dragging does not pan; empty/immovable-curve dragging
does. Wheel zoom is suppressed while a pointer is held on a point/movable shape.
When points overlap, dragging gives a selected point priority. Ordinary clicks
keep the normal picking order.
Text edits cancel the gesture before applying source. Capture loss or cancellation
restores the entire prior state. One completed point/group drag is one undo step.
Arrow movement of one selected movable point uses screen-relative CSS pixels and
preserves constraints; each step is undoable.

### Complex projective inputs

`CP(object)` preserves the original editable input through a cast alias, without
adding or converting that input. `CP` coordinate constructors whose arguments
contain variables are calculated; literal complex components can use
`Complex(re,im)`. In particular, `CP(1,i)` follows a user-defined `i`, while
`CP(1,Complex(0,1))` is an editable literal input. Lists and their extractions
retain promotion but do not create new editable origins.

Real finite CP inputs drag and translate like ordinary inputs. The two markers
for one real infinity point share selection and appearance; dragging either
changes the direction relative to the viewport center and keeps Z=0. Arrow keys
adjust that direction. Infinity does not contribute a false origin to Fit all.
Nonreal points have editor coordinate inspection and source editing, with no
canvas point, drag handle, or snapping proxy. Nonreal intersection branches stay
in the list and branch history even when invisible.

CP moves, restrictions, cancellations, undo/redo, projects, and portable clipboard
fragments retain homogeneous inputs, constructor initializers, appearance, and
square-root/intersection history together. Editing an explicit CP initializer
resets its retained input; moving it leaves source unchanged and retains exact
coordinates behind that initializer. Trial evaluations own isolated charts and
histories. `Point(CP(curve))` retains projective coordinates and solves complex
incidence on curve changes, with real path parameters used for ordinary real
drags where available. See [complex semantics](language.md#complex-projective-geometry).

### Constrained points

`Point(curve)` projects onto the entire mathematical path, including segment
endpoints and ray origins, regardless of an infinite line's displayed extent.
Curve changes evaluate the saved parameter rather than reprojecting old positions:

| Curve | Retained parameter |
| --- | --- |
| Circle | Absolute angle from positive world x; zero radius retains it, new collapsed circles start at zero |
| Constructed line/ray/segment | `A+t(B-A)`; ray clamps t≥0, segment clamps to [0,1] |
| Parallel/perpendicular/bisector | Explicit construction anchor, direction, and scale |
| Implicit line | Distance along a deterministic unit tangent |
| Proper conic | Focus angle in canonical axes |
| Degenerate line pair | Component plus coordinate along it |

Parallel lines inherit source direction/scale at the supplied point; perpendiculars
rotate that direction. Perpendicular bisectors anchor at the midpoint; angle
bisectors anchor at the vertex with unit direction. Curve frames are constructed
explicitly, as required by [Architecture](architecture.md#geometry-representations).

Dragging changes parameters; changing the curve keeps them, except restriction
corrections. Poles/nonfinite/empty/invalid curves give row-local errors and retain
saved state for recovery. Family-specific parameters survive family changes until
the next drag; proper conics share one angular family. Symmetry/family transitions
can change canonical axes and cause jumps. Temporarily using `Point()` preserves
parameters; dragging it freely resets them. New points project the origin, with
arbitrary ties. Numerical precision limits apply near degeneracies/extreme scales.

### Restricted and locked points

Restrictions keep the original point draggable among valid positions. Pointer
trials correct locally toward the target, retaining the current solution on ties;
other input changes first correct the retained configuration. A broader search
can start from the edited geometry or explore alternative curve parameters.
Coupled systems move their explicitly restricted inputs together. Failed pointer
steps can retry shorter steps and retain the last valid state if none succeeds.
Small drags that return to a locally isolated solution can reuse that solution.
Continuation may restart from the gesture's saved state when local motion stalls;
proximity heuristics must not reject valid coincidences or zero-radius circles.
Source edits can still produce restriction errors; state remains available for
recovery. Idle recovery may complete a missed solve within the current undo step.
See [condition semantics](language.md#restrictions-and-conditions).

Deleting a selected restricted point removes its original definition, aliases,
and attached restrictions together. Selecting/editing a restriction row can remove
that call alone. The call itself has no geometry or appearance.

Locks belong to original free-point definitions, shared through aliases. Locked
inputs stay fixed during dragging, groups, restrictions, recovery, and configuration
search. An incompatible restriction reports an error while keeping the anchor
available to unlock. Locks survive edits, renaming, history, and saving; explicit
coordinate edits still change the point. Calculated/constrained points retain
their own movement rules.

### Precision and input memory

Unrestricted literal drags update source and retained AST without reparsing,
using the same four-significant-digit coordinates in source and evaluation.
Manual precision is preserved until dragging. Solved restricted/configuration
literals display four significant digits while retaining exact solved input
internally; unrelated edits, history, and refresh preserve it. Explicit coordinate
edits replace retained input. Removing a restriction uses displayed coordinates.
`Point()` drags leave source unchanged and store full precision.

Point coordinates/parameters resolve by name, then surviving-line history, then
origin. The name cache survives deletion/reuse and temporary non-point values;
line memory survives partial edits, rename, and temporary errors. Full replacement
or deleting all non-whitespace content clears line memory, preserving named inputs.
Line histories follow surviving text across inserted/deleted rows. Replacement
ranges distinguish renames from full replacements; identical rows can be ambiguous
without a range. Resolving/dragging refreshes both applicable caches. Slider values
use the same name/line principle. Point-memory settings can disable retention.

## Appearance and labels

Attributes are presentation state, separate from mathematical values/source.
Object defaults come from the project's style and applicable settings. Aliases
have independent visibility/appearance. A short gutter-circle click toggles
visibility; a hold, right-click, or Shift+F10 opens attributes. Gutter context
clicks open the same panel. Opening a selected object's panel preserves its group;
an unselected object becomes the selection.

The canvas context menu starts with Cut, Copy, and Paste in one row. Available
object commands follow, then quick color, visibility, label, and point-lock
controls. **More attributes…** opens the full panel from the same group.
Delete appears at the bottom when applicable.

Shared controls affect all applicable selected objects; type-specific sections
affect only that type. Captions remain individual in a multi-selection. Each
property edit is one undo step and leaves other properties unchanged. When all
selected objects are hidden, other controls disable until shown. Valid numeric
drafts preview live; rejected committed drafts restore the last accepted value.
Defaults, dimensions, ranges, and available controls are owned by the appearance
model/UI rather than duplicated here.

Object, region, and note color choosers share canvas color sampling. Sampling
uses the rendered pixel, including images and transparency against the white
canvas background, without selecting or dragging the sampled content. Escape,
closing the chooser, or disposal cancels sampling without a document edit.
Eyedropper samples enter the shared toolkit automatically; manual selector colors
still use **Add to toolkit**. Toolkit entries persist independently of color undo.

### Fill and line extent

Fill can be absent, linked to boundary color, or independently colored. Disabling
fill preserves opacity/pattern. Solid/dotted/dashed strokes retain CSS-pixel
spacing through zoom/high-DPI; gaps remain selectable. Conic fill covers circle/
ellipse interiors, parabola focus side, and hyperbola focus-containing lobes;
arcs and degenerate/empty conics have no such fill. Drawing and filled-area picking
share the same geometry.

**Limit line to outermost points** bounds an infinite line by its outermost points.
With the checkbox cleared, the line extends across the viewport. Eligible points
require proven incidence, and hidden points count. A checked line is hidden until
at least two eligible points are available. Display extent affects drawing, labels,
picking, box selection, and snapping. Calculations and constrained points use the
full line. **Show arrows** controls the arrowheads while retaining draggable
endpoints and extension distances. Both the checkbox and the line extent shortcut
preserve each line’s arrow settings. Segments and rays keep their mathematical
bounds. Saved projects using **Between points** open with **Limit line to outermost
points** checked.

### Labels and renaming

Automatic labels use names, with settings/type-dependent visibility. Custom text
supports scripts and LaTeX; invalid math stays literal. Empty text restores the
automatic label, while measurement captions use only their number. Label visibility
and text are independent. Angle display sectors may be smaller or counterclockwise;
this changes canvas sector/caption, not the canonical numeric angle used in source.

Slider labels combine an editable caption with the live value. A blank caption
uses the slider’s variable name, or displays just the value for an unnamed
slider. Saved custom text is used as the caption. Automatic placement keeps the
label within the canvas when there is room for the full text.

Label anchors follow geometry. Default spacing and dragged offsets scale with each
label’s font size, independently of zoom and display density. Saved offsets use
CSS pixels at a 14px reference font. Point labels keep enough clearance for their
marker size. Default point labels move clear of angle markers when there is
room. Infinite-line labels can use a screen edge or a retained point on the
full line. Dragging an infinite-line or conic label slides its attachment to
the nearest point on the curve, including the endpoints of a circular arc.
Dragging an infinite-line label selects fixed-on-line mode. Saved attachments
follow the geometry as it changes, and labels can go offscreen as the view
moves. Selected labels drag individually without moving geometry, with offsets
limited to 120 CSS pixels at the displayed font size. Completed label drags
save and undo. Cancelling a drag restores the previous placement. Unselected
labels do not intercept drag gestures. Infinite-line and conic labels also
slide along their curves in the Asymptote preview.

Rename uses the same reference-update operation from the canvas menu or Enter.
The popup pre-fills a separate **Label** field for labels that differ from the
variable name and for named slider captions. Leave the field as is to keep the
caption, or clear it to use the automatic label. The popup validates names and
saves both edits in one undo step. Cancel or Escape discards the draft. Explicit
rename comments out dangling references to a reused name so they cannot silently
acquire the renamed object. A conflicting reference in the target row rejects the
rename.

### Renaming wizard

Open **Wizards → Renaming wizard** or press **Shift+J**. Edit variable names and
display labels in the canvas popovers. Visible slider captions and labels that
differ from the variable name have their own field. Other objects use a single-line
name field. Hidden, offscreen, or crowded objects appear in the scrollable tray at the bottom.
You can pan and zoom while editing. Named polygon sides have their own variable
fields.

Use **Object types** below **Apply** to choose which popovers to show. Projects
start with only **Points** checked and remember their own choices between
sessions. **Curves** includes named polygon sides. Filtering keeps any edits
you already made in the wizard, and **Apply** saves those edits together.

Press Enter or click Apply to validate the final names together so names can be
swapped or cycled in one step. If a name is taken, the wizard selects it in the
other object's field when available. Conflict messages identify the object and
requested name. The wizard updates references and saves the names and labels in
one undo step. An empty label field uses the automatic label. Cancel or Escape
discards the draft.

### Appearance memory

Appearance follows a surviving row through partial edits, renames, errors, and
non-geometry values. A rename keeps the row's appearance even if the destination
name was used before. Clearing, deleting, or fully replacing a row drops its row
history. A new completed definition recalls appearance by both name and object
type, even on another row. Bracket previews skip this lookup. New points created
by a construction tool use current defaults, including points created as inputs
to other constructions. New objects without a match also use current defaults.
Type-inapplicable dimensions remain stored for recovery if the row returns to a
compatible type. Snapshots retain both caches for undo, redo, and project saves.

## History and persistence

Completed operations share document history: source, exact point/slider inputs,
branch histories, locks, appearance, auxiliary content, viewport, and axes.
Selection is session-only. Pans form one step; wheel events in a 250 ms burst
share one step, flushed by immediate undo. Cancelled pans restore without history.
Construction completion remains separate from view changes made during it.

Workspace saving validates versioned storage and restores the current project,
viewport, slider control positions, and up to 20 recent undo/redo operations.
Slider positions are saved presentation state outside undo history. Damaged history
must not prevent restoring the current workspace; quota failures retry with fewer
snapshots. Storage failures leave the app usable and report save status. Source
alone cannot preserve internal `Point()` inputs; use project files for transfer.

## Clipboard, images, and notes

Canvas shortcuts/menu actions share clipboard routing; text inputs keep native
editing. Portable copies include selected roots plus dependencies/restrictions,
inputs, appearance, and branch history. Paste renames collisions and references
together, creates an independent construction, and selects copied roots. Cut/paste
are each one undo step. Clipboard-menu permission failure exposes the keyboard
shortcut. Supported image content takes priority over accompanying plain text.

Image paste/upload/drop share validation/decoding. Images sit behind geometry,
follow world navigation, resize proportionally, and participate in saving/history.
Image and export-frame handles share rendering/hit areas/cursors.

Notes use world anchors and CSS-pixel sizes. The corner handle resizes both
dimensions in edit and preview modes, and height has no upper limit. The header
and resize handle use the shared spatial keyboard policy. Text grouping matches
the editor. Math renders on finishing edits with invalid formulas left visible.
Creation, text/color edits, movement, resize, minimize, and delete save and undo
together.

## Configuration wizard

One condition per line uses the [ordinary condition language](language.md#restrictions-and-conditions).
The wizard accepts both `=` and `==` for equality.
Condition drafts, alignment choices, and distinctness options are remembered per
project while the app is open. Reopening a project in the same session restores
its draft.
Search varies eligible original free/constrained inputs, including unmentioned
free points; aliases share one input, locked points and sliders stay fixed.
Calculated/extracted points follow definitions. Existing restrictions are included.
Trials never modify the live document or its history and yield for cancellation.
The wizard tries the current drawing, rotated and spread-out starting layouts
where applicable, and dispersed starts at several scales. It follows feasible
families while continuing to search for separate solutions. Numerical corrections
can balance conditions by their local sensitivity. A candidate counts only when
it still satisfies the conditions after restoration into an isolated document.

The search explores alternative orders for arbitrary points selected by
`Intersect`, including diagrams with no movable inputs. Selectors on the same
curve pair with the same filter share an order. Unfiltered selectors and
selectors with different filters can choose independently. The order keeps
known intersections in their original positions and respects each filter.
`IntersectList` keeps its ordinary tracked order. Choosing a candidate saves its
selector orders with the rest of the construction, including for undo and reload.

Under **Line alignment**, choose **Horizontal** or **Vertical** and select two
different points. Unnamed points appear by row number. The line through the
points must have the selected orientation in every result. This can be the only
condition. Alignment automatically groups rotations and leaves the reflection
and translation options available.

**Count as distinct** independently includes rotation, reflection, and translation;
all start off. Congruence compares participating point identities/distances, with
centroid, pair direction, and handedness according to those options. Translation
normalization centers the actual diagram only when fixed geometry and every
condition permit it, using a single-axis shift if needed. Results are samples
from a bounded search. Narrow, distant, or nearly singular solutions and large
combinations of intersection orders may be missed, and an empty result leaves
feasibility undecided.

For finite complex configurations, comparison packs bilinear squared distances,
complex centroid/direction, and oriented area as required by these options.
Ordered ratios distinguish isotropic configurations whose squared distances all
vanish. Infinite configurations use normalized homogeneous coordinates instead
of an affine Euclidean pose quotient. Complex inputs keep their chart
normalization; the real diagram-centering optimization is not applied to them.

Up to 20 candidates are displayed; reaching the cap shows **≥ 20**. Selecting a
candidate applies exact inputs and fits the view as one undo step. Closing keeps
the chosen candidate. Edits, dragging, history navigation, or distinctness changes
clear stale results. Stop/close/condition edits cancel work. Progress measures
search budget rather than time remaining. Shared-engine ownership is in
[Architecture](architecture.md#restrictions-and-configuration-discovery).

## Asymptote wizard

The export sidebar hides the construction toolbar, previews a clipped figure on
paper, and generates self-contained `.asy` source. `unitsize` is centimeters per
world unit; typography uses print units. Geometry edits persist. Preview appearance/label changes remain export-specific.
A separate session history stops at opening; closing groups retained document
changes into one main-history step.

Choose the export style above **Figure**, then use **Figure** to set image
dimensions, scale, and clipping bounds. **Geometry** holds temporary Canvas
appearance, print sizes, and shading. **Labels** and **Axes** have their own
controls. **Copy source to clipboard** and **Download .asy** stay visible below
the settings and generate fresh source from the current figure on each click.
An edit during source preparation cancels the pending export.

Enable **AoPS compatibility** beside the export buttons for the Art of Problem
Solving website. It uses the renderer’s LaTeX setup for math labels and includes
the outline package when **White label outlines** is enabled. The checkbox saves
with the project and is independent of export style presets.

Asymptote styles apply physical width/height and export typography while retaining
unitsize, diagram position, and temporary Canvas appearance. New sessions start
from the built-in export style unless project preferences are restored; there is
no browser-default selector in the export preset library. Temporary Canvas
appearance is independent of export typography and project styling.
Point diameter, curve width, arrow size, angle radius, and equality mark size
accept percentages, app pixels (0.75bp), pt, bp, pc, mm, cm, and inches.
Percentages scale each object's standard size. Physical units set the arrowhead
length, angle radius, mark length, or spacing between matching arcs directly.
Switching to a physical unit uses the standard reference size for the field.
Print dimensions stay fixed when zooming the figure inside its frame or changing
diagram scale. Zooming the paper magnifies the entire preview. The preview and
both source modes use the same conversions. Set defaults in **Settings →
Asymptote styles** and override them per project in the wizard.

Inside the frame, scrolling scales the diagram within a fixed frame and empty-space
dragging pans it without editing world coordinates. Outside, gestures navigate the
paper only. The frame stays centered on the paper, including after resizing or
restoring a saved layout. Handles follow the pointer one-to-one while the opposite
side mirrors the movement about the diagram center; dragging
the rest of the border leaves it in place. Clipping fields describe diagram bounds
in world units; physical width/height fields offer their own units. Paper/sample
text/dimming/frame are preview-only. Export axes are separate from normal canvas axes; dragging them
moves their origin/grid. Closing restores normal view/axes/appearance. Export
preferences, placement, units, labels, and paper navigation save with the project.

**Symbolic Asymptote** puts editable clipping corners, free coordinates, and
curve parameters at the top of the generated file. Derived constructions use
Asymptote expressions. Restricted inputs start at their current solved values
and can be edited freely in the file. The checkbox is saved with the project's
wizard preferences and is independent of export style presets. Trace samples
and infinity markers retain their exported positions. Constructions that use
unsupported complex operations may include evaluated snapshots, marked in the
generated source.

Output preserves drawing order, named point coordinates, bounded paths, colors,
solid fills, point styles, line styles, axes, and trace samples, using native
Asymptote paths/text. Both export modes preserve LaTeX in labels, including bare
commands such as `\omega` and math delimited within text. Embedded figures use
the host LaTeX preamble's math symbols when it loads `unicode-math`. White label
outlines follow font size in both the preview and LaTeX `contour` output,
independently of unitsize. They can be disabled.
Patterned fills, images, and notes are omitted; typography can differ from Canvas.
Real infinity points export the same paired edge chevrons, labeled as infinity
markers in the generated source. Nonreal geometry is omitted from graphical
exports; project and portable clipboard formats retain its editable source,
inputs, and histories.
See the [user guide](user-guide.md#export-a-figure-for-a-document) for rendering.

## Inversion wizard

Choose an existing center point to open original/inverse panes. Source/tools are
read-only until explicitly closing the wizard; Escape alone does not close it.
Each pane has its own navigation. The radius is selected once. Noncircular conics
and dependents are omitted; the center retains its original name/position.

Both panes have native editable free/constrained inputs. Inverse constrained
points retain their own parameters on image curves, rather than editing preimage
definitions. Drags from either pane update the shared construction; cancellation
restores both input states. Session undo stops at opening, and closing groups
retained changes into one main step. Appearance edits affect both views.

Drawing segments/rays as complete supporting circles changes outlines only,
retaining point constraints/region interiors. **Create inverted project** creates
an independent editable document with native inverse inputs, helper constructions
for dependencies, appearance, restrictions, and tracked history.
