# Fritzing architecture: notes for OBO PLAY

Source: `/Users/roboticgen/obo-play/_refs/fritzing-app` (shallow clone). Paths below are relative to that
root. Line numbers are approximate and may drift with upstream changes. Purpose: learn the *concepts*, and
copy no code (see §7 Licensing).

> Note: the actual breadboard part definitions (`Half_breadboard_v2.fzp` and so on) live in the separate
> **fritzing-parts** repo, which is not cloned here. The breadboard notes below are inferred from the bus
> parsing code, the core parts in `resources/parts/core/`, and the example sketch
> `sketches/core/Simulator/EN/simple_led.fzz`.

---

## 1. Part model

### 1.1 `.fzp` (Fritzing Part) = XML module definition
Parsed in `ModelPartShared::setDomDocument` (`src/model/modelpartshared.cpp:123-200`). Top-level elements:

| Element | Meaning |
|---|---|
| `<module moduleId=…>` | Unique part type id. Sketches reference it via `moduleIdRef`. |
| `title/label/author/description/taxonomy/tags` | Metadata for the parts bin. |
| `<properties><property name="family">…` | Free-form key/values. `family` is the main behavioural key: the part factory and simulator dispatch on it (§4). |
| `<views>` → `breadboardView/schematicView/pcbView/iconView` | Each one has `<layers image="breadboard/foo.svg"><layer layerId="breadboard" sticky="true"/>`. Plus flags such as `fliphorizontal`/`flipvertical` (`modelpartshared.cpp:176-196`). |
| `<connectors><connector id type name>` | `type` is `male`/`female`/`wire`/`pad` (`src/connectors/connector.h:38-44`). Per view, `<p svgId=… layer=… terminalId=… legId=… hybrid=…/>` names the SVG element that *is* the connector (`src/connectors/connectorshared.cpp:190-212`). |
| `<buses><bus id><nodeMember connectorId/>…` | Groups of connectors that are **internally shorted** (§1.3). |
| `<spice><line>…</line><model>…</model>` | SPICE template lines (`modelpartshared.cpp:154-165`). See §4.2. |

Example core parts with buses: `resources/parts/core/dcpower.fzp`, `jumper.fzp` (`jumperbus` shorts its two
ends) and `wire.fzp:90-95` (`wirebus`: a wire is just a part whose two connectors are on one bus).

### 1.2 Connectors come from SVG geometry
Fritzing does not store connector coordinates in the fzp. It asks the SVG renderer for the bounds of the
element whose id is `svgId` (`FSvgRenderer::setUpConnector`, `src/fsvgrenderer.cpp:673-740`). That rect becomes
the `ConnectorItem`'s hit area. `terminalId` gives the exact point where wires attach.
`PaletteItemBase::setUpConnectors` (`src/items/paletteitembase.cpp:469-520`) builds a `ConnectorItem` for each
connector and each view. If the connector has a `legId`, it also gets a "rubber-band leg": a bendable line
drawn from the SVG.

### 1.3 Buses = internal connectivity (breadboard strips)
- `BusShared(QDomElement…)` reads the `nodeMember`s and calls `connectorShared->setBus(this)` for each one
  (`src/connectors/busshared.cpp:30-57`). Per instance, `Bus` holds the `Connector`s (`src/connectors/bus.cpp`).
- When nets are walked, `ItemBase::busConnectorItems` (`src/items/itembase.cpp:668+`) expands a connector to
  every connector on the same bus. That is how one breadboard hole is "connected" to the other four in its
  strip. A breadboard declares one bus per 5-hole column-half and one per power rail. Holes are `female`
  connectors with names like `pin14G` and rails like `pin10X` (seen in `simple_led.fz`).
- Buses can be **dynamic**. A stripboard regenerates `BusShared`s when the user cuts a strip and stores the
  layout in a `buses` property (`src/items/stripboard.cpp:495-612`). This is undoable through
  `SketchWidget::changeBus` (`src/sketch/sketchwidget.cpp:9884`).

### 1.4 Class roles
| Class | Role |
|---|---|
| `ModelPartShared` (`src/model/modelpartshared.h:60`) | The parsed fzp, shared by every instance of that part type. |
| `ModelPart` (`src/model/modelpart.h:41`) | One placed instance. Holds local props, a `QHash<QString,Connector*>`, a `QHash<QString,Bus*>`, and **one `ItemBase` per view** (`m_viewItems`, `modelpart.h:217-222`). |
| `ConnectorShared` / `Connector` | Static connector definition, and its per-instance counterpart. A `Connector` owns its `ConnectorItem`s, one per view or layer (`connector.h:94`). |
| `ItemBase` (`src/items/itembase.h:71`, a `QGraphicsSvgItem`) | Graphic representation in *one* view. Handles colours, sticky, buses and hover. |
| `PaletteItemBase` → `PaletteItem` | Normal SVG-backed parts. `PaletteItem` owns `LayerKinPaletteItem`s, one per extra SVG layer (for example PCB copper0/copper1/silkscreen) (`paletteitem.h:188`). |
| `Wire` (`src/items/wire.h:52`) | A 2-connector item with a line, an optional Bezier curve, colour and width. |
| `Breadboard` (`src/items/breadboard.cpp`) | A thin `PaletteItem` that is not sticky-enabled itself, never searches for connectors under it, and has no hover paint. |
| `ConnectorItem` (`src/connectors/connectoritem.h:48`) | Hit rect plus terminal point, an `m_connectedTo` list, colour state and drag/hover handling. **The graph lives here.** |
| `PartFactory` (`src/items/partfactory.cpp:84-230`) | Picks a C++ subclass (Resistor, LED, Stripboard, …) by `moduleID` suffix or `family`. |

### 1.5 Views and layering
Each view is a separate `QGraphicsScene` (`SketchWidget` subclasses: `BreadboardSketchWidget`,
`SchematicSketchWidget`, `PCBSketchWidget`). Breadboard z-order layers are BreadboardBreadboard < Breadboard
< BreadboardWire < Label < Ratsnest < Note < Ruler (`src/viewlayer.cpp:186-189`). The breadboard body sits on
its own bottom layer, parts sit above it, and wires sit above the parts. Items that don't belong in a view
are kept in that scene but hidden (`setEverVisible(false)`; `src/sketch/breadboardsketchwidget.cpp:169-195`).

---

## 2. Connection graph and nets

### 2.1 Edges
- An edge is a symmetric pair of pointers between two `ConnectorItem`s: `connectTo()`
  (`connectoritem.cpp:464`). It is made in `SketchWidget::changeConnectionAux`
  (`sketchwidget.cpp:5429-5515`), which also links the model-level `Connector`s.
- Compatibility rule: wire connectors connect to anything, and otherwise only male↔female
  (`Connector::connectionIsAllowed`, `src/connectors/connector.cpp:180-191`). A leg goes into a hole, but two
  legs never connect directly to each other.
- **Cross-view mirroring.** `changeConnection(..., doEmit)` emits `changeConnectionSignal`, so the other two
  views apply the same edge (`sketchwidget.cpp:5414-5426`). A breadboard wire also exists, invisibly, in the
  schematic and PCB scenes, and it shows there as ratsnest. All three views hold the same graph.

### 2.2 Nets = graph flood-fill (no union-find)
`ConnectorItem::collectEqualPotential` (`connectoritem.cpp:1356-1436`) does a BFS from a seed list. At each
connector it:
1. follows `connectedToItems()` (explicit edges),
2. adds every connector on the same **bus** (`busConnectorItems`), which handles both breadboard strips and
   the two ends of a wire, and
3. optionally skips wire types by flag (for example, ratsnest wires).

`SketchWidget::collectAllNets` (`sketchwidget.cpp:9446+`) repeats this until every connector is assigned.
It then keeps only *part* connectors with `collectParts` (wires and invisible items are removed) and
returns `QList<QList<ConnectorItem*>*>`, one list per net. Each call recomputes everything from scratch.
Nothing is cached incrementally.

### 2.3 Ratsnest and routing status
- `SketchWidget::updateRoutingStatus` (`sketchwidget.cpp:7419-7520`) recomputes every net. For each net it
  calls `GraphUtils::scoreOneNet` (`src/utils/graphutils.cpp:447`), which uses a boost graph and transitive
  closure to count routed nets and connectors left to route. Results go into `RoutingStatus`
  (`src/routingstatus.h`: netCount, netRoutedCount, connectorsLeftToRoute, jumperItemCount).
- Ratsnest lines (`VirtualWire`) are drawn along a **Prim minimum spanning tree**, with squared distance as
  the edge weight (`GraphUtils::chooseRatsnestGraph`, `graphutils.cpp:324-445`).

### 2.4 How a hole joins its strip
Nothing special happens at connect time. A leg's `ConnectorItem` is linked to one hole, `pin14G`. At query
time, BFS reaches `pin14G`, then the bus pulls in `pin14F…pin14J`, and from there any other leg or wire
connected to those holes. Connectivity is therefore **derived** from (explicit edges ∪ bus membership).

---

## 3. Breadboard-view interaction UX

| Feature | How it works | Where |
|---|---|---|
| Drag part | `moveItemsAux` moves the selection. On the *first* move event, parts plugged into **female** connectors are disconnected ("pulled out"). | `sketchwidget.cpp:3307-3380`, `breadboardsketchwidget.cpp:73-106` |
| Grid snap | The *first connector's terminal point* is the alignment anchor and is snapped to the nearest 0.1 in grid point. The whole part is offset by the same amount, so legs land on hole centres. | `alignLoc` 2662, `findAlignmentAnchor` 2677 |
| Leg → hole detection | On every move, `findConnectorsUnder` hit-tests each male leg's **terminal point** against scene items and keeps the topmost compatible `ConnectorItem` as `m_overConnectorItem` (shown with hover colour). No distance threshold: the point must lie inside the hole's rect. | `paletteitembase.cpp:383-397`, `connectoritem.cpp:1997-2080` |
| Commit on release | `checkMoved` builds one undo macro: Move, then ChangeConnection for each leg over a hole, then CheckSticky, then CleanUpWires/Ratsnest. | `sketchwidget.cpp:3528-3680` |
| Sticky | Items lying on the breadboard's bounding polygon become "stuck" to it, so moving the board carries the parts with it. | `stickyScoop` `sketchwidget.cpp:6055-6098` |
| Wire from connector | Pressing on any connector (including an empty hole) creates a temporary `Wire` whose far end grabs the mouse. It uses the last chosen colour. | `mousePressConnectorEvent` `sketchwidget.cpp:4861-4907` |
| Wire end candidates | When several are possible, it prefers a part connector over another wire, then higher z, then nearest. | `connectoritem.cpp:2031-2052` |
| Bendpoints | Double-clicking a wire splits it into **two `Wire` items** joined end-to-end, so a bendpoint is a junction. Double-clicking a bendpoint joins them again. Dragging the wire body bends a Bezier curve when "curvy" is on (Ctrl inverts the setting). Shift constrains to 45/90°. | `wire.cpp:454-457`, `wireSplitSlot` 6100, `wireJoinSlot` 6212, `curvyWiresIndicated` 10035, `wire.cpp:578-620` |
| Rubber-band legs | Alt/Meta-drag keeps bendable legs in their holes and stretches them while the body moves. | `sketchwidget.cpp:2284`, `categorizeDragLegs` 2734 |
| Wire colours | Named palette per view in `resources/ratsnestcolors.xml` (blue default, red for `+5v/3v3`, black for `gnd`, …). Optional "colour by length" uses standard jumper-kit colours for every 100 mil. | `wire.cpp:1364-1374`, `breadboardsketchwidget.cpp:138-152` |
| Connector colours | **Green** when the connector's net touches ≥2 parts, **red** when it is dangling, **blue** on hover. Unconnected female holes are invisible ("normal"). | `ItemBase` brushes `itembase.cpp:83-103`, `ConnectorItem::restoreColor` `connectoritem.cpp:528-575` |
| Highlight connected holes | **Mouse-press on a connector** runs `collectEqualPotential` and paints every connector in the net **yellow**, so the whole strip and anything wired to it lights up. | `connectoritem.cpp:805-851`, `showEqualPotential` 1588 |
| Rotate / flip | Rotation is about the selection's bbox centre. Connections to moved items are dropped, then overlapping connectors are re-found. Consecutive `RotateCommand`s **merge** into one undo step. | `rotateX` `sketchwidget.cpp:4909`, `commands.h:1281-1300` |
| Undo | Everything is a `QUndoCommand` tree (`commands.h`). `BaseCommand` has `SingleView`/`CrossView`, so one command updates all three views. `SimulationCommand` re-triggers the simulator on undo/redo. `WaitPushUndoStack` delays pushing property edits so rapid changes coalesce. | `commands.h:58-124`, `commands.cpp:233-251`, `src/waitpushundostack.cpp` |

**What feels good, and is worth copying**
- Hover a hole and it turns blue. Press and the whole net turns yellow. Students *see* strip connectivity.
- Green/red connector ends give an instant "is this plugged in?" signal.
- Dragging from any hole or pin starts a wire immediately, without switching tools.
- Snapping a part by its first pin means legs always land exactly on holes.
- Parts ride along with the breadboard (sticky).
- A single undo entry per gesture, with merged rotations.

**What feels clunky, and should be avoided**
- Connections are decided by a point-in-rect hit test with no tolerance. With alignment off, legs
  "almost" in holes silently stay unconnected.
- Three views are kept in sync with mirrored commands and hidden items. This adds a lot of complexity and
  produces ratsnest clutter in schematic/PCB that beginners don't understand.
- Bendpoints are separate wire objects. Selecting or deleting "a wire" can act on only one segment.
- Modifier-heavy gestures (Alt for rubber legs, Ctrl for curves, Shift for constraint) are hard to discover.
- Every net query re-floods the whole scene (`collectEqualPotential` from scratch, `updateRoutingStatus`
  iterates `scene()->items()`). This is fine for small sketches and becomes slow on big ones.

---

## 4. The simulator (`src/simulation/*`)

### 4.1 Lifecycle and re-run frequency
- The user presses *Start Simulation* (`mainwindow_menu.cpp:1211`), which sets `m_simulating` and calls
  `simulate()` (`simulator.cpp:143-148`).
- After that, **every `SimulationCommand` redo/undo** calls `triggerSimulation()`. This covers move,
  connect, wire change and property change (`commands.cpp:239-251`, `mainwindow.cpp:3959`). The call restarts
  a **200 ms single-shot debounce timer** (`SimDelay`, `simulator.h:123`; `simulator.cpp:90-105`), so the
  simulation re-runs once the circuit stops changing.
- Default mode is DC operating point (`.OP`). Transient mode (`.TRAN`) is used when it is enabled and an
  oscilloscope is present, or with a 0–10 s default. The time step comes from project properties
  (`simulator.cpp:228-283`). Results are then *animated* by `m_showResultsTimer` (≥10 ms interval). If the user
  edits mid-animation, ngspice is halted and restarted from the current node voltages via `.ic … UIC`
  (`simulator.cpp:286-330`).

### 4.2 Netlist construction (`MainWindow::getSpiceNetlist`, `src/mainwindow/mainwindow_export.cpp:1553-1717`)
1. Nets come from the **schematic** view: `collectAllNets(indexer, netList, includeSingletons=true,
   bothSides=false, useSuperpart=true)`. Breadboard edits reach it through cross-view mirroring.
2. **Ground selection heuristic**:
   - use the net containing a connector named `gnd`/`vss`/`ground` (`ConnectorItem::isGrounded`,
     `connectoritem.cpp:1633`);
   - otherwise use the net containing a connector named `-` (battery negative), preferring nets with ≥2
     members;
   - otherwise use net 0.

   The chosen net is moved to index 0, so SPICE node 0 is ground (`mainwindow_export.cpp:1561-1631`).
3. Net **index = SPICE node name** (`v(3)`, …).
4. For each part that has a `<spice>` line, `GetSpice::getSpice` (`src/mainwindow/getspice.cpp`) fills in the
   template:
   - `{instanceTitle}` becomes, for example, `R1`. A duplicated type letter is stripped.
   - `{net connector0}` becomes the net index.
   - `{resistance}` and similar tokens become the property value with its unit symbol removed. `M` becomes
     `Meg`, `µ` becomes `u`, and missing known numeric props become 0.
5. `<model>` blocks are de-duplicated. `.include` paths are resolved to `spicemodels/` folders. The netlist
   ends with `.option savecurrents`, `.option interp`, `.OP`, `.END` (`:1712-1717`).

### 4.3 ngspice integration (`src/simulation/ngspice_simulator.cpp`)
- `libngspice` is loaded at runtime with `QLibrary`, and its C API is resolved by name (`ngSpice_Init`,
  `ngSpice_Circ`, `ngSpice_Command`, `ngGet_Vec_Info`, …) (`:70-145`).
- Each run sends `remcirc`, `reset`, `loadCircuit(netlist)`, then `bg_run` (a background thread)
  (`simulator.cpp:347-377`). The UI thread then **busy-waits** for up to `simTimeOut=3000` iterations of
  `usleep(100)` (`simulator.cpp:421-438`). Despite the "ms" label that is about 0.3 s, and it blocks the UI.
- Results are read as vectors: `v(N)` for node voltages, `@r1[i]` / `@d1[id]` for device currents, and
  `vcc1#branch` for sources (`getCurrent`, `simulator.cpp:1008-1055`; `calculateVoltage` `:872-893`).

### 4.4 Supported parts and visual feedback (`updateParts`, `simulator.cpp:581-640`)
Dispatch is by **`family` substring**:

| Family | Check / effect |
|---|---|
| LED (incl. RGB) | brightness = I / I_max. `LED::setBrightness` recolours the SVG: `colour·(0.3 + 4·b)`, which is full at 25% of I_max. When b ≥ 0.25 a glow ellipse (`LedLight`) is drawn behind it. If I > I_max, smoke appears and the LED goes dark (`simulator.cpp:1278-1320`; `src/items/led.cpp:153-215`; `led.h:31-72`). |
| resistor, potentiometer, diode | Smoke if V·I > `power` property. |
| capacitor | Smoke if \|V\| > `voltage`, or for polarised caps, V > Vmax/2 or V < −0.5 V. |
| battery / voltage source | Smoke if \|I\| > 0.1·V/R_internal (short-circuit). The lab PSU also shows V and I on its screen. |
| multimeter | Text item on the display: V, A or Ω (computed as V/I), depending on `variant`. Shows `ERR` for wrong probe use (`:1555-1625`). |
| dc motor | Smoke above V_max. A CW/CCW arrow SVG appears when V ≥ V_min. |
| IR / line sensor | Voltage range and output current checks. |
| oscilloscope | Draws an SVG trace path from the transient vectors. |

Smoke is `resources/images/smoke.svg`, added at 0.7 opacity on top in both breadboard and schematic
(`drawSmoke`, `simulator.cpp:649-697`). Parts that have no SPICE line, or no connections, are **greyed out**
with `QGraphicsColorizeEffect` (`greyOutNonSimParts`, `:1090-1148`). Breadboards, wires, labels and power
symbols are excluded from greying (`:1156-1238`). All overlays are removed and rebuilt on every run
(`removeSimItems`).

---

## 5. File format at a glance
- **`.fzz`** is a ZIP containing one **`.fz`** (sketch XML), plus non-core parts as `part.<name>.fzp` and
  `svg.<view>.<name>.svg` (`ZIP_PART`/`ZIP_SVG`, `mainwindow.cpp:236-237`; `saveAsShareable`
  `mainwindow_export.cpp:905-930`). Core parts are referenced only by `moduleIdRef`.
- **`.fz`** (see `simple_led.fz`):
  - `<module fritzingVersion>` contains `<project_properties>` (simulator settings), `<views>` (grid size,
    background per view) and `<instances>`.
  - Each `<instance moduleIdRef modelIndex path>` has `<property>` overrides and a `<title>` (`R1`). Under
    `<views>`, each view has a `<geometry x y z>` with an optional `<transform m11…>`.
  - Each connector in a view has its own geometry, optional `<leg>` bezier points, and
    `<connects><connect connectorId modelIndex layer/>` entries. **Edges are stored redundantly on both
    ends and in every view.**
  - Wires are instances of `WireModuleID` with `<geometry x y x1 y1 x2 y2 wireFlags>` (64 = normal
    breadboard wire, 128 = schematic trace; `src/viewgeometry.h:42-50`) and
    `<wireExtras mils color opacity banded>`.

---

## 6. What to borrow for a lightweight 3D web simulator

### 6.1 Data model to mirror (concepts only)
```
PartDef   { id, family, props{}, connectors[{id,name,type:'male'|'female'|'wire', pos3d}], buses[[connectorId…]], model:'R'|'LED'|… }
PartInst  { uid, defId, transform, props{} }
Wire      { uid, a:{part,conn}, b:{part,conn}, color, bendpoints[] }   // ONE object; bendpoints are a polyline, not junctions
Edge      derived: leg→hole when a male pin lies within tolerance of a female hole; wire ends likewise
Net       union-find over all (part,conn) nodes: union(edge.a, edge.b); union every bus member; union wire.a~wire.b
```
- Keep **buses in the part definition** and treat breadboard strips as data. Our 400-hole half breadboard
  then needs 2×30 column buses plus 4 rail buses, and no special code.
- Use **union-find** instead of Fritzing's repeated BFS. Rebuilding everything costs O(n α(n)) per edit,
  which is trivial for one breadboard with an ESP32 and an OLED. A per-node net id then gives constant-time
  "highlight this net" and "is this pin connected?" answers.
- Pick ground explicitly (the ESP32 `GND` pins or the rail bus). Don't use Fritzing's name-guessing
  heuristic (§4.2).
- Make connector positions **explicit 3D points in the part definition**. Fritzing's approach of getting
  them from SVG bounding boxes is fragile.

### 6.2 Solver
Fritzing's ngspice-in-a-thread approach is heavy. For a school kit, a **small DC Modified Nodal Analysis**
solver in JS/WASM is enough:
- **Linear elements:** R, V source (USB 5 V / 3V3 regulator), and GPIO pins modelled as a voltage source
  plus series R when the pin is an output and high-Z when it is an input.
- **LED:** a piecewise-linear diode (Vf ≈ 1.8–3.2 V plus R_on) solved by Newton iteration, or by a few passes
  of on/off state toggling.
- **Inputs:** buttons are a 0 Ω / open switch. Pots are two resistors.
- **I2C OLED:** model it behaviourally (MicroPython `ssd1306` writes → framebuffer texture). It needs net
  checks for SDA/SCL/VCC/GND, not analogue simulation.

Keep Fritzing's good ideas: a **debounced re-solve after each edit** (it uses 200 ms), **template-based
per-part models** (`{net pinX}`-style mapping from connectors to nodes), and **per-family result
renderers**:
- LED brightness = I/I_max with an emissive glow.
- "Smoke" or warnings when I > I_max or P > P_max.
- Short-circuit detection on supplies.
- A multimeter probe that reads node voltages.

### 6.3 UX ideas worth keeping
- Hover a hole to highlight it. Press, or hold, to highlight the **whole net** in a distinct colour.
- Green/red pin-end state for connected or dangling.
- Drag from any pin or hole to start a wire. Remember the last wire colour, with red for 5V/3V3 and black
  for GND defaults (`ratsnestcolors.xml`). Optionally colour by jumper length.
- Snap parts by a reference pin onto the 2.54 mm grid. Show a hover preview of which holes the legs will
  enter *before* the drop.
- Parts stick to the breadboard and move with it.
- Make one gesture one undo step (a command pattern with merge for repeated rotate).
- Grey out parts that the simulator ignores, so students know what is "live".

### 6.4 Things to avoid
- Use a tolerance radius for pin-to-hole snapping. A zero-tolerance hit test frustrates users. Snapping
  should be the *only* way to connect, so "almost in" cannot happen.
- Don't run three synchronised views or keep hidden mirrored items. Use one model with derived views
  (the 3D breadboard, plus an optional auto-generated schematic).
- Don't model bendpoints as separate wires.
- Don't use blocking busy-waits on the UI thread. Solve in a Worker, and solve synchronously only when it is
  cheap.
- Don't dispatch behaviour on `family` substrings. Use an explicit `model` field.
- Don't store connections redundantly in the save file. Store wires and part placements, and derive
  leg-in-hole connections geometrically on load.

## 7. Licensing constraints
- README.md:49-55 states: code under GPL v3, while docs and part designs are under CC-BY-SA 3.0 Unported.
- **fritzing-app is GPL-3.0-or-later** (`LICENSE.GPL3`; GPL headers in every source file, e.g.
  `src/mainwindow/getspice.cpp:1-18`). Translating or porting its code (including the algorithms as written)
  would make OBO PLAY a derivative work under GPL. Re-implement from the *concepts* in this document, with
  our own code and data structures. Don't copy functions, constants tables or comments.
- **fritzing-parts (fzp, SVGs, SPICE lines) is CC-BY-SA** (`LICENSE.CC-BY-SA` here applies to bundled
  resources). Using their breadboard/ESP32/OLED SVGs or fzp files requires attribution and releasing
  derivatives under CC-BY-SA, and that would also apply to 3D models derived from them. It is safer to
  author our own part definitions and 3D models from datasheet dimensions (2.54 mm pitch, ESP32 DevKit
  pinout).
- File-format interoperability (importing `.fzz`) is fine as long as the importer is written independently.
