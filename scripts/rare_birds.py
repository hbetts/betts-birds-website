"""Write src/data/rare.json: birds hardly ever recorded near Kampala, which the
website holds to a stricter rule (src/lib/rules.ts).

  python scripts/rare_birds.py

Same list and same limit as Bird Frame's (RARE_RECORDS in emulator/listen.py).
Run it again after remaking ../emulator/near_kampala.json."""
import json
from pathlib import Path

HERE = Path(__file__).resolve().parent
RARE_RECORDS = 25
near = json.loads((HERE.parent.parent / "emulator" / "near_kampala.json").read_text(encoding="utf-8"))["species"]
rare = sorted(sci for sci, n in near.items() if n < RARE_RECORDS)
(HERE.parent / "src" / "data" / "rare.json").write_text(json.dumps(rare, indent=0) + "\n", encoding="utf-8", newline="\n")
print(f"{len(rare)} of {len(near)} birds are rare near Kampala")
