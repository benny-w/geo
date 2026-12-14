# Interactive constructions

A 2D dynamic geometry app with linked canvas tools and a text editor. Construct
points, curves, polygons, and measurements; drag inputs to update their dependents.

[Open the app](https://benny-w.github.io/geo/) · [User guide](docs/user-guide.md)

Choose a toolbar tool and follow the construction bar, or use **Search tools**
(Ctrl+K / ⌘K). The fixed leftmost **Select** mode selects and drags geometry;
dragging empty space pans, and scrolling zooms around the pointer. Tools write
ordinary editor definitions:

```text
A = (0,0)
B = (4,0)
M = Midpoint(A,B)
c = Circle(M,A)
P = Point(c)
```

`A` and `B` move freely, `M` follows them, and `P` slides on `c`. The editor also
supports lists, sliders, conditions, and quoted polynomial graph equations of
degree at most two. See the [language reference](docs/language.md) for exact rules.
Use [`CP` and `Complex`](docs/language.md#complex-projective-geometry) for complex
homogeneous geometry, including points at infinity and nonreal intersections.

Projects save in the current browser. Use **Projects → Export** for a portable
`.geometry` backup or transfer; **Import** restores an editable copy. There is no
automatic device sync.

## Development

Built with vanilla TypeScript, Vite, and Canvas 2D. Use Node.js 20.19+ (20.x)
or 22.12+:

```sh
npm ci
npm run dev
```

Open Vite's printed address at `/geo/`. The [developer guide](docs/development.md)
covers focused/full validation, builds, CSS editing, and deployment.

## Documentation map

Each reference owns a different kind of information. Read the relevant section
instead of loading the entire documentation set.

| Document | Purpose |
| --- | --- |
| [AGENTS.md](AGENTS.md) | Agent rules, required validation, and Git checkpoints |
| [Development](docs/development.md) | Commands, test selection, shared controls, and hosting |
| [Architecture and flows](docs/architecture.md) | Module ownership, data flow, shared engines, and deferred work |
| [Interactions](docs/interactions.md) | Stateful contracts: construction, selection, dragging, history, caches, wizards |
| [Language](docs/language.md) | Syntax, signatures, mathematical semantics, and undefined cases |
| [Tools](docs/tools.md) | Discoverable tool families and differences from typed calls |
| [User guide](docs/user-guide.md) | Everyday workflows and troubleshooting |
| [Renaming wizard](docs/interactions.md#renaming-wizard) | Bulk variable names and display labels |
| [Moving points](docs/moving-points.md) | Degree-analysis scope and mathematical basis |
