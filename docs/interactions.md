# Interaction reference

[README](../README.md) · [User guide](user-guide.md) · [Tool catalog](tools.md) · [Language reference](language.md)

For everyday controls and workflows, start with the [user guide](user-guide.md).
This reference describes detailed behavior.

- [Editor and construction tools](#editor-and-construction-tools)
- [Configuration wizard](#configuration-wizard)
- [Appearance and labels](#appearance-and-labels)
- [Asymptote wizard](#asymptote-wizard)
- [Object dragging](#object-dragging)
- [Inversion wizard](#inversion-wizard)

## Editor and construction tools

A 50px toolbar spans the editor and canvas, with eleven tool panels. Each panel's main
button activates its remembered tool; its arrow opens the available choices.
Arrow keys, Home/End, and Escape navigate and dismiss open menus. The initial tools
are Move, Point, Line, Perpendicular line, Polygon, Circle: center and point, Conic
through five points, Angle, and Reflect, with triangle centers and Restrictions also
available. Restrictions has its own panel at the right. Move mode is selected initially and
keeps the normal selection, point dragging, and panning behavior. Every construction
tool shows a compact, full-width numbered next-step bar below the toolbar. Only the current
selection prompt or value input is shown. All construction tools remain active after
completion, clearing their inputs for the next object. **Settings → Toolbar → Return
to Move after construction** switches to the Move tool after each completed
construction when enabled; it is off by default.
**Back** appears from step 2 onward and returns to the previous input, removing only
that input's provisional point or name. Earlier inputs and the current view remain.
Escape from a later step resets the same tool to step 1; Escape at step 1 returns
to Move. Ctrl/Command+Z during intermediate steps resets its inputs to step 1
without navigating project history, including when no new points were needed.
At step 1 immediately after completing a construction, Ctrl/Command+Z undoes that
construction while keeping the same tool active. At a fresh step 1, it exits the
tool without undoing a project action. Resetting removes intermediate points and
names. Construction value fields use the same rules; unrelated text fields retain
their native undo behavior. Back sits after the instructions, with dividers after
the tool name and before Back.
The inline **Search tools** field opens matching results below it; Ctrl/Command+K
focuses the field. A vertical divider separates it from image insertion. Selecting
a search result runs that tool once. Escape closes results and retains the query.
Clicks take effect on release; dragging
pans the view without placing points, even with a construction tool selected or
a numeric input open. Within six CSS pixels of a visible curve, that curve gets a thin,
faint hover highlight and the cursor becomes a pointing hand. Clicking appends a
draggable `Point(curve)` at that position. Nearby intersections take priority,
creating `IntersectList(curveA, curveB)[index]` points that follow both curves
and cannot be dragged independently; both curves are highlighted before placement.
Intersections must also be within six CSS pixels of the pointer; nearby parallel
or coincident curves fall back to
single-curve snapping. Segment endpoints and ray origins are included. Hidden curves do not snap.
Away from curves, clicking appends an editable coordinate point using four
significant digits. Curve placements retain full-precision positions and parameters.
Temporary highlights clear when moving away, leaving the canvas, or switching to
pointer mode. Free-point placement keeps the crosshair cursor.
Names use the first unused definition among
`A` through `Z`, then `A_1` through `Z_1`, `A_2` through `Z_2`, and so on. Names on
failed rows are also reserved. Each added point is one undo step. Wheel zoom remains
available in either mode.

Line mode chooses two points and creates an infinite `Line(first, second)`.
It shares point mode's curve/intersection snapping and subtle hover highlights.
Visible existing points take priority and get a point hover highlight; selecting
one reuses its definition. Standalone points receive an uppercase name when reused,
preserving their position, editability, and appearance. Otherwise each completed click
adds a new named point to the editor. After the first choice, a faint dashed line
previews the line through that point and the current snapped mouse position.
The second choice creates the line, and line mode is ready for another pair by default.
The completed line and all points newly created for it remain selected; reused
points are excluded. You can immediately start another construction.
Line names use the first unused definition among `a` through `z`, then `a1` through
`z1`, `a2` through `z2`, and so on, including names reserved by failed rows.

Clicking the first point again, pressing Escape or Backspace, changing toolbar mode,
or clicking the editor cancels the unfinished line and removes its newly added first
point. Reused existing points remain. Cancellation discards the provisional undo
entry, so undo/redo cannot bring back an abandoned point. Undo/redo or source edits
also end the unfinished operation. A completed line and all points newly created
for it share one undo/redo step; reused points remain when the line is undone.
Construction tools retain panning and pointer-centered wheel zoom. Wheel zoom is
suppressed while a construction pointer is held. Panning preserves selected inputs
and provisional points; cancelling a pan restores the view without cancelling the tool.

Polygon mode uses the same point picking, snapping, and hover highlights as line
mode. Each click adds a vertex, immediately creating a named point if needed.
A dashed outline previews the chosen edges and closes through the current snapped
mouse position. Click the initial vertex after choosing at least three vertices
to finish. Earlier vertices other than the initial one may be revisited; clicking
the most recent vertex is ignored. Escape, Backspace, the editor, another toolbar
mode, or starting a rectangle selection cancels the construction and removes all
newly created vertices, leaving existing points intact. Cancellation also discards
the provisional undo entries. Completed polygons select their source row and new
vertices together. A completed polygon and all its newly created vertices share
one undo/redo step; reused vertices remain when the polygon is undone.

Catalog tools infer their input methods from the selected objects. For example,
triangle centers accept either three clicked vertices or an existing triangle,
and directed angles accept points or lines. Value inputs appear one at a time
only after the geometric inputs have been chosen. Variable-length vertex tools
show **Finish** when enough vertices have been selected. Restrict first asks for an
existing movable point (including aliases and curve-constrained points), then shows
**Choose restriction type for P** for the selected name. Types are grouped into
measurements, geometry, and advanced conditions. Coordinate, distance, and angle
comparisons offer `=`, `≠`, `<`, `≤`, `>`, and `≥`, with a number or expression on
the right. Select every object in the condition independently of the point to adjust:
coordinates use a separately selected point, distances use two objects, and angles
use three points (the second is the vertex) or two lines. Geometric predicates also
ask for all their inputs. The point to adjust need not appear directly in the condition;
the bar identifies it separately from the condition's objects. Geometric predicates
offer **Must hold** and **Must not hold**; custom conditions accept the language's
compound conditions. Every restriction requires **Apply restriction**. Type changes
retain the target and clear other inputs. Failed applications preserve the diagram
and keep inputs editable; successful ones confirm **Restriction applied** and form
one undo step. Intersect accepts a click near a crossing and chooses the branch there,
or accepts two curves for the default intersection; it never requires typing an index.

The other tools create the corresponding linked function calls:

| Panel | Additional tools and inputs |
| --- | --- |
| Point | Intersect: click a crossing for one branch, or two curves for all intersections. Midpoint/center: two points, a segment, or a conic. |
| Line | Segment and ray: two points or positions. Fixed-length segment: starting point, then length. |
| Perpendicular | Perpendicular/parallel line: a point and line in either order. Perpendicular bisector: two points or one segment. Angle bisector: three points. Tangents: point and conic in either order, or two conics. Polar/pole: point or line, then conic. |
| Circle | Center then circumference point; center then numeric radius; or three circumference points. |
| Conic | Five points (default); ellipse or hyperbola: two foci then a point on the curve; parabola: focus then directrix line, ray, or segment. |
| Angle | Angle (default): three points (vertex second), or two lines. Distance: point and geometric path in either order, or two infinite lines; displays the value in the editor and near the measured gap midpoint. |
| Reflect | Object, then mirror point or line. Foot: point, then line. |

Tools reuse visible eligible objects and can create points at empty positions when
point input is accepted. Perpendicular and parallel lines preview after selecting
the input line first. Circle previews follow the mouse after a center selection,
or after two circumference points for the three-point tool. Segment and ray previews
show their proper extents. Perpendicular bisectors preview after one point; ellipses
and hyperbolas preview after both foci; five-point conics preview after four points.
Previews use the current snapped mouse position when it would complete a valid
construction. They include computed points, angles, arcs, regions, triangle centers,
and transformations as well as lines and conics. Every remaining input method must
require a point next: a step that also allows a line, conic, region, or other object
shows no hover preview, even if the cursor is on a point. Entered numeric values
also preview fully specified results before committing. Invalid temporary results
disappear and recover as the pointer or value changes. Evaluation is isolated from
source, saved inputs, selection, undo history, and intersection/tangent branch tracking.
List-producing tools add named extractions so every result
is displayed. Completed constructions and newly created inputs share one undo step.
Tangent tools instead create separate one-based `Tangent(a,b,i)` calls for every
result, including common tangents. Internal and external circle tangents use their
corresponding indexed selectors. Tangent List, Internal Tangent List, and External
Tangent List do not appear in tool menus or search.

Distance labels use the same outlined 14px text as angle labels, centered just above
the measured gap's midpoint. They show two decimal places for ordinary distances
and compact notation for very small or large values. Parallel lines use a gap near
the world origin; intersecting lines place the zero-distance label at their intersection.
Distance rows have visibility, caption, and color controls in the editor gutter.
The numeric result remains available to dependent expressions.

Radius and length tools show a focused input in the construction bar after the
starting point or center is selected. Radius accepts finite nonnegative numbers; length must be
positive. Radius edits preview the circle live. Create commits the construction;
Cancel or Escape removes provisional inputs. Mode changes, source edits, undo, and
disposal also close the input. Panning and idle wheel zoom remain available while it is open.
Fixed-length segments define their second endpoint as `Point(Circle(A, length))`,
initially to the right of `A`; dragging it changes direction while retaining length.

For a triangle, each side uses the lowercase name of its opposite vertex and the
region uses `t`; occupied or reserved names gain numeric suffixes. For example,
vertices `A,B,C` create `c,a,b,t=Polygon(A,B,C)`, while `D,E,F` create
`f,d,e,t=Polygon(D,E,F)`: `d` is `EF`, `e` is `FD`, and `f` is `DE`.
Other polygons use the first unused lowercase name for the region, followed by
`1,2,...` for the sides, skipping occupied
names: `a1,a2,a3,a4,a=Polygon(A,B,C,D)`. Region names continue with `a1,b1,...` if
all single letters are occupied.

Toolbar icons are by Markus Hohenwarter and Michael Borcherds, distributed under
[CC BY-SA 3.0](https://creativecommons.org/licenses/by-sa/3.0/). The original
[GeoGebra toolbar icons](https://commons.wikimedia.org/wiki/Category:GeoGebra_icons)
are bundled unchanged; source and license details are in
[icon credits](../public/icons/CREDITS.txt). Foot temporarily uses the point icon.

The panel has an unwrapped text area inside a horizontal and vertical scroll viewport.
Drag its right edge to resize it. Focus that edge and use Left/Right arrows, Home,
or End to resize with the keyboard. The canvas follows the panel width.
Ctrl/Cmd+Z undoes continuous typing or repeated Backspace/Delete as a chunk;
Ctrl/Cmd+Shift+Z or Ctrl+Y redoes the same chunk. Adjacent edits of the same kind
join when less than 500 ms apart. Pausing, moving the caret, selecting text,
clicking in the textbox, or leaving it starts a new chunk. Newlines, pastes,
selection replacements, function completions, and comment toggles are separate
steps; one input-method composition is one step. Text and canvas actions share
the same history, including full-precision point positions and appearance.
Rows with missing closing parentheses or square brackets evaluate provisionally when
appending the missing brackets makes the row valid. The brackets appear faintly in
gray and remain outside the editable source until Enter is pressed at the end of
that row. Enter inserts the brackets and a newline in one undo step. Selections,
mid-line Enter, unfinished operands, value errors, and extra or mismatched closing
brackets keep normal text editing behavior. Brackets inside quoted strings are ignored.

An invisible sizing mirror follows source text, including trailing empty rows,
without changing the editable source. It adds room for the widest
annotation plus an 8-pixel gap and 24 pixels of extra horizontal scrolling space.
Cursor navigation and typing use the full text viewport, with 24 pixels of room
beyond the caret.
Line numbers and right-aligned result tags stay aligned during scrolling.
Circles to the left of line numbers toggle each row's curve or point visibility.
Filled circles indicate visible geometry; empty circles indicate hidden geometry.
Hidden geometry remains available to dependent expressions and is excluded from
canvas picking. Aliases have independent visibility. Visibility follows the name and surviving-line appearance caches described below,
including through temporary dependency errors.
The text area fills the panel beside the line numbers; tags follow source text
without reserving a column. Tags use their full content width without a maximum.
Each tag stays at least 8 pixels after its line's last character and never moves
left of its right-aligned position. Long lines or wide tags push tags beyond the
viewport's right edge; the horizontal scroll range includes every complete tag
plus 24 pixels of extra space. Tags never cover source text or expand on hover.
Annotation rows are clipped to the text viewport, and source text remains visible
across its full width. Right-aligned tags sit 7 pixels from the viewport edge.
Source text and suggested closing brackets fade through the final 24 pixels of
the text viewport. Tags that extend beyond the viewport use the same fade, while
fully right-aligned tags remain opaque. Wheel and trackpad scrolling continue
to control the editor while the pointer is over a tag.
Result tags use at most six significant digits and two decimal places. Values
between -1 and 1 keep two significant digits after leading fractional zeros
(for example, `0.001234` becomes `0.0012`). Scientific notation is used below
`1e-4` or at/above `1e6`, with at most two decimal places in the mantissa.
Calculations retain full precision. Standalone arithmetic
such as `2+3` also shows its result.
Points and curves that depend on earlier rows also show their evaluated values,
including aliases and references inside graph strings. Points use `(x,y)`, lines
use `ax+by=c`, circles use `(x-h)^2+(y-k)^2=r^2`, and other conics use expanded
quadratic equations. Their numbers use the same rounding policy; hover a
tag for the full value. Tags update
when dependent points are dragged and disappear when their row has an error.

Syntax error line numbers turn red; value error line numbers turn yellow.
Syntax errors include malformed source or graph equations, reserved definitions,
and duplicate definitions. Value errors include undefined or failed variables,
invalid argument values/types/counts, unsupported operations, and undefined arithmetic.
Diagnostics retain their `syntax` or `value` kind through prepared programs and
reevaluation; tooltips and screen-reader summaries name the kind. Hover or focus an
error number to see the error; Escape dismisses the tooltip. Errors also have an accessible screen-reader
summary. The bottom bar shows the active cursor row and column, starting at 1.
The tab at the panel edge hides or restores the editor without clearing the
program or its graphs. Canvas resizing follows the panel size automatically.

Click near a graph on the canvas to highlight its source line in the editor.
Each click picks at most one visible object. Points take priority over curves,
and curves take priority over polygonal regions. Draggable points take priority over
fixed points. Otherwise, the last defined object within tolerance wins within each
layer, including aliases. A curve inside a filled polygon
therefore captures the click; clicking the surrounding interior selects the polygon.
In Move mode, hollow polygon interiors pass clicks through, while their perimeters
remain selectable. Construction tools that accept polygons can select their interiors
even with no fill or zero opacity. **Midpoint or center** constructs the polygon's
area centroid, which is its center for a regular polygon.
A plain click replaces the previous selection; clicking empty space clears it.
Shift-, Ctrl-, or Cmd-click toggles the picked object in the current selection.
Ctrl+A or Cmd+A selects all visible objects, including sliders and objects outside
the current view, unless the editor textbox is focused. Only that textbox keeps
normal text selection; the toolbar and all other controls select objects.
Hidden objects and non-geometry results are excluded.
Hold the right mouse button and drag in either direction to select points whose
centers are inside the rectangle, curves whose paths touch or cross it, and
polygons or regions whose filled areas overlap it. This includes objects entirely
enclosed by the rectangle and polygons enclosing it. Hidden objects are excluded.
Hold Shift/Ctrl/Cmd while starting the rectangle to add its objects to the selection.
Escape, pointer cancellation, or capture loss abandons the rectangle without
changing the previous selection.

While multiple source rows are selected, dragging a selected free point or movable
shape translates the selection's free points together. Shared vertices and aliases
move their original definition only once. Construction and slider gestures are
disabled during multi-selection. Dragging empty canvas space still pans the view,
and pointer-centered zoom remains available. An empty canvas click clears the
selection; choosing another toolbar mode also exits multi-selection.

Click a line number or its gutter background to select that source row.
Ctrl/Cmd-click toggles individual rows. Shift-click selects the inclusive range
from the last ordinary or Ctrl/Cmd-clicked row; a first Shift-click establishes
the anchor, and repeated Shift-clicks keep that anchor. Ranges include numeric,
blank, and error rows, hidden objects, and sliders. Source edits, cleared selections,
and canvas selection reset the gutter anchor. Canvas Shift-click retains its
individual-object toggle behavior. Clicking in the textbox clears both single and
multiple source-row selections. Circle controls and the attribute popup
preserve the selected objects.
Selected points have a filled semi-transparent circular glow; selected curves have
a matching glow along their paths. With one movable point selected and the canvas
focused, arrow keys move it about 10 CSS pixels per press; Shift reduces the step
to 1 CSS pixel. Aliases move their original definition, and constrained points keep
their constraints. Each step supports undo/redo. Delete or Backspace
removes the selected objects' source rows as one undo step. Dependent rows remain
and show errors when their definitions are removed. Deleting an alias removes only
its own row. These keys retain normal text editing behavior in the editor.
Picking uses a six-CSS-pixel tolerance
at every zoom level and display density. Highlights follow editor scrolling;
the selected row is scrolled into view when needed. Text edits clear highlights.

Editing just the name of a single-name definition updates references throughout
the source, including aliases, coordinate access, graph equations, and quoted
restrictions. Reference updates stay in the same undo chunk as the edit. Deleting
the name and typing a replacement also works. Whole-line replacements and edits
that also change the defining expression remain ordinary text edits. Duplicate or
reserved names, or names already referenced elsewhere, leave references unchanged
until an available name is entered. Rows with invalid characters or malformed
strings are left unchanged.

## Configuration wizard

The **Configuration wizard** toolbar button opens a sidebar on the right. Enter
one condition per line, then select **Find configurations**. Equality conditions
require `==`, as in `AB == 6`. Conditions can refer to any
existing document definition and accept comparisons, `&&`, and the same
`IsCollinear`, `IsCyclic`, `IsOn`, `IsConcurrent`, `IsParallel`, and `IsTangent` predicates as `Restrict`.
Angles use the normal degree measures of `Angle` and `DirectedAngle`.

The search moves original free-point definitions and curve-constrained point
parameters together; aliases share their original input. Calculated and extracted
points continue to follow their definitions. Sliders keep their current values.
All editable point definitions can vary, including free points not mentioned in
the conditions. Existing `Restrict` calls are solved jointly with the wizard's
conditions and must also remain satisfied. Once a solution is found, the search
explores its remaining freedoms and corrects nearby candidates back onto the
conditions, helping fill the result list for continuous families.

The **Count as distinct** checkboxes independently control rotations, reflections,
and translations. All three start unchecked. Rotation compares the direction of
the first distinct pair of participating points; reflection compares handedness
relative to that directed pair. Translation compares the participating points'
centroid. Lengths and point identities always remain significant.

When translations are indistinguishable, results translate the actual point
coordinates so the diagram's centroid is near `(0,0)`. This includes curve-constrained
and calculated points through their dependencies. Fixed geometry and coordinate
conditions take priority: centering is applied only when it preserves the full
diagram and every condition, using a single-axis shift when possible. Checking
Translations preserves the solved world position. Changing any checkbox cancels
a running search and clears its old candidates.

Up to twenty distinct configurations appear as buttons. When the cap is reached,
the status shows **≥ 20 configurations found**. Select a button
to display that candidate and fit its points to the canvas with padding. Switching
between results adjusts zoom in either direction to suit each diagram. Each selection is
one undo step, including the viewport and full-precision point state, and saves
normally. Literal coordinates display four significant digits while retaining
their solved precision internally. Ordinary dragging resumes four-significant-digit
literal coordinates. Conditions and the result list belong to the current session;
editing the document, dragging, or navigating history clears stale candidates.
Closing the sidebar keeps any configuration already selected.

Searching leaves the document unchanged and yields periodically to keep the UI
responsive. A progress bar follows the trial and restart budgets and reaches 100%
after the results are verified; it measures search work rather than remaining time.
**Stop search**, closing the sidebar, or editing its conditions cancels the pending
search and clears the bar. Invalid conditions report their line number in the
sidebar. Completed searches without a candidate show **No configurations found.**

This is a bounded numerical feasibility search, not a proof of existence or
nonexistence. It interleaves dispersed deterministic starting positions with
continuation from feasible configurations and damped least-squares correction,
with up to 64 starts, 90 iterations per start, and 18,000
optimization evaluations. Each candidate is checked again with the ordinary
condition tolerance of `2e-8`. `<` and `>` are inclusive, as in `Restrict`.
Narrow feasible regions, singularities, disconnected branches, or distant solutions
can be missed. Pairwise distances between participating points identify congruent
solutions within numerical tolerance, with centroid, orientation, and handedness
included according to the checkboxes. The displayed construction and its fixed,
calculated, and free points enter this comparison, including unmentioned points.
These are numerical samples of a family; twenty results are not guaranteed, and
solutions are not sampled uniformly.

## Appearance and labels

Point, slider, and angle labels are visible by default. Assigned points display their
variable names, including aliases. Curve labels start hidden and can be enabled
in the appearance popup. Their default label text remains filled in while the
label checkbox is off. Automatic visibility follows the current object type,
including temporary point aliases while typing a curve; explicit checkbox changes
persist with the other attributes. Labels use a fixed screen font size and a thin
white outline. Angle and distance captions show only their numeric value by default;
custom caption text adds a prefix. Angle labels sit along the angle bisector just beyond
the marker, using a fixed degree field and baseline so changing digits do not shift their
placement. Canvas degree values round to whole degrees with a stable right alignment;
editor annotations retain their usual precision. Labels clear the marker stroke by
2 CSS pixels. Small acute markers increase smoothly from a 14 CSS pixel radius at
90° to at most 34 pixels near zero. Right and larger angles stay at 14 pixels;
right angles use a square with its outer corner at that radius.
The sector or square starts with a solid fill at 20% opacity. The **Angle** selector in
the appearance popup switches between **Smaller angle** and **Counterclockwise angle**,
which can display a reflex sector with an arrowhead. The canvas label follows the
displayed sector; editor annotations and rotation use the angle's canonical numeric
value. Angle labels and annotations show degrees without modulo notation.

Labels use fixed offsets from their attachment points. Automatic positioning and
its appearance selector are currently disabled, including for saved workspaces
that previously selected it. Point labels sit above and to the right with a default
4 CSS pixel offset; segment labels sit above their visible midpoint.
Infinite line labels default to **Screen edge**, near a visible end and inset from
the canvas edge. Their attribute panel also offers **Fixed on line**, which retains
a construction parameter through panning, zooming, resizing, and line changes.
Choosing it captures the current label attachment. Dragging an infinite line label
automatically selects **Fixed on line**; choosing **Screen edge** restores the
default edge placement. Conic labels use fixed world-space anchors: circles use 45° from
their center, ellipses use 45° in their canonical axes, and parabolas/hyperbolas use
a consistent vertex. Degenerate conics use a fixed point on their real geometry;
empty conics have no label. Panning, zooming, and resizing preserve the anchor.
The label disappears when its anchor is offscreen, even if part of the curve is
visible, and returns at the same point when it comes back into view. Standalone points and curves have empty
labels by default; custom labels are supported. Hiding an object also hides its label.

With an object selected, drag its label to reposition it without moving the geometry
or panning. The attachment is invisible; the label's text origin stays within
120 CSS pixels of it, independent of zoom or display density. For infinite lines,
dragging projects a new attachment anywhere along the entire line, with only the
perpendicular distance limited to 120 CSS pixels.
Curve attachments retain their construction parameter as the curve changes; panning,
zooming, and resizing keep that attachment fixed on the curve. The label offset uses
CSS pixels. Labels in a selection move individually, including polygon side labels,
angle and distance captions, and slider labels. Unselected labels do not intercept
gestures. Each completed label drag is one undo step and saves with the object's
appearance. Cancellation or loss of pointer capture restores the previous placement.

Right-click an object on the canvas and choose **Rename…** to enter its new name.
The small popup shows **Update label** checked only when its label differs from
its variable name. Uncheck it to keep that label. Matching labels update automatically. Renaming
updates dependent references and preserves geometry and appearance. The name and
label change together in one undo step. Enter submits; Escape or Cancel dismisses
the popup without changes. Invalid, reserved, or occupied names show an error.

Short-click an object's editor circle to show/hide it. Hold it for 500 ms to open
its appearance popup; right-click or Shift+F10 also opens it. Right-click anywhere
in that row's left gutter, including the line number or the space around its circle,
to open the same popup. The popup shows the
object type and variable name, with an unlabeled **Show object** checkbox at the
top right (checked means visible). Hidden objects disable the remaining controls.
Opening the panel of an already selected object preserves the selection. The panel
shows controls shared by every selected object first, followed by sections for
each object type's remaining controls. A dimension supported by some selected
types appears separately in each applicable section, and changes there affect
only selected objects of that type. Point diameter affects points and slider handles; curve width
affects curves, polygons, sliders, and angles; opacity affects regions, polygons,
conics, and angle sectors. Color, visibility, and label visibility changes apply across
the selection. Label text can only be edited with a single object selected;
multiple selections keep their individual captions. Other applicable controls,
including line extent and label position, remain available for same-type selections.
Each property edit is one undo step for the affected objects and leaves other
properties unchanged. Opening an unselected object's
panel selects that object instead. A group with some visible objects remains
editable; hiding all selected objects disables the remaining controls until shown.
Choose from seven colors or expand the **Custom color** menu. That menu contains
the color picker and the twelve most recently used colors, saved with the project.
Recent swatches stay inside the menu in both appearance panels.
Set fill opacity (0–100%), curve width (1–16 CSS pixels), or point diameter
(2–40 CSS pixels), and toggle or edit the label. Point and slider labels start enabled;
disabling a label disables its text field. Custom label text replaces the automatic label,
including slider value labels. For angles and distances, empty or whitespace-only
text keeps the label enabled and displays only the numeric value. Other objects
restore their automatic label when the text is cleared; the entry shows that default
when it loses focus. Sliders have both
thickness and size controls. Defaults are black, region color **No fill** with 20%
opacity ready when enabled, 2-pixel curves, 8-pixel points, and 14-pixel slider selectors.
Angle sectors start shaded with a solid fill at 20% opacity.
Numeric fields preview valid values as you type, without requiring Enter.
Incomplete or out-of-range entries remain editable and revert to the last valid
value when you leave the field. Changes do not alter mathematical values or source.
Escape or clicking outside dismisses the popup; its position and size
are clamped to the page.

For polygons and conics, thickness and line style come before the fill controls.
**Region color** is first in the fill section. It offers the same preset and custom
colors as the boundary, plus a crossed-out icon for **No fill** and a **Use boundary
color** option. **No fill** is the default and disables the remaining region settings.
**Use boundary color** keeps the fill linked to later changes in the boundary color.
Choosing a preset or custom color sets an independent fill color.
**Line style** selects solid, dotted, or dashed curves, including polygon edges
and angle markers. Dash spacing stays in CSS pixels through zoom and high-DPI
rendering; gaps remain selectable. **Fill style** selects **Solid**, **Striped**,
**Dotted**, or **Crosshatched** for regions, polygons, conics, and angle sectors.
Choosing a region color enables shading at the stored opacity, initially 20%.
Turning fills off and back on preserves opacity and pattern. Standalone regions
retain a visible boundary when unshaded.
Conic fills cover circle/ellipse interiors, the focus side of a parabola, and both
focus-containing lobes of a hyperbola. Circular arcs and degenerate or empty conics
have no focus-side fill. Fills draw behind curves and points; shaded conic interiors
can also be selected.

Clicking a visible point label selects that point before testing the geometry
behind the text. Modifier clicks toggle the labeled point; clicking a selected
label preserves its group. Label dragging still requires the object to be selected.

Right-click the canvas for **Paste**. A selection also exposes **Cut**, **Copy**,
color, object visibility, label visibility, and **More attributes…** to open the full
panel at the cursor. Right-clicking a selected object preserves the group; clicking
another object selects it. Right-clicking empty space preserves an existing selection.
Shift+F10 or the context-menu key opens the menu from the focused canvas. Escape,
outside clicks, scrolling, and resizing dismiss it. Right-button dragging still
selects a rectangle without opening the menu.

With the canvas focused, Ctrl+C, Ctrl+X, and Ctrl+V copy, cut, and paste selected
objects; standard macOS Command shortcuts also work. Text inputs keep their native
clipboard behavior. Copies contain the selected source rows and required definitions,
including attached restrictions, stored point/slider inputs, appearance, and tracked
intersection/tangent branches. Pasting appends an independent construction at the
same position and selects its copied roots. Name collisions become `A_{1}`, `A_{2}`,
and so on, with references updated together, including graph strings and polygon
outputs. Each cut or paste is one undo step. Plain geometry source can also be
pasted from other applications. Browser clipboard access is used by menu actions;
if access is unavailable, use the keyboard shortcut shown by the menu.

Canvas labels support braced subscripts and superscripts, such as `A_{52}^2` or
`A^{2}_{52}`, in both automatic names and custom text. Opposite scripts sit above
and below each other beside the base letter. Single-character scripts can omit
braces when followed by another script, punctuation, whitespace, or the end of
the label, as in `A_1^2`. Use braces for longer script text. Incomplete script
markers remain visible while editing. Formatting also applies to angle, distance,
and slider captions, and the full formatted label can be dragged. Custom labels
also render LaTeX, including `$\frac{a}{b}$`, `$\sqrt{x}$`, and bare expressions
such as `\alpha_1`. Delimited math can be mixed with plain text; invalid math
remains visible as literal text.

Infinite lines also have a compact **Extent** dropdown: **Entire screen** (default),
**Between points**, or **Outermost points**. Between points reveals two endpoint
selectors; choices include defining points, constrained points, projections, and
extracted intersections whose constructions establish that they lie on this line.
Anonymous points are identified by source row. Accidental coordinate overlap does
not qualify. Outermost points spans the geometric extremes of all eligible points,
including hidden ones, and updates as they move. The bounded line is hidden until
two eligible endpoints are available; missing selected endpoints retain their
settings for recovery. Drawing, labels, picking, box selection, and snapping use
the displayed extent; calculations and constrained points still use the full line.
Multiple selected lines share extent and label-position modes. Between points shows
separate endpoint selectors for each line, and mode changes retain each line's
endpoint choices. In mixed selections these controls appear in the Line section;
segments and rays retain their mathematical bounds. Each shared change is one
undo step and supports local saving like other appearance settings.

Attributes resolve by remembered variable name first, then surviving line history,
then defaults. Renames, temporarily invalid source, and non-geometry values preserve
the line fallback. Line history follows surviving text through insertions/deletions.
Clearing, deleting, or fully replacing a definition clears its appearance history,
including its remembered name. Defining that name again starts with default
attributes. Editor replacement ranges distinguish full replacements from partial
edits and renames. Undo restores the deleted definition and its attributes. Both
caches refresh when an object is resolved or its attributes change. Aliases have
independent attributes. The separate `Point()` position cache still survives deletion.

Only applicable dimensions are used: points have size, curves have thickness,
regions have opacity, polygons and angles have thickness and opacity, and sliders
have both size and thickness. Editing a point definition into a curve carries its
color, visibility, and label settings into the curve, whose thickness starts at
the default if none was saved. Previously saved dimensions and opacity remain
available if the surviving definition returns to a compatible object type. The
editor circle matches the object's color, including its outline when hidden. Attribute edits, including visibility toggles, are undo/redo steps
alongside source edits and drags; snapshots restore both appearance caches.

## Asymptote wizard

**Wizards → Asymptote wizard** opens a right sidebar to export the current drawing as
self-contained `.asy` source. Set `unitsize` in centimeters per world unit,
all label sizes in points, or individual label sizes. The first opening centers
a 14×10cm clipping frame on the page and fits the visible construction inside it.
Choose automatic label placement or retain current placements. The marked
canvas preview is temporary; closing the sidebar restores normal appearance
without changing saved attributes. Dragging preview points updates the main
construction and persists after closing. While open, Ctrl/Command+Z and redo
use a separate history for point drags and document edits, stopping at the
opening state. Closing forgets that history and groups its retained document
changes into one main-editor undo step.
In **Appearance**, choose an **Asymptote style** to apply image width, height, and
export typography. Width and height support independent physical units; applying
a preset retains the wizard’s `unitsize`, diagram center, and temporary Canvas appearance. The built-in **Default** uses
8pt labels. Create or clone export presets and choose the default for new wizard
sessions in **Settings → Asymptote styles**, using the same list, live preview, and
editor layout as Canvas styles. Both libraries allow deleting custom presets; saved
drawings retain their styling. Canvas default presets do not select
export presets. Choose **Temporary canvas appearance** to override object styling
for this preview and export while retaining dotted and dashed strokes and export
font settings. Closing restores project styling. The `unitsize` field is also in
**Appearance**.
**Point diameter** and **Curve width** select export-only dimensions. Unit selectors
support percentages of each object's current default, app pixels (0.75bp), TeX
points (`pt`, 72.27 per inch), PostScript points (`bp`, 72 per inch), picas (`pc`),
`mm`, `cm`, and inches. Switching units converts the current size using the chosen
appearance's default. Absolute sizes apply uniformly; percentages preserve the
relative sizes of customized objects. Printed dimensions remain independent of
canvas zoom and `unitsize`; the preview uses the same conversion.
Drag any preview label directly to adjust its export position. These label edits
stay separate from the normal drawing and are remembered for surviving objects
when the wizard reopens, including with automatic placement on.
The preview uses portrait 8.5×11-inch paper with faint 10pt Computer Modern
lorem ipsum wrapped to one-inch margins. Scroll inside the clipping box to change
`unitsize`, scaling the diagram inside a fixed frame while keeping printed dot,
stroke, and label sizes fixed. Drag empty space inside to pan the diagram without
moving the frame or changing construction coordinates.
Drag or scroll outside the box to pan or zoom the whole paper without changing
export settings. Resize the clipping box with its square handles, or expand
**Clipping box** to edit its four paper coordinates in centimeters (shown to four
significant digits). Resizing keeps the same diagram center at the new frame
center. Drag other parts of its border to move the whole diagram on the paper
without changing world coordinates. The dimmed area, paper, and sample text are
excluded from the export. **Fit all** and view rotation controls are hidden here.

Export **Axes** are off on first opening and independent of the normal canvas
axes. The checkbox and canvas **Axes** button toggle the same clipped preview. Expand **Axes options**
to choose coordinate-system scale (100% by default), gridlines, tick marks and
numbers, horizontal/vertical tick spacing, plain/dashed/arrow styles, axis labels, label point sizes, and the origin. Labels
support TeX and use Computer Modern in the preview. Drag a horizontal axis up/down,
a vertical axis left/right, or their intersection to move both; the grid follows
the origin. Closing restores the normal canvas axes state. Preferences, temporary
appearance, size units, label placements, diagram/frame positions, and paper
navigation are saved with the project and restored on reopening or refresh.

Source uses named `pair` variables, native `dot`, `draw`, `circle`, `arc`, and
compact `dot("$A$", A, …*dir(…), pen)` calls combining point markers and labels.
Direction and spacing approximate the preview, including dragged labels;
hollow dots use `Fill(white)` and blended markers retain their labels.
The most common point fill is set once with `dotfilltype`; exceptions specify it locally.
Colors are named at the start, coordinates use five significant digits, and
paths are inline except for angle markers. Adjacent fills and strokes use `filldraw()` when drawing order
permits. General conics use compact analytic paths, with short
parametric functions for hyperbola branches. Points retain world coordinates,
shapes reuse their named vertices, and drawing order is preserved. The exported
figure clips geometry and labels to the chosen box without exporting its border
or a background rectangle. Solid fills, colors, line styles, axes, and trace samples are included.
Solid, hollow, and blended point markers retain their canvas styles and sizes
in native output, including hollow white centers and retained traces.
**White label outlines** is on by default and uses the LaTeX `contour` package;
turn it off for plain TeX labels. **Hide shaded backgrounds** temporarily removes
all region, conic, angle, and retained-trace fills from the preview and export.
Striped, dotted, and crosshatched fills are omitted in both the preview and
export for now. Native TeX typography can differ slightly from canvas labels;
glyph outlines and pixel masks are not exported.
Render a downloaded file with `asy -f pdf diagram.asy`.

## Object dragging

Free points can be dragged anywhere. They are defined by `Point()` or a coordinate
pair of numeric literals, such as `A=(3,4)`, `(-3,+4)`, or standalone `Point()`.
Parentheses and unary signs are allowed in literal coordinates. Expressions such
as `A=(a,b)` or `A=(1+2,4)` produce fixed points and cannot be dragged. Dragging
an alias, such as `B=A`, moves the original free point. Dependent points, numeric
results, and curves update immediately, including value errors and recovery.

Lines, rays, and segments defined by two free points, and polygons and regions whose
vertices are all free points, can be dragged as a whole. Drag an edge or a filled
interior to translate every defining vertex, including hidden vertices. Point and
shape aliases preserve this behavior; aliases of polygon edges or its region move
the whole polygon. Inline points and calculated or constrained vertices do not
make a shape movable.

Point/vector arithmetic and `Rotate`/`Translate` outputs are fixed, including
aliases. Move their original free inputs or degree sliders to update them.
Points placed with `Point(transformedCurve)` remain draggable along that curve.

When a movable object is part of the current selection, dragging it moves all free
points belonging to the selection's movable objects. Grabbing any free vertex of
a selected shape also moves the group, even if that vertex is not itself selected.
Selecting a polygon together with some of its vertices therefore moves every
vertex once. Fixed selected objects keep their definitions, while dependent objects
follow their inputs. Constrained points follow any moved supporting curves without
changing their saved parameters; constrained points are not independently translated
as part of a group. Dragging an unrelated object selects and moves that object.

`Point(curve)` points and their aliases can also be dragged. They move to the
closest point on the entire curve to the mouse, including segment endpoints and ray origins.
Placement stores a curve parameter internally, without rewriting source. Changing
the curve reevaluates that parameter instead of projecting the previous position:

- Circles keep their absolute angle from the positive world x axis as their center
  and radius change. A zero radius retains the angle; a new collapsed circle starts
  with angle zero.
- `Line(A,B)`, `Ray(A,B)`, and `Segment(A,B)` keep `P=A+t(B-A)`, preserving the directed ratio
  along the defining endpoints. Segment parameters are limited to `[0,1]`; ray parameters to `[0,Infinity)`.
- Parallel, perpendicular, and bisector constructions keep their explicit anchor
  and direction parameters, so points follow their defining construction even if
  an anchor moves along an unchanged Cartesian line.
- Implicit lines use distance along a deterministic unit tangent. Proper conics
  keep a focus-based angle in canonical axes, shared across ellipses, parabolas,
  and hyperbolas. Degenerate line pairs keep a component and a coordinate along it.

Parameters change when the point is dragged, and remain fixed while its curve
changes, unless `Restrict(P, condition)` adjusts the point to satisfy a restriction.
Returning an unrestricted curve to its original form restores the same point position.
Implicit conic axes can switch at symmetric shapes or family changes, so motion
through those transitions can jump. Parameters for previously encountered curve
families are retained until the point is dragged again; all proper conics share
one angular family. Invalid or empty curves
report row-local errors without clearing saved state, and collapsed circles keep
their argument even when dragged while collapsed.

Coordinates and parameters use the same full-precision name/line caches, deletion
and rename rules, snapshots, and rollback as `Point()`. Switching temporarily to
`Point()` preserves parameters; dragging it freely resets them. Nested or
list-extracted points remain fixed. Projection and parameterization use
floating-point calculations; extreme scales and nearly degenerate curves are
subject to numerical precision limits.

Literal points and `Point()` inputs can be locked in attributes or the canvas
menu. A lock belongs to the original definition, so aliases share it. Locked
points are picked as fixed points and do not pan the canvas when dragged. Group
moves exclude them; a shape with a locked vertex cannot translate as a whole.
Restrictions, idle recovery, and configuration searches keep their coordinates
fixed. An incompatible restriction reports an error while leaving the locked
point available to unlock. Locks survive undo/redo, renaming, row edits, and saved
projects; manually changing the definition's coordinates still moves the anchor.

`Restrict(P, condition)` keeps the original editable point and its aliases
draggable among discovered valid positions. On a supporting curve, inequalities
permit continuous motion inside their valid intervals; equality conditions
generally snap between solutions. A free `Point()` or literal point can instead
move along an equality locus or within an inequality region. Multiple restrictions
are enforced together. Free-point projection uses bounded local steps with no
plane scan.
The nearest discovered valid solution wins during point dragging, retaining the
current solution on ties. Other input drags first refine the current solution in
a local neighborhood; a broader search is used when that correction fails.
The restriction and all dependent geometry update in the same frame.
Restriction-driven parameter changes use the existing undo, cancellation, and
workspace caches. Restricted-point dragging retries shorter pointer steps when
a trial breaks previously working restrictions. Coincidence and zero-radius circles
are permitted when the written restrictions and their constructions allow them;
there is no additional minimum separation or radius imposed by dragging.
If no step succeeds, dragging retains the last valid configuration. Single-point restriction snaps to vertices remain
available. Source edits and other input moves can still produce restriction errors
and hide the point until a valid position is found. Live coupled corrections
follow the current configuration within a small trial budget. When coupled motion
stalls, an occasional bounded restart from the gesture's saved valid configuration
can recover movement away from a nearly singular position. The local solution is
retained if the restart cannot improve the fit to the pointer. See the
[condition reference](language.md#restrictions-and-conditions) for supported tests
and numerical limitations.

Deleting a selected restricted point removes its original definition, point aliases,
and all attached `Restrict` rows together in one undo step. Editing the source
or selecting a restriction's source row can remove that call alone. `Restrict`
has no assignable value, separate point, or appearance controls. Its result tag
shows a satisfaction percentage, with zero at the accepted error boundary and
100 only for exact residuals. Idle recovery can apply a missed solution after
interaction settles, updating the current undo step.

Dragging a literal point rewrites its defining coordinates in the editor and
updates its parsed representation without reparsing. Written coordinates use four
significant digits, and the evaluated coordinates use exactly those written values.
Restricted literals display four significant digits too, retaining their exact
solved positions internally so rounding does not move them off their locus.
Edits, undo, and refresh preserve that internal precision; explicit coordinate
edits take precedence. They and other constrained points are excluded
from independent group translation; moving their inputs still updates them.
Both textbox rounding policies are centralized in `src/utils/rounding.ts`.
This keeps literal positions and their dependents consistent through unrelated text
edits, undo, and redo. Unrestricted manually typed literals retain their entered
precision until dragged. Dragging `Point()` keeps
the source unchanged and stores coordinates internally at full precision. Named `Point()` positions
are cached by name in the workspace: deleting `A=Point()` and later recreating
it anywhere restores its position, even if `A` temporarily had another value.
Each line also remembers its most recent `Point()` position, including through
renaming, partial edits, and temporary invalid syntax or non-point expressions.
A remembered name takes priority; otherwise `Point()` uses the line's remembered
position, or the origin if neither exists. This also applies to anonymous points.
Deleting all non-whitespace content or fully replacing the line clears its line
history, but leaves named positions cached. Line history follows surviving text
when lines above it are inserted or deleted. Editor replacement ranges distinguish
renaming from full replacement, even when both edits leave a `Point()` suffix.
Identical rows can be ambiguous for edits without a replacement range. The workspace
saves automatically in browser local storage, restoring code, internal positions and
parameters, branch history, appearance, sliders, and the pan/zoom view after reload.
Selection resets; a bounded recent undo/redo history is restored. Source text alone
does not capture `Point()` positions.

Free-point and whole-object dragging preserve the initial grab offset;
constrained-point dragging projects the mouse position directly. Neither pans the viewport.
Dragging a fixed point leaves it fixed; dragging empty space or an immovable curve pans.
Wheel zoom is suppressed while a pointer is held on a point or movable object. Pointer cancellation
or loss of capture rolls back every point in an object/group drag. Text edits cancel an active gesture
before accepting the edited source. Ctrl/Cmd+Z undoes a completed drag as one step for the whole group;
Ctrl/Cmd+Shift+Z or Ctrl+Y redoes it. A completed canvas pan is one step;
wheel zoom events within a 250ms burst share one step. An immediate undo flushes
that burst. Cancelled pans roll back without adding a step. View changes retain
the current construction preview, and completing its geometry remains one separate
undo step. Undo restores the viewport center and scale alongside source and inputs.

The bottom-right Axes button toggles axes, tick marks, and coordinate labels. It
preserves the geometry, supports undo/redo, and persists across refreshes.

Up to 20 recent undo/redo operations are saved, including view and axes changes.
Restoring an older workspace starts a fresh history. If the saved history is damaged,
the current workspace still restores; storage quota failures retry with fewer snapshots.
History includes text edits and internal point positions. Selection and visibility are preserved during dragging.

Rotation, translation, and inversion are described in the
[tool catalog](tools.md#transformations-vectors-and-ratios) and language reference.

## Inversion wizard

Click **Inversion wizard** and enter an existing point name in the small popup
below the button. The prompt leaves the diagram visible and dismisses with Cancel,
Escape, or an outside click. After submitting, the workspace splits into
two equal panes with read-only definitions above the original and inverse canvases.
Tools and source editing are disabled until **Close inversion wizard**; Escape
alone does not close the session. Each canvas retains independent pan and zoom.
Free points follow the pointer in the active canvas, retaining the grab offset.
Constrained points project onto the image curve when dragged in the inverse view.
The inverse pane owns native editable point definitions and stored parameters;
free and constrained points do not use preimage definitions. Changing a curve in
either pane retains the constrained point's own parameter on the inverted curve.
Both documents' input states participate in undo and drag cancellation.
Point and group drags on either side update the shared construction; cancellation
rolls back the whole gesture. Undo stops at the wizard's opening state, and closing
groups retained changes into one main undo step. Formatting edits affect both views.

The radius is selected automatically and held fixed. Noncircular conics and their
dependents are omitted from the inverse view. The center appears as its original
point, with its original name. Superscript stars affect point labels only.
**Draw segments/rays as complete circles** switches their inverse outlines between
arcs and full supporting circles. It does not change point constraints or region
interiors and is preserved in created projects.
**Create inverted project** creates an independent, editable project with native
inverse point definitions and helper constructions for other dependencies, preserving
appearance, stored inputs, restrictions, and intersection history.
