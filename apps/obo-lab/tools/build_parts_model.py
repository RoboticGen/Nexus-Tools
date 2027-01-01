"""Build public/models/parts.glb: realistic 3D models for the breadboard parts.

STEP models come from KiCad 10's own 3D library and are tessellated by kicad-cli (the same
exporter obo-pcbs uses for the board). HC-SR04 is the VRML model from RoboticGen/obo-pcbs,
converted with obo-pcbs' tools/export_glb.py helpers. Each part is one top-level node named
after its id below, with pin 1 at the origin, metres, Y up (glTF), like the board export.

  python3 tools/build_parts_model.py /path/to/obo-pcbs   (then gltf-transform, see
  tools/build_board_model.sh)
"""

import importlib.util
import os
import subprocess
import sys
import tempfile

PCBS = os.path.abspath(sys.argv[1])
OUT = os.path.abspath(sys.argv[2] if len(sys.argv) > 2 else "parts-raw.glb")
KICAD = "/Applications/KiCad/KiCad.app"
CLI = f"{KICAD}/Contents/MacOS/kicad-cli"
LIB = f"{KICAD}/Contents/SharedSupport/3dmodels"

# id -> (model, offset xyz mm, rotate xyz deg)
STEP_PARTS = {
    "BUZZER": ("Buzzer_Beeper.3dshapes/Buzzer_12x9.5RM7.6.step", (0, 0, 0), (0, 0, 0)),
    "BUTTON": ("Button_Switch_THT.3dshapes/SW_PUSH-12mm_Wuerth-430476085716.step", (0, 0, 0), (0, 0, 0)),
    "LDR": ("OptoDevice.3dshapes/R_LDR_4.9x4.2mm_P2.54mm_Vertical.step", (0, 0, 0), (0, 0, 0)),
    "HDR3": ("Connector_PinHeader_2.54mm.3dshapes/PinHeader_1x03_P2.54mm_Vertical.step", (0, 0, 0), (0, 0, 0)),
    "HDR4": ("Connector_PinHeader_2.54mm.3dshapes/PinHeader_1x04_P2.54mm_Vertical.step", (0, 0, 0), (0, 0, 0)),
    "SOCK3": ("Connector_PinSocket_2.54mm.3dshapes/PinSocket_1x03_P2.54mm_Vertical.step", (0, 0, 0), (0, 0, 0)),
}
VRML_PARTS = {"ULTRASONIC": os.path.join(PCBS, "3d-models", "HC-SR04.wrz")}


def load_export_glb():
    spec = importlib.util.spec_from_file_location("export_glb", os.path.join(PCBS, "tools", "export_glb.py"))
    mod = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(mod)
    return mod


def footprint(ref, model, off, rot):
    return f'''	(footprint "sim:{ref}"
		(layer "F.Cu")
		(at 0 0)
		(property "Reference" "{ref}" (at 0 0 0) (layer "F.SilkS") (hide yes) (effects (font (size 1 1) (thickness 0.15))))
		(attr through_hole)
		(model "{LIB}/{model}"
			(offset (xyz {off[0]} {off[1]} {off[2]}))
			(scale (xyz 1 1 1))
			(rotate (xyz {rot[0]} {rot[1]} {rot[2]}))
		)
	)
'''


def main():
    eg = load_export_glb()
    # the obo-play board file supplies a valid KiCad 10 header (layers, setup); its contents are dropped
    src = open(os.path.join(PCBS, "obo-play", "OBO_PLAY_v4.1.kicad_pcb")).read()
    header = src[: src.index("\n\t(footprint")]
    pcb = header + "\n" + "".join(footprint(r, *v) for r, v in STEP_PARTS.items()) + ")\n"
    tmp = tempfile.mkdtemp()
    pcb_path = os.path.join(tmp, "parts.kicad_pcb")
    open(pcb_path, "w").write(pcb)
    raw = os.path.join(tmp, "parts.glb")
    r = subprocess.run([CLI, "pcb", "export", "glb", "-f", "--no-board-body", "--user-origin", "0x0mm", "-o", raw, pcb_path],
                       capture_output=True, text=True)
    if not os.path.exists(raw):
        raise SystemExit(f"kicad-cli failed:\n{r.stdout}{r.stderr}")
    gltf, binary = eg.read_glb(raw)
    eg.realistic_materials(gltf)

    # name each footprint's root node after the part, and add the VRML parts at the origin
    root = gltf["scenes"][gltf.get("scene", 0)]["nodes"][0]
    # kicad-cli names the footprint node; name its mesh nodes too, so they survive flattening
    for n in list(gltf["nodes"]):
        if n.get("name") in STEP_PARTS:
            stack = list(n.get("children", []))
            while stack:
                c = gltf["nodes"][stack.pop()]
                c["name"] = n["name"]
                stack += c.get("children", [])
    cache = {}
    for name, path in VRML_PARTS.items():
        mesh = eg.mesh_from_vrml(gltf, binary, path, cache)
        gltf["nodes"].append({"name": name, "mesh": mesh, "matrix": eg.column_major(eg.TO_GLTF)})
        gltf["nodes"][root].setdefault("children", []).append(len(gltf["nodes"]) - 1)
    eg.write_glb(OUT, gltf, binary)
    names = [n.get("name") for n in gltf["nodes"]]
    print("wrote", OUT, "nodes:", [x for x in names if x in STEP_PARTS or x in VRML_PARTS])


if __name__ == "__main__":
    main()
