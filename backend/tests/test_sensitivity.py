import numpy as np

from dss import goal_seek as G
from dss import sensitivity as S
from dss.engine import cc_stack, fuzzy_topsis


def test_drop_one_matches_paper(paper):
    r = S.drop_one(paper.X, paper.weights, paper.types)
    changed = [paper.crit_codes[row["criterion"]] for row in r["rows"] if row["changed"]]
    assert changed == ["C2", "C4", "C11"]
    winners = [paper.crit_codes[row["criterion"]] for row in r["rows"] if row["winner_changed"]]
    assert winners == ["C2", "C11"]


def test_winner_map_shape_and_center(paper):
    wm = S.winner_map(paper.X, paper.weights, paper.types, [1], [3], 0, 3, 31)
    assert wm["winner"].shape == (31, 31)
    # hệ số (1, 1) = trọng số gốc → A1 thắng
    k = int(np.argmin(np.abs(wm["xs"] - 1)))
    assert np.isclose(wm["xs"][k], 1.0)
    assert wm["winner"][k, k] == 0
    assert np.allclose(wm["cc"][k, k], fuzzy_topsis(paper.X, paper.weights, paper.types)["cc"])
    # trục C2 về 0 nghĩa là loại C2 → A2 thắng (khớp drop-one)
    assert wm["winner"][k, 0] == 1


def test_winner_map_cells_match_engine(paper):
    wm = S.winner_map(paper.X, paper.weights, paper.types, [0, 1, 2], [10], 0, 3, 9)
    rng = np.random.default_rng(1)
    for _ in range(10):
        r, c = rng.integers(0, 9, 2)
        w = paper.weights.copy()
        w[[0, 1, 2]] *= wm["xs"][c]
        w[10] *= wm["ys"][r]
        if w.sum() == 0:
            continue
        assert np.allclose(wm["cc"][r, c], fuzzy_topsis(paper.X, w, paper.types)["cc"])


def test_winner_map_all_zero_cell_marked():
    X = np.array([[[0.1, 0.2, 0.3], [0.4, 0.5, 0.6]], [[0.3, 0.4, 0.5], [0.1, 0.2, 0.3]]])
    wm = S.winner_map(X, [1, 1], [1, 1], [0], [1], 0, 1, 3)
    assert wm["winner"][0, 0] == -1
    assert np.isnan(wm["gap"][0, 0])


def test_rank_reversal_thresholds_are_real(paper):
    rows = S.rank_reversal(paper.X, paper.weights, paper.types)
    for r in rows:
        for side in ("lower", "upper"):
            f = r[side]
            if f is None:
                continue
            w = paper.weights.copy()
            w[r["criterion"]] *= f
            assert int(np.argmax(fuzzy_topsis(paper.X, w, paper.types)["cc"])) != r["winner"]
            w2 = paper.weights.copy()
            w2[r["criterion"]] *= (f + (1e-6 if side == "lower" else -1e-6))
            assert int(np.argmax(fuzzy_topsis(paper.X, w2, paper.types)["cc"])) == r["winner"]
    c2 = rows[1]
    assert c2["lower"] is not None and 0 < c2["lower"] < 1 and c2["lower_winner"] == 1


def test_monte_carlo_reproducible(paper):
    a = S.monte_carlo(paper.X, paper.weights, paper.types, 0.2, 500, seed=3)
    b = S.monte_carlo(paper.X, paper.weights, paper.types, 0.2, 500, seed=3)
    assert np.array_equal(a["win_share"], b["win_share"])
    assert np.isclose(a["win_share"].sum(), 1)


def test_shift_tfn_keeps_order():
    for ctype in (1, -1):
        for t in np.linspace(0, 1.2, 25):
            s = G.shift_tfn([0.2, 0.5, 0.9], t, ctype)
            assert s[0] <= s[1] <= s[2]
            assert s.min() >= (G.COST_FLOOR if ctype == -1 else 0) - 1e-12
            assert s.max() <= 1 + 1e-12


def test_goal_seek_a2_c2(paper):
    r = G.seek(paper.X, paper.weights, paper.types, 1, 1)
    assert r["feasible"] and not r["already_first"]
    X = paper.X.copy()
    X[1, 1] = r["new_tfn"]
    res = fuzzy_topsis(X, paper.weights, paper.types)
    assert res["rank"][1] == 1 and not res["ties"]    # ở mức tìm được, A2 đứng nhất rõ ràng
    X[1, 1] = G.shift_tfn(paper.X[1, 1], r["t"] - 1e-6, 1)
    assert np.argmax(fuzzy_topsis(X, paper.weights, paper.types)["cc"]) != 1   # thiếu một chút thì chưa


def test_goal_seek_infeasible_reported(paper):
    # A3 chỉ cải thiện C3 (trọng số 0.012) không thể lên nhất
    r = G.seek(paper.X, paper.weights, paper.types, 2, 2)
    assert not r["feasible"] and r["t"] is None


def test_goal_seek_cost_criterion_moves_down(paper):
    r = G.seek(paper.X, paper.weights, paper.types, 3, 12)
    assert r["type"] == -1
    assert r["curve"]["t"][0] == 0
    assert r["curve"]["cc"][-1][3] > r["curve"]["cc"][0][3]   # giảm thời gian giao hàng làm A4 tốt lên


def test_goal_seek_leader_already_first(paper):
    r = G.seek(paper.X, paper.weights, paper.types, 0, 0)
    assert r["already_first"] and r["t"] == 0


def test_seek_all_sorted_and_consistent(paper):
    rows = G.seek_all(paper.X, paper.weights, paper.types)
    assert len(rows) == 3 * 15
    feas = [r["t"] for r in rows if r["feasible"]]
    assert feas == sorted(feas)
    best = rows[0]
    assert (best["alternative"], best["criterion"]) == (1, 1)   # A2 – C2 cần ít nhất


def test_cc_stack_matches_single(paper):
    Xs = np.stack([paper.X, paper.X * 0.9])
    cc = cc_stack(Xs, paper.weights, paper.types)
    assert np.allclose(cc[0], fuzzy_topsis(paper.X, paper.weights, paper.types)["cc"])
    assert np.allclose(cc[1], fuzzy_topsis(paper.X * 0.9, paper.weights, paper.types)["cc"])


def test_rank_reversal_single_criterion_full_weight(paper):
    w = np.zeros(15)
    w[10] = 1.0
    rows = S.rank_reversal(paper.X, w, paper.types)       # không được lỗi tổng trọng số = 0
    assert len(rows) == 15
    r = S.drop_one(paper.X, w, paper.types)
    assert r["rows"][10]["skipped"] and r["rows"][10]["winner_changed"] is False


def test_dynamic_mode_sensitivity_and_seek(paper):
    d = S.drop_one(paper.X, paper.weights, paper.types, mode="dynamic")
    assert len(d["rows"]) == 15 and list(d["base_rank"]) == [1, 2, 4, 3]
    wm = S.winner_map(paper.X, paper.weights, paper.types, [1], [3], 0, 3, 11, mode="dynamic")
    assert wm["winner"].shape == (11, 11)
    r = G.seek(paper.X, paper.weights, paper.types, 1, 1, mode="dynamic")
    assert r["feasible"] and not r["already_first"]
    X = paper.X.copy()
    X[1, 1] = r["new_tfn"]
    assert fuzzy_topsis(X, paper.weights, paper.types, mode="dynamic")["rank"][1] == 1


def test_seek_with_zero_middle_value_explains(paper):
    from dss.explain import explain_seek
    X = paper.X.copy()
    X[2, 1] = [0.0, 0.0, 0.0]
    r = G.seek(X, paper.weights, paper.types, 2, 1)
    txt = explain_seek(r, paper.alt_codes, paper.crit_codes, paper.crit_codes)
    assert "A3" in txt and "None" not in txt


def test_tied_leaders(paper):
    from dss.explain import explain_pair, explain_seek
    X = paper.X.copy()
    X[3] = X[0]
    r = G.seek(X, paper.weights, paper.types, 0, 0)
    assert r["already_first"] and r["tied_first"] and r["leader"] == 3
    assert "A4" in explain_seek(r, paper.alt_codes, paper.crit_codes, paper.crit_codes)
    rows = G.seek_all(X, paper.weights, paper.types)
    assert all(row["alternative"] != 0 for row in rows)
    res = fuzzy_topsis(X, paper.weights, paper.types)
    assert "tương đương" in explain_pair(res, 0, 3, paper.alt_codes, paper.crit_codes, paper.crit_codes)


def test_explain_winner_map_no_change():
    from dss.explain import explain_winner_map
    wm = {"xs": np.linspace(0, 3, 3), "ys": np.linspace(0, 3, 3), "winner": np.zeros((3, 3), int)}
    assert "không có hãng nào" in explain_winner_map(wm, ["A1", "A2"], 0, "X", "Y")


def test_seek_cap_uses_column_max():
    X = np.array([[[1, 2, 3]], [[5, 7, 9]]], float)
    r = G.seek(X, [1], [1], 0, 0)
    assert r["feasible"] and r["new_tfn"][2] <= 9
