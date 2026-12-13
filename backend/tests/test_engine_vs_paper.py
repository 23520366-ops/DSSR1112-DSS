"""GOLDEN TEST: engine phải tái hiện đúng kết quả fTOPSIS của bài báo."""
import numpy as np
import pytest

from dss.dataset import PAPER_CC, PAPER_DROP_CHANGES
from dss.engine import fuzzy_topsis, ranking_order


def test_baseline_rank_and_cc(paper):
    res = fuzzy_topsis(paper.X, paper.weights, paper.types)
    assert list(res["rank"]) == [1, 3, 4, 2]
    assert ranking_order(res["cc"], paper.alt_codes) == ["A1", "A4", "A2", "A3"]
    expected = np.array([PAPER_CC[a] for a in paper.alt_codes])
    assert np.allclose(res["cc"], expected, atol=1e-4)


def test_drop_one_changes_only_c2_c4_c11(paper):
    base = ranking_order(fuzzy_topsis(paper.X, paper.weights, paper.types)["cc"], paper.alt_codes)
    changed = {}
    for j, code in enumerate(paper.crit_codes):
        keep = [k for k in range(len(paper.crit_codes)) if k != j]
        res = fuzzy_topsis(paper.X[:, keep], paper.weights[keep], paper.types[keep])
        order = ranking_order(res["cc"], paper.alt_codes)
        if order != base:
            changed[code] = order
    assert set(changed) == {"C2", "C4", "C11"}
    for code, order in PAPER_DROP_CHANGES.items():
        assert changed[code] == order, code


def test_weights_normalized_inside(paper):
    a = fuzzy_topsis(paper.X, paper.weights, paper.types)["cc"]
    b = fuzzy_topsis(paper.X, paper.weights * 7.3, paper.types)["cc"]
    assert np.allclose(a, b, atol=1e-15)
    assert abs(paper.weights.sum() - 0.999) < 1e-9


@pytest.mark.parametrize("mode", ["paper", "dynamic"])
def test_cc_in_unit_interval(paper, mode):
    cc = fuzzy_topsis(paper.X, paper.weights, paper.types, mode=mode)["cc"]
    assert np.all((cc > 0) & (cc < 1))


def test_dynamic_mode_matches_chapter2_variant(paper):
    """Cách tính FPIS/FNIS động (công thức ở Chương 2 bản cũ) cho A1 > A2 > A4 > A3."""
    res = fuzzy_topsis(paper.X, paper.weights, paper.types, mode="dynamic")
    assert ranking_order(res["cc"], paper.alt_codes) == ["A1", "A2", "A4", "A3"]
