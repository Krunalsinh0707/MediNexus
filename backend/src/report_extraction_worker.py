"""Isolated JSON-only extraction worker; never prints document text on errors."""

import json
import sys
from pathlib import Path

from src.report_extraction import DocumentLimitError, _child_limits, extract_document


def main() -> int:
    if len(sys.argv) != 2:
        return 2
    _child_limits()
    try:
        result = extract_document(Path(sys.argv[1]))
    except DocumentLimitError:
        return 3
    except Exception:
        return 4
    sys.stdout.write(json.dumps(result, ensure_ascii=True))
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
