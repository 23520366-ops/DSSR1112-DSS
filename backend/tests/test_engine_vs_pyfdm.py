"""Engine tự viết phải trùng pyFDM fTOPSIS tới 1e-9."""
import numpy as np
import pyfdm

from dss.engine import cc_batch, fuzzy_topsis, normalize


def _pyfdm_cc(X, w, types):
    w = np.asarray(w, float) / np.sum(w)
    return pyfdm.methods.fTOPSIS()(X, w, types)


def test_baseline_equals_pyfdm(paper):
    ours = fuzzy_topsis(paper.X, paper.weights, paper.types)["cc"]
    ref = _pyfdm_cc(paper.X, paper.weights, paper.types)
    assert np.allclose(ours, ref, atol=1e-9, rtol=0)


def test_200_random_weight_sets_equal_pyfdm(paper):
    rng = np.random.default_rng(42)
    W = rng.dirichlet(np.ones(len(paper.weights)), size=200)
    batch = cc_batch(normalize(paper.X, paper.types), W)
    for k, w in enumerate(W):
        ref = _pyfdm_cc(paper.X, w, paper.types)
        assert np.allclose(fuzzy_topsis(paper.X, w, paper.types)["cc"], ref, atol=1e-9, rtol=0)
        assert np.allclose(batch[k], ref, atol=1e-9, rtol=0)


def test_random_types_equal_pyfdm(paper):
    rng = np.random.default_rng(7)
    for _ in range(30):
        types = rng.choice([1, -1], size=len(paper.weights))
        w = rng.random(len(paper.weights))
        ours = fuzzy_topsis(paper.X, w, types)["cc"]
        assert np.allclose(ours, _pyfdm_cc(paper.X, w, types), atol=1e-9, rtol=0)


def test_intermediate_matrices_equal_pyfdm(paper):
    m = pyfdm.methods.fTOPSIS()
    w = paper.weights / paper.weights.sum()
    m(paper.X, w, paper.types)
    steps = {k: np.asarray(v) for k, v in _intermediates(m).items()}
    ours = fuzzy_topsis(paper.X, paper.weights, paper.types)
    assert np.allclose(ours["normalized"], steps["normalized"], atol=1e-12)
    assert np.allclose(ours["weighted"], steps["weighted"], atol=1e-12)
    assert np.allclose(ours["fpis"], steps["fpis"]) and np.allclose(ours["fnis"], steps["fnis"])
    assert np.allclose(ours["d_plus"], steps["d_plus"], atol=1e-12)
    assert np.allclose(ours["d_minus"], steps["d_minus"], atol=1e-12)


def _intermediates(method):
    """Lấy các bước trung gian pyFDM ghi lại (tên bước theo f_topsis.py)."""
    raw = method.intermediate_results
    items = raw.items() if isinstance(raw, dict) else [(getattr(r, "name", r[0] if isinstance(r, (list, tuple)) else str(r)),
                                                       getattr(r, "value", getattr(r, "data", r[1] if isinstance(r, (list, tuple)) else None))) for r in raw]
    out = {}
    for name, val in items:
        if isinstance(val, dict):
            val = val.get("value", val.get("data", val))
        key = {"Normalized fuzzy decision matrix": "normalized", "Weighted normalized matrix": "weighted",
               "Fuzzy Positive Ideal Solution (FPIS)": "fpis", "Fuzzy Negative Ideal Solution (FNIS)": "fnis",
               "Distance to FPIS": "d_plus", "Distance to FNIS": "d_minus"}.get(name)
        if key:
            out[key] = val
    return out
