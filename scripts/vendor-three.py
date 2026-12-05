"""Turn Three.js's ES-module build into a plain script that works from file://.

Usage: python scripts/vendor-three.py path/to/three/build

Three.js now ships only as ES modules, and browsers refuse to load module
scripts from a page opened by double-clicking index.html. This wraps
build/three.core.js and build/three.module.js, unchanged, in two functions
and publishes their exports as window.THREE, then writes
assets/vendor/three.js. The page loads it only when the capsule machine first
appears.
"""
import json
import re
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
OUT = ROOT / "assets" / "vendor" / "three.js"
CORE = "'./three.core.js'"


def names(clause):
    """Parse `a, b as c` into [(local, exported)]."""
    pairs = []
    for item in clause.split(","):
        item = item.strip()
        if not item:
            continue
        local, _, exported = item.partition(" as ")
        pairs.append((local.strip(), (exported or local).strip()))
    return pairs


def main(build):
    build = Path(build)
    version = json.loads((build.parent / "package.json").read_text("utf8"))["version"]
    core = (build / "three.core.js").read_text("utf8")
    module = (build / "three.module.js").read_text("utf8")

    export = re.compile(r"^export \{([^}]*)\};\s*$", re.M)
    (core_exports,) = export.findall(core)
    core = export.sub("", core)
    core_return = ", ".join(f"{e}: {l}" for l, e in names(core_exports))

    imported = re.compile(r"^import \{([^}]*)\} from " + re.escape(CORE) + r";\s*$", re.M)
    (module_imports,) = imported.findall(module)
    module = imported.sub("", module)
    reexport = re.compile(r"^export \{([^}]*)\} from " + re.escape(CORE) + r";\s*$", re.M)
    (module_reexports,) = reexport.findall(module)
    module = reexport.sub("", module)
    (module_exports,) = export.findall(module)
    module = export.sub("", module)
    if re.search(r"^\s*(import|export)\b", core + module, re.M):
        raise SystemExit("unexpected import/export left; the build layout changed")

    # `import { A as b }` reads core's export A into the local name b.
    bindings = ", ".join(f"{a}: {b}" for a, b in names(module_imports))
    public = [f"{e}: core.{l}" for l, e in names(module_reexports)]
    public += [f"{e}: {l}" for l, e in names(module_exports)]

    license = core[: core.index("*/") + 2]
    text = (
        f"{license}\n"
        f"// Three.js r{version.split('.')[1]} ({version}), unmodified, wrapped as a plain script by\n"
        "// scripts/vendor-three.py so it also loads from file://. Exposes window.THREE.\n"
        "(function () {\n'use strict';\n"
        f"const core = (function () {{\n{core}\nreturn {{ {core_return} }};\n}})();\n"
        f"window.THREE = (function () {{\nconst {{ {bindings} }} = core;\n{module}\n"
        f"return Object.freeze({{ {', '.join(public)} }});\n}})();\n"
        "})();\n"
    )
    OUT.parent.mkdir(parents=True, exist_ok=True)
    OUT.write_text(text, "utf8", newline="\n")
    print(f"wrote {OUT.relative_to(ROOT)} ({len(text.encode()) // 1024} KB, Three.js {version})")


if __name__ == "__main__":
    if len(sys.argv) != 2:
        raise SystemExit(__doc__)
    main(sys.argv[1])
