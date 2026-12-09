# User guide

[Open the app](https://benny-w.github.io/geo/) · [README](../README.md) · [Tool catalog](tools.md) · [Language reference](language.md)

- [Draw with tools](#draw-with-tools)
- [Move around and select objects](#move-around-and-select-objects)
- [Using the editor](#using-the-editor)
- [Change appearance and labels](#change-appearance-and-labels)
- [Save, organize, and share projects](#save-organize-and-share-projects)
- [Add an image](#add-an-image)
- [Use restrictions and wizards](#use-restrictions-and-wizards)
- [Customize the app](#customize-the-app)
- [Keyboard shortcuts](#keyboard-shortcuts)
- [When something does not work](#when-something-does-not-work)

## Draw with tools

Choose a tool from the top toolbar, then follow the numbered instructions below
it. Arrow menus group related tools: for example, **Line** also contains segments
and rays. When a tool asks for a point, click an existing point to reuse it, or
click empty canvas space to create one. Numeric inputs appear when needed.

**Search tools** (Ctrl+K / ⌘K) finds tools by their displayed name or source
function name, including tools absent from the toolbar. Choose a result with a
click or the arrow keys and Enter. Hover or focus its **?** for instructions and
its current shortcuts. See the [tool catalog](tools.md) for the full list.

To make a triangle, choose **Polygon**, click three vertices, then click the first
vertex again to close it. The vertices can be existing points or new positions.
Choose **Move** afterward to drag a vertex and change the triangle.

**Point** places a free point in empty space. Clicking a curve places a point
that slides along it; clicking a highlighted intersection creates a point that
follows both curves. Hover highlights show where snapping will occur.

Use **Back** to revise a construction's previous input. Escape resets an
unfinished tool to its first step; Escape there returns to **Move**. Toolbar
tools normally stay active for repeated use, while a tool chosen through Search
runs once. Change this in **Settings → Toolbar → Return to Move after construction**.

Removing **Move** from the toolbar hides its button. The app still starts in Move
mode and can return to it after construction or editor focus. Use **V** (the
default shortcut) or **Search tools → Move** to activate it with the button hidden.
You can pan by dragging empty space during a construction without placing a point.

## Move around and select objects

| Task | How |
| --- | --- |
| Pan | Drag empty canvas space. |
| Zoom | Scroll over the canvas; the position under the pointer stays anchored. |
| Show coordinates | Click **Axes** at the bottom right. |
| Show all objects | Click **Fit all** beside Axes. Infinite curves use representative positions. |
| Rotate the view | Click the left or right arrow beside Axes to turn by 15°. |
| Select an object | In **Move**, click the object or its label. Its source row is highlighted. |
| Select several objects | Shift-, Ctrl-, or ⌘-click to toggle objects, or drag a rectangle with the right mouse button. |
| Select all visible objects | Focus the canvas, then Ctrl+A / ⌘A. |
| Select source rows | Click a line number; Ctrl/⌘-click toggles rows and Shift-click selects a range. |
| Hide an object | Click its visibility circle beside the editor row. Click again to show it. |
| Delete selected objects | Focus the canvas, then press Delete or Backspace. |
| Undo / redo | Ctrl+Z / ⌘Z; Ctrl+Shift+Z / ⌘Shift+Z to redo. |

Free points move directly. A point on a curve stays on that curve. Calculated
points, such as midpoints and intersections, follow their inputs; move the inputs
to change them. Lines, segments, rays, and polygons defined by free points can be
dragged as a whole. With multiple movable objects selected, drag a selected
object to move their free points together.

Points take selection priority over curves, then filled regions. Later definitions
win within each layer. If overlapping objects are hard to pick, select their
rows in the editor instead. A polygon with no fill can be selected by its edges.

Hiding an object keeps its definition and dependents. Deleting removes its source
row; dependent rows remain and may show errors. Undo restores the deleted row.
Text fields retain their usual text selection and deletion keys.

See [Interaction reference](interactions.md#object-dragging) for precise dragging
rules, snapping, group movement, and undo behavior.

## Using the editor

Tools write constructions into the editor. Editing those definitions updates the
same drawing, so you can switch between clicking and typing at any time. Put one
assignment or expression on each line:

```text
A = (0, 0)
B = (4, 0)
s = Segment(A, B)
M = Midpoint(A, B)
c = Circle(M, A)
P = Point(c)
```

`A` and `B` can be dragged freely, `P` slides on the circle, and `M` follows the
segment's midpoint. A literal coordinate pair or `Point()` makes a free point;
a coordinate calculation such as `(1+2, 4)` makes a calculated, fixed point.

The essentials:

- Define a name before using it, and define each name only once. Names and
  function names are case sensitive.
- Use `//` for a comment, on its own line or after a construction.
- Results appear beside their rows. Hover a result for its full value.
- Function suggestions and argument hints appear while typing at a line's end.
  Use the arrow keys and Tab, or click, to insert a suggestion.
- Hover or focus a colored line number to inspect its error. Red means a syntax error; yellow means a value error.
- Drag the editor's right edge to resize it, or click its edge tab to hide it.

To rename an object, select it and press **Enter**, or right-click it and choose
**Rename…**. References update with the name. If the new name has dangling
references from a deleted object, those rows are commented out.
Editing just a definition's name in the editor also updates its
references by default. Custom label text can be kept separately from its name.

### Equations and sliders

`Graph` draws a line or conic from a quoted equation. Sliders supply adjustable
numbers to constructions and equations:

```text
r = Slider(1, 5, 0.1)
c = Graph("x^2+y^2=r^2")
```

Drag the slider's dot to change the radius; drag another part of the control to
reposition it. The third argument is the increment, and the initial value is the
minimum. Graph equations support polynomials of degree at most two, including
lines, circles, ellipses, parabolas, and hyperbolas. Trig graphs and general
function plots are not supported. Trigonometric calculations use degrees.

The [language reference](language.md) covers every function's arguments, lists,
point/vector arithmetic, naming, restrictions, and graph equation syntax.

## Change appearance and labels

Right-click an object for quick appearance controls and access to its full
attribute panel. You can also right-click its line number or gutter. Select
several objects first to change shared attributes together.

Free points have a **Locked** checkbox in attributes and **Lock points** in the
right-click menu. Locking anchors the original point and its aliases during
dragging, group moves, restriction solving, and configuration searches. Unlock
it to move it again. Locks support undo/redo and saving; typed coordinate edits
still take effect. Calculated and curve-constrained points keep their existing
movement rules.

Depending on the object, you can change color, point style, point diameter, curve width
and dashes, fill pattern and opacity, labels, and angle or segment marks. Use the
custom color button for hex input and color sliders. **Add to toolkit** saves a
color for reuse.

Enable or edit a label in the attribute panel. Select the object, then drag its
label to reposition the text. Names and label text support primes, subscripts,
and superscripts, such as `A'` and `A_{1}^2`. Custom labels also support LaTeX:
use `$\frac{a}{b}$` or `$\sqrt{x}$` within text, or enter a bare expression
such as `\alpha_1`. Invalid math stays visible as literal text.
Angle and distance attributes include a **Decimal places** field for captions.
Turn off **Settings → Labels & display → Show angle and distance labels by default** to
hide inherited captions. Individual label visibility choices still apply.

For a consistent drawing style, open **Settings → Canvas default styles** and choose a
preset for the current project. Individual overrides stay in place; **Apply to
all objects** replaces them with the preset's styling. This change can be undone.
Use **Delete preset** to remove custom presets from either library. Saved drawings
retain their styles; deleting the browser default selects Sketch for Canvas or
Default for Asymptote.
The **Geogebra preset** keeps circle/conic interiors transparent, polygons lightly
shaded, and white outlines around labels. Custom presets can control circle/conic
shading separately from polygons and regions. **Shade circles and conics** works
independently of **Shade polygons and regions**.

See [Appearance and labels](interactions.md#appearance-and-labels) for the full
attribute behavior.

## Save, organize, and share projects

The top bar shows the project name and save status. Edit the name there to rename
the current drawing. Changes save automatically in this browser, including point
positions, styling, sliders, the view, and recent undo/redo history. Reloading
restores the last open project.

Open **Projects** to:

- Create a drawing with **New**, or open a saved drawing or editable demo.
- Make an independent **Copy** before trying changes.
- Create folders with **New folder** and use a project's **Move to** menu to
  organize it. The folder path navigates back up.
- Search project names across folders, or use the pencil buttons to rename items.
- **Export** a project as a `.geometry` file, or **Import** one as a new project.

Project files preserve the editable construction, embedded images, and canvas
notes. Browser storage is local to this site and browser; there is no automatic device sync.
Clearing site data removes local projects. Keep exported files as independent
backups, and use Export/Import to transfer drawings between browsers or devices.

Global settings have their own JSON export/import in **Settings**. Project files
include project appearance but do not include global preferences or function
aliases. Transfer those settings too if a drawing uses your custom aliases.

### Export a figure for a document

Open **Wizards → Asymptote wizard** to prepare a figure and download `.asy` source.
Set the scale and label sizes, drag the clipping box to frame the drawing, and
adjust preview labels. Choose an **Asymptote style** in **Appearance**, or override its
**Temporary canvas appearance**. Create export presets in **Settings → Asymptote styles**;
Canvas defaults stay independent.
Render the downloaded source with an Asymptote installation, for example:

```sh
asy -f pdf diagram.asy
```

Image overlays, canvas notes, and patterned fills are omitted from Asymptote
output. Temporary export appearance and label edits stay separate from the drawing; geometry edits
made in the wizard persist after closing it.

## Add an image

Click **Insert image** beside Search in the toolbar, paste an image while the
canvas is focused, or drop a file onto the canvas. Supported formats are PNG,
JPEG, WebP, GIF, AVIF, and BMP, up to 5 MB per image.

Images sit behind the geometry and follow pan and zoom. Select one to drag it;
drag its bottom-right handle to resize it proportionally. Delete or Backspace
removes the selected image. Images are included in project files and undo/redo.

## Add a canvas note

Click **Insert note** between Insert image and Wizards, or press **Shift+O**
to place a note at the mouse pointer (clamped to the canvas). Type the note and click
**Done** to display it; **Edit** reopens its text. Notes look like sticky notes
above the figures. Their anchors follow pan and zoom, while notes keep the same
screen size. Drag the header to move a note. The header also supports arrow keys
(Shift for larger steps). Drag the bottom-right handle horizontally to change a
note's width, or focus that handle and use the left/right arrow keys.

Use the color swatch in the header to customize the background color.
Text color is chosen automatically for readability.
The chooser has soft sticky-note presets, the same HSB sliders and hex entry as
object colors, and a shared color toolkit. The header stays darker than the body.
While typing, **Ctrl+Z** / **⌘Z** undoes a typing burst; **Ctrl+Shift+Z** /
**⌘Shift+Z** or **Ctrl+Y** redoes it. Pauses and cursor moves start a new burst,
and pastes and deletions undo separately, just like the construction editor.

Use **−** to minimize a note to a narrower header and **+** to open it again.
**×** deletes it. Note creation, text edits, colors, resizing, movement, minimization, and deletion
support undo/redo and are saved in project files.

Write inline formulas with `$…$` or `\(…\)`, and display formulas with `$$…$$`
or `\[…\]`. KaTeX renders the math when you finish editing. Use `\$` for a literal
dollar sign. Unsupported or malformed formulas remain visible for correction.

## Use restrictions and wizards

**Restrict** keeps a movable point satisfying a geometric condition or measurement.
Select the point to adjust, choose a restriction type, select the condition's
objects, then choose **Apply restriction**. The point can still move among valid
positions. Typed restrictions use forms such as `Restrict(P, IsOn(P, c))` or
`Restrict(P, Distance(P, A) == 3)`.

The **Wizards** menu also contains:

| Wizard | Use it to… |
| --- | --- |
| Configuration | Enter conditions, search for satisfying configurations, and choose a result to display. |
| Inversion | Compare a drawing and its inverse in two live panes, then optionally create an independent inverted project. |
| Method of Moving Points | Choose a point on a fixed path and calculate animation degree bounds for its construction. |
| Asymptote | Frame and format a figure for export as `.asy` source. |

Restrictions and configuration searches use numerical methods. They may miss
solutions; a failed search does not prove a construction impossible. Inversion
omits noncircular conics and their dependents from the inverse diagram.

For detailed options, see [Restrictions](language.md#restrictions-and-conditions),
[Configuration wizard](interactions.md#configuration-wizard), and
[Inversion wizard](interactions.md#inversion-wizard). Asymptote options are in the
[Asymptote reference](interactions.md#asymptote-wizard).

For **Method of Moving Points**, choose an existing `Point(curve)` or select it
and click **Use selected point**. The degree defaults to 1 for a line or segment,
and 2 for a nondegenerate conic. Click **Compute**; click a result to select its
object. Toggle fixed objects or canvas badges as needed. Editing or dragging
clears the results so you can recompute for the updated construction. See the
[degree analysis reference](moving-points.md) for supported constructions and
how `Restrict()` affects results.

## Customize the app

Open **Settings** with the gear in the top bar. Changes apply and save automatically.

| Section | What you can change |
| --- | --- |
| Canvas default styles | Project appearance, the default style for new projects, and your own named presets. |
| Asymptote styles | Export presets with image width, height, typography, and the default for new wizard sessions. |
| Editor | Function suggestions, argument hints, missing-bracket previews, and automatic reference updates on rename. |
| Point memory | Whether deleted names and partially edited rows remember their point positions. |
| Navigation | Scroll zoom and zoom speed. |
| Labels & display | Measurement labels, label dragging, and overlapping curve display. |
| Construction & snapping | Snapping, snap distance, previews, and tooltips. |
| Toolbar | Tool panels, names, order, and whether tools repeat. A tool can appear in multiple panels. |
| Shortcuts | Search for an action and assign or remove keyboard bindings. |
| Function aliases | Readable names, function spellings, and editable aliases. |
| Search settings | Find a setting and jump to its control. |

Settings apply across projects except for each project's saved appearance. Export
settings as JSON to transfer preferences, custom presets, and aliases to another
browser. Importing invalid settings leaves your current settings intact.

## Keyboard shortcuts

Use Ctrl on Windows/Linux and ⌘ on macOS. Alt is Option on macOS.

| Action | Shortcut |
| --- | --- |
| Search tools | Ctrl+K / ⌘K |
| Undo | Ctrl+Z / ⌘Z |
| Redo | Ctrl+Shift+Z / ⌘Shift+Z; Ctrl+Y also works |
| Copy / cut / paste geometry | Ctrl+C / X / V, or ⌘C / X / V, with the canvas focused |
| Select visible geometry | Ctrl+A / ⌘A, with the canvas focused |
| Toggle comments in editor | `Ctrl+/` / `⌘/` |
| Move one selected movable point | Arrow keys; hold Shift for finer steps, with the canvas focused |
| Delete selected objects | Delete / Backspace, with the canvas focused |

Outside text fields, common tools use single letters: **V** for Move, **P** for
Point, **L** for Line, **S** for Segment, **C** for Circle, **I** for Intersect,
and **M** for Midpoint or center. Related tools use Shift or Alt.

| Action | Shortcut |
| --- | --- |
| Fit all / toggle axes | F / Shift+G |
| Configuration / inversion / Asymptote wizard | Shift+W / Shift+I / Shift+E |
| Method of Moving Points wizard | Shift+M |
| Insert note / insert image | Shift+O / Shift+U |
| Paste an image | Ctrl+V / ⌘V, with the canvas focused |
| Rename selected object | Enter |
| Toggle selected labels / visibility / point locks | Shift+L / Shift+H / Shift+X |
| Change selected color / open attributes | Shift+K / Shift+P |
| Toggle full line / outermost points with arrows | Shift+R |
| Open settings / Projects | Alt+S / Alt+O |

**Settings → Shortcuts** groups workspace actions, wizards, notes and images,
attributes, view controls, tools, and standard editing commands.
Click a category to expand its shortcuts; searching expands matching categories.
Tool and action bindings are editable. Button tooltips show their current bindings.
Unmodified, Shift, and Alt bindings stay inactive while typing. Custom Command/Ctrl bindings can run from the editor.

During a construction, undo first resets unfinished inputs. Immediately after
completion, it undoes that construction and keeps the tool active. At a fresh
first step, it exits the tool. In other text fields, normal text editing shortcuts
apply.

## When something does not work

| Symptom | What to check |
| --- | --- |
| A point will not move | Choose **Move**. Calculated points follow their definitions; drag their original inputs. |
| A construction disappeared | Check its visibility circle and the error messages on its row and its inputs. Degenerate configurations can temporarily make results undefined. |
| A row has an error | Hover or focus the colored line number. Check spelling, argument order, earlier definitions, and duplicate names. Independent rows continue working. |
| An equation will not graph | Use `Graph("…")` with double quotes and a polynomial equation of degree at most two. |
| A list of points does not draw | Extract individual items, such as `P = IntersectList(a, b)[0]`, or use the Intersect tool. Lists use zero-based indexing; `Intersect(a, b, 1)` uses a one-based selector. |
| A tool keeps creating objects | Choose **Move**, or enable **Return to Move after construction** in Settings. |
| Saving fails or a project is missing on another device | Check the top-bar status. Projects stay in the original browser; export a `.geometry` backup while the drawing is available. |

For exact function rules, use the [language reference](language.md). For detailed
pointer, selection, and undo behavior, use the [interaction reference](interactions.md).
