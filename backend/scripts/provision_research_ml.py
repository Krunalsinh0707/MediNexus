"""Explicit offline artifact provisioning; never deserializes a model.
Usage: python backend/scripts/provision_research_ml.py ZIP PRIVATE_NEW_DESTINATION
The destination's parent must already be private (0700) and operator-owned.
"""
from pathlib import Path
import sys
sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
from src.research_ml.artifacts import extract_package, ResearchUnavailable

if __name__ == '__main__':
    if len(sys.argv) != 3:
        raise SystemExit('Usage: provision_research_ml.py ZIP PRIVATE_NEW_DESTINATION')
    try:
        extract_package(sys.argv[1], sys.argv[2])
    except ResearchUnavailable as exc:
        raise SystemExit(exc.code) from None
    print('Verified package extracted securely; no model deserialized.')
