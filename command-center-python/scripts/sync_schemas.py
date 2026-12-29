"""Copy the schemas of the modelled contracts from the SDK's contract bundle.

python scripts/sync_schemas.py            write the copies
python scripts/sync_schemas.py --check    fail when a copy differs
"""

from __future__ import annotations

import json
import sys
from pathlib import Path

from mainsequence_command_center.contracts import SCHEMA_FILES

PACKAGE = Path(__file__).resolve().parent.parent
BUNDLE = PACKAGE.parent / "command-center-sdk" / "contracts"
COPIES = PACKAGE / "src" / "mainsequence_command_center" / "schemas"


def expected_schemas() -> dict[str, bytes]:
    manifest = json.loads((BUNDLE / "manifest.json").read_text(encoding="utf-8"))
    files = {entry["contract"]: entry["file"] for entry in manifest["schemas"]}
    return {
        name: (BUNDLE / files[contract]).read_bytes() for contract, name in SCHEMA_FILES.items()
    }


def drifted_schemas() -> list[str]:
    expected = expected_schemas()
    copies = {path.name: path.read_bytes() for path in COPIES.glob("*.json")}
    return sorted(
        name for name in expected.keys() | copies.keys() if expected.get(name) != copies.get(name)
    )


def main(arguments: list[str]) -> int:
    drifted = drifted_schemas()
    if "--check" in arguments:
        if drifted:
            print(
                f"Run python scripts/sync_schemas.py: {', '.join(drifted)} differ from the SDK's."
            )
        return 1 if drifted else 0
    COPIES.mkdir(exist_ok=True)
    expected = expected_schemas()
    for name in drifted:
        if name in expected:
            (COPIES / name).write_bytes(expected[name])
        else:
            (COPIES / name).unlink()
        print(f"Updated {name}.")
    return 0


if __name__ == "__main__":
    sys.exit(main(sys.argv[1:]))
