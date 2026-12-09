# Interactive constructions

Build and explore interactive geometry diagrams in your browser. Draw with the
canvas tools or type constructions in the editor; dependent objects update as
you move points and sliders.

**[Open the app →](https://benny-w.github.io/geo/)** · [User guide](docs/user-guide.md) · [Tool catalog](docs/tools.md)

No installation is needed.

## Make your first construction

1. Choose **Point** in the top toolbar and click the canvas to place three points.
2. Open the arrow menu beside **Line**, choose **Segment**, and click two of your
   points to join them. Repeat for the other sides.
3. Open the **Circle** menu and choose **Circle through three points**, then click
   your three points.
4. Choose **Move** and drag a point. The segments and circle follow it.

The **Related lines** menu includes internal and external angle bisectors.
Use **Insert note** between Insert image and Wizards to add a sticky note;
notes support horizontal resizing, background colors, and inline `$…$`
and display `$$…$$` LaTeX math. Notes share the object color chooser, with soft
sticky-note presets, darker headers, and automatically chosen text colors. Note typing uses the same grouped undo/redo as the editor.

Use **Search tools** (Ctrl+K / ⌘K) to find a construction by name. The bar below
the toolbar tells you what to select next. Drag empty space to pan; scroll over
the canvas to zoom. Selecting a construction tool uses the selected objects when
they form its complete inputs, preserving selection order where possible. The Point
tool always waits for a canvas click. Focusing the editor switches to Move mode;
turn this off in Settings → Editor. Beside
**Axes**, **Fit all** frames the visible objects, and
the rotation arrows turn the view by 15°. Infinite curves use representative
positions when fitting. View changes support undo/redo and save with the drawing.

The **Asymptote wizard** previews diagrams on portrait US Letter paper with faint
10pt lorem ipsum text. Scroll inside the clipping box to change `unitsize` while
keeping the frame fixed; drag empty space inside it to reposition the diagram.
Drag or scroll outside to navigate the paper. Square handles resize the frame
and keep the diagram centered; other edges move both together. Point diameters and
curve widths support percentages, app pixels, and physical TeX units. Export axes have
settings for scale, gridlines, ticks, labels, and style; drag an axis or their
intersection to position them. Clipping coordinates use geometry units; linked image width and height fields support
coordinate and physical units. Resizing keeps the geometry center fixed, updating both opposing
clipping coordinates. Ctrl+Z / ⌘Z undoes wizard settings and geometry edits; Ctrl+Shift+Z / ⌘Shift+Z
(or Ctrl+Y) redoes them. Wizard preferences save with each diagram. Settings →
Asymptote styles manages named export presets with image width, image height,
typography, and ink dimensions. Width and height have independent selectors for
cm, mm, inches, px, and TeX units. One **Default** preset is included,
with 8pt labels; create or clone presets for other rendering needs. New wizard
sessions use the first Asymptote style in the list. The settings preview uses the
default Canvas style for new projects. In the wizard's **Appearance** section, choose an
**Asymptote style**, adjust `unitsize`, or override the **Temporary canvas appearance**.
Applying an export preset keeps the current `unitsize` and temporary canvas appearance,
and resizes the clipping frame around its current center. Canvas default styles remain
separate. Both preset libraries share a list, live preview, and editor; custom presets
can be deleted. Saved drawings keep their styling after a library preset is deleted. Generated source shares repeated
pens, uses compact labeled-point calls, and identifies drawing commands with comments.
**Geogebra preset** is available among Canvas styles and temporary appearances.

On your first visit, choose a default style (Sketch is preselected), or create and
edit a custom preset, then continue
to Projects. Settings are grouped by task and include a searchable settings index.
Common tools use single-letter shortcuts outside text fields; Settings → Shortcuts
lists editable bindings in collapsible categories for tools, wizards, notes, images,
attributes, and view controls. Button tips show their current shortcuts.
Hyperbolic trig functions remain available by typing and are hidden from menus.
Lines limited to their outermost constructed points extend slightly past those points
with outward arrows in both the canvas and Asymptote output. Custom default styles
can enable this behavior for new lines. Drag either arrow along its line to change
its extension; each end retains its distance in geometry units as points move,
with undo, cancellation, and saved projects preserving those distances.

To explore an existing drawing, open **Projects** and choose one of the included
editable demos. Use **New** there to start a separate drawing.

**Wizards → Method of Moving Points** analyzes a point on a fixed line or conic.
Choose the point and its animation degree, then compute construction degree
bounds, with optional canvas badges. `≤` marks an upper bound; unsupported
operations and objects controlled by `Restrict()` show **Unknown**. See the
[degree analysis reference](docs/moving-points.md) for the mathematics and limits.

## Prefer typing?

The editor and canvas show the same construction. You can edit what the tools
create, or enter one definition per line:

```text
A = (0, 0)
B = (4, 0)
C = (1, 3)
t = Polygon(A, B, C)
O = Circumcenter(A, B, C)
c = Circle(O, A)
```

`Circumcircle(A, B, C)` is equivalent to the three-point `Circle(A, B, C)` form.
`Triangle(A, B, C)` constructs polygon edges and a region from exactly three points.
`BrocardPoint(A, B, C[, i])` or `BrocardPoint(t[, i])` returns Brocard point 1
(the default) or 2, where `t` is a polygon or region with three vertices.

Function names and aliases accept any capitalization, such as `circle`, `CIRCLE`,
or `CiRcLe`. Variable names remain case-sensitive.

Choose **Move** and drag `A`, `B`, or `C` to explore the diagram.
`Apollonius(a, b, c, i)` selects a circle tangent to three points, infinite lines,
or circles; the one-based index `i` is optional. `ApolloniusList(a, b, c)` returns
all solutions and is available by typing. Restrictions adjust only their explicit
point targets. Custom object labels support LaTeX, including `$\frac{a}{b}$`.
Lock a free point from its attributes or right-click menu to keep it anchored.
See [Using the editor](docs/user-guide.md#using-the-editor) for the basics and
[Language reference](docs/language.md) for function syntax and equations.

`ArcMidpoint`, `ComplementArcMidpoint`, `MinorArcMidpoint`, and `MajorArcMidpoint`
accept an arc or three points, using the corresponding arc constructor's rules.
`Midpoint(arc)` also returns the point halfway along that arc.

## Save your work

Name your drawing in the top bar. It saves automatically in this browser;
**Projects** lets you reopen, copy, organize, import, and export drawings.
**Export** downloads a `.geometry` file you can import on another device.

Projects do not sync between browsers or devices. Clearing this site's browser
data removes local projects, so export files you want to keep.

## Find what you need

| I want to… | Read |
| --- | --- |
| Learn controls, edit objects, or save and export | [User guide](docs/user-guide.md) |
| Find a construction or measurement | [Tool catalog](docs/tools.md) |
| Look up arguments, formulas, or graph syntax | [Language reference](docs/language.md) |
| Check detailed selection, dragging, or appearance behavior | [Interaction reference](docs/interactions.md) |
| Run locally, contribute, or publish the app | [Developer guide](docs/development.md) |
| Follow the app's interaction and engine conventions | [App flows](docs/app-flows.md) |
| Edit the HTML layout, shared controls, or CSS by hand | [Layout and styling guide](docs/development.md#edit-layout-and-styles-by-hand) |

[Icon credits](public/icons/CREDITS.txt) · [Font credits](public/fonts/CREDITS.txt)
