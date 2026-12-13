import sys
from pathlib import Path

import pytest

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

from dss.dataset import load_paper_problem  # noqa: E402


@pytest.fixture(scope="session")
def paper():
    return load_paper_problem()
