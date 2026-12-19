# User guide

[Open the app](https://benny-w.github.io/geo/) · [Documentation map](../README.md#documentation-map) · [Tools](tools.md)

## Draw with tools

Choose a toolbar tool, then follow the construction bar's input prompts. Arrow
menus group related tools. When asked for a point, select an existing one or
click empty space to create it. **Search tools** (Ctrl+K / ⌘K) finds readable
names and function spellings, including tools hidden from the toolbar; choose
with arrows/Enter or a click. Its **?** gives input instructions.

For a triangle, choose **Polygon**, click three vertices, then click the first
again. **Select** lets you drag free vertices. **Point** on a curve slides along
it; at a highlighted crossing it follows both curves. Highlights indicate snapping.

**Back** revises the last input. Escape resets an unfinished tool; Escape at its
first step returns to Select. Toolbar tools repeat, while searched tools run once;
change this in **Settings → Toolbar → Return to Select after construction**.
Dragging empty space pans during a construction without placing a point.

## Move around and select objects

**Select** is the fixed leftmost mode button, twice as wide as a tool button.
It remains available when toolbar sections are hidden or reordered and cannot
be added to a section. Its shortcut can be changed in **Settings → Shortcuts → Modes**.

| Task | How |
| --- | --- |
| Pan / zoom | Drag empty space / scroll around the pointer |
| Axes / fit drawing / rotate view | Bottom-right controls |
| Select | Click an object or point label in Select mode |
| Select several | Shift/Ctrl/⌘-click, or right-button rectangle drag |
| Select rows | Click a line number; Ctrl/⌘ toggles, Shift selects a range |
| Hide | Click the editor visibility circle; dependents remain defined |
| Delete | Right-click → Delete, or select, focus canvas, press Delete/Backspace |
| Undo / redo | Ctrl/⌘+Z / Ctrl/⌘+Shift+Z; Ctrl+Y also redoes |

Free points move directly; calculated points follow their original inputs.
Lines/segments/rays and polygons made entirely from free points can translate as
a whole. Drag a selected movable object to move a group. Overlapping objects can
be selected through their editor rows. Hidden objects cannot be picked.
Text fields keep ordinary selection/deletion keys.

## Using the editor

Tools and typed definitions edit the same construction. Use one assignment or
expression per row:

```text
A = (0,0)
B = (4,0)
s = Segment(A,B)
M = Midpoint(A,B)
c = Circle(M,A)
P = Point(c)
```

`A`, `B` are free; `M` follows them; `P` slides on the circle. `Point()` is also
free; coordinate calculations such as `(1+2,4)` are fixed.

Define each name once, before use (restriction conditions can refer forward).
Variable names are case-sensitive; functions and aliases are case-insensitive.
Use `//` for comments. Right-click a result beside its row to see its type and
copy the full value. With the caret on that row, Shift+F10 opens the same menu.
To distinguish result types in grayscale, turn on **Shade annotations by type**
under **Settings → Editor**.
Colored line numbers expose errors: red for syntax, yellow for value errors.
Independent rows keep working. Function suggestions and argument hints appear
while typing at the end of a row, including inside function calls.
Drag the **Code** header to move the editor, or drag the dotted grip beside
**Select** to move the toolbar. When the panel touches a workspace edge, release to dock there, or
release in the middle to float. Click or tap either grip to choose a position.
You can also focus the grip with Tab and press Enter to open these choices.
On a floating panel, use the arrow keys on its grip to move it, or hold Shift for finer steps.
The browser remembers each panel's placement.

A side-docked toolbar becomes a vertical strip. On narrow screens the tools
fit into rows. Click the magnifier to search in either layout. A top- or bottom-docked
editor spans the drawing area. Drag the editor edge facing the canvas to
resize it, or use its arrow tab to collapse it. Resize a floating editor from any edge, or drag its bottom-right corner to change both dimensions. Construction prompts appear
under the project bar, below the toolbar whenever it is docked at the top.

For complex/projective constructions, use `CP(x,y)` or `CP(X,Y,Z)` and
`Complex(re,im)`; unassigned `i` is the imaginary unit. For example,
`P=Intersect(CP(Graph("y=0")),CP(Graph("y=1")))` has linked infinity markers.
Nonreal results expose coordinates beside their source rows without a canvas
proxy. `ResidualIntersectList(c,d)` removes the fixed circular points from a
pair of CP circle intersections. See [CP² semantics and domains](language.md#complex-projective-geometry).

Rename through an object's context menu or Enter. References update together;
custom labels can be kept separately. Editing only the definition's name also
updates references when enabled in Settings.

### Equations and sliders

```text
r = Slider(1,5,0.1)
c = Graph("x^2+y^2=r^2")
```

Drag the slider dot to change its value; drag the rest to reposition it. The
optional third argument is its increment. Graph supports polynomial equations
of degree at most two. Trigonometric calculations use degrees, but trig plots and
general function plots are unsupported. See [Language](language.md) for syntax.

## Change appearance and labels

Right-click an object or its gutter to open appearance controls. Select several
objects first to change shared attributes. Available controls depend on object
type: colors, point styles, dimensions, dashes, fills, labels, and marks.
Locking a free point anchors its original input and aliases during dragging and
solving; explicit coordinate edits still apply.

Check **Limit line to outermost points** in a line’s attributes to bound its
display. Clear it to extend the line across the viewport. Press **Shift+R** to
toggle the checkbox for selected lines. Presets in **Settings → Canvas default
styles** have a **Limit lines to outermost points** default.

In object or note color controls, open **Custom color** (+) and click the
eyedropper beside the preview, then click a visible canvas color, including an
imported image. The sampled color applies immediately and is saved to the toolkit
automatically. Press Escape to cancel picking. Use **Add to toolkit** to save
colors chosen with the sliders or hex field.

Select an object, then drag its label. Names support scripts such as `A_{1}^2`;
custom labels also support LaTeX, including `$\frac{a}{b}$` or bare `\alpha_1`.
Invalid math stays visible for correction. In **Settings → Labels & display**,
choose which labels to show by default for points, curves, regions, polygons,
sliders, angles, and distances. **Use project style** follows the project's
canvas style. Angle and distance labels start hidden. Individual objects can
override label visibility. Angle and distance labels also have decimal-place
controls.

Turn off **Resize angle markers based on angle size** to give angles the same
base marker radius. With resizing on, smaller acute angles get larger markers.

**Settings → Canvas default styles** applies a project preset, retaining individual
overrides unless **Apply to all objects** is chosen. **Curve width (px)** accepts
values down to 0.25 px in object attributes and custom presets. Saved drawings
retain their styling when you edit, clone, or delete presets. See
[Appearance contracts](interactions.md#appearance-and-labels) for detailed behavior.

## Save, organize, and share projects

Changes save automatically in this browser; the top bar shows name/save status.
**Projects** creates, copies, searches, and opens drawings or editable demos.
New drawings and copies appear first. Existing drawings keep their order as you
open, edit, and rename them. **Copy** leaves the current drawing open.
**New folder**, inline rename, and **Move to** organize them. Export `.geometry`
files for backups/transfers; Import creates an editable project, including images
and notes. Browser storage has no automatic device sync; clearing site data
removes local copies.

Global settings have separate JSON export/import. Transfer those too if a project
uses custom aliases or preferences; project files contain project appearance.

### Export a figure for a document

Open **Wizards → Asymptote wizard** and set the frame and scale under **Figure**.
Adjust print sizes under **Geometry**, and use **Labels** and **Axes** to finish
the layout. Export presets live in **Settings → Asymptote styles**.
Use **Copy source to clipboard** to paste the source into an editor, or
**Download .asy** to save a file directly.
For Art of Problem Solving, enable **AoPS compatibility** and paste the copied
source between `[asy]` and `[/asy]`.
For an editable construction, enable **Symbolic Asymptote** beside the export
actions and edit the inputs and clipping corners near the top of the file.
Render with an Asymptote installation:

```sh
asy -f pdf diagram.asy
```

Preview styling/label edits are export-specific; geometry edits persist after
closing. Images, notes, and patterned fills are omitted. See
[export behavior](interactions.md#asymptote-wizard) for controls and session history.

## Add an image or note

**Insert image**, canvas paste, and file drop accept PNG/JPEG/WebP/GIF/AVIF/BMP
up to 5 MB. Images sit behind geometry, follow pan/zoom, and resize proportionally
from their handle. Selection, movement, deletion, and project saving are supported.

**Insert note** places a sticky note. Type and choose **Done**; **Edit** reopens it.
Drag its header to move it and its bottom-right corner to resize it. Use the
swatch for color and **−/+** to minimize or restore it. Anchors follow navigation
while screen size stays fixed. Focus the header or resize handle and use the arrow
keys to move or resize by 10 CSS pixels, or by 1 pixel with Shift.
Notes save and undo with the drawing.

Notes render inline math with `$…$` or `\(…\)` and display math with `$$…$$` or
`\[…\]`; `\$` is a literal dollar sign. Malformed math remains visible.

## Use restrictions and wizards

**Restrict** asks for a movable target, a condition type and its objects, then
**Apply restriction**. Typed equivalents include `Restrict(P, IsOn(P,c))` and
`Restrict(P, Distance(P,A) == 3)`. The target remains movable among valid positions.
Numerical solving/search can miss solutions; failure is not proof of impossibility.

| Wizard | Purpose / details |
| --- | --- |
| [Configuration](interactions.md#configuration-wizard) | Enter conditions and choose a satisfying candidate |
| [Inversion](interactions.md#inversion-wizard) | Linked original/inverse panes; optionally create an independent project |
| [Method of Moving Points](moving-points.md) | Choose `Point(curve)` and compute construction degree bounds |
| [Asymptote](interactions.md#asymptote-wizard) | Prepare a print figure and `.asy` source |
| [Renaming](interactions.md#renaming-wizard) | Edit or swap variable names and edit display labels in one step |

## Customize the app

Settings controls styles, editor assistance, point memory, navigation, labels,
snapping, toolbar layouts, shortcuts, and function aliases. Search settings to
find a control. Accepted changes apply/save automatically; invalid imports leave
current settings intact. Presets and aliases can transfer through settings JSON.
Canvas appearance is saved per project; general preferences span projects.

## Keyboard shortcuts

Ctrl means Command on macOS. Tool/action bindings are editable in **Settings →
Shortcuts**; tooltips show current bindings. Text fields retain native editing.

| Action | Default |
| --- | --- |
| Search tools | Ctrl+K |
| Copy / cut / paste construction | Ctrl+C / X / V with canvas focused |
| Select visible objects | Ctrl+A with canvas focused |
| Toggle editor comments | Ctrl+/ |
| Move one selected movable point | Arrows; Shift for finer movement |
| Rename / delete selection | Enter / Delete or Backspace |
| Renaming wizard | Shift+J |
| Select / Point / Line / Segment / Circle / Intersect | V / P / L / S / C / I |
| Fit all / Axes | F / Shift+G |
| Toggle line extent for selected lines | Shift+R |
| Insert note / image | Shift+O / Shift+U |

During construction, undo first resets unfinished inputs; after completion it
undoes that construction while keeping the tool active. Unmodified/Shift/Alt
bindings do not interrupt typing; configured Ctrl/Command actions can run from
the editor. See [session rules](interactions.md#construction-sessions).

## When something does not work

| Symptom | Check |
| --- | --- |
| Point will not move | Select mode, lock state, and whether it is calculated; move original inputs |
| Object disappeared | Visibility and errors on its row/dependencies; degeneracies may be temporary |
| Equation will not graph | Double-quoted `Graph("…")`, polynomial degree ≤2 |
| List does not draw | Extract an item: `P=IntersectList(a,b)[0]`; lists use zero-based indices |
| Tool keeps creating | Choose Select or change repeat policy in Settings |
| Missing save/device copy | Save status and original browser; export a backup while available |

For exact signatures use [Language](language.md); for state/gesture details use
[Interactions](interactions.md).
