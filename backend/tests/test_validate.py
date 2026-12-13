import numpy as np
import pytest

from dss.engine import EngineError, fuzzy_topsis, normalize
from dss.validate import DataError, check_all, check_matrix, check_types, check_weights


def test_paper_data_is_valid(paper):
    assert check_all(paper.X, paper.weights, paper.types).ok


def test_order_violation_flagged_with_cell(paper):
    X = paper.X.copy()
    X[1, 4] = [0.6, 0.5, 0.7]
    rep = check_matrix(X)
    assert not rep.ok
    assert (rep.issues[0].code, rep.issues[0].row, rep.issues[0].col) == ("order", 1, 4)


def test_nan_and_negative(paper):
    X = paper.X.copy()
    X[0, 0, 1] = np.nan
    X[2, 3] = [-0.1, 0.2, 0.3]
    codes = {i.code for i in check_matrix(X).issues}
    assert {"nan", "negative"} <= codes


def test_shape_errors():
    assert check_matrix(np.zeros((3, 4))).issues[0].code == "shape"
    assert check_matrix(np.zeros((1, 2, 3))).issues[0].code == "shape"
    assert check_matrix([["a"]]).issues[0].code in ("type", "shape")


def test_weights():
    assert check_weights([0, 0, 0], 3).issues[0].code == "zero_sum"
    assert check_weights([1, -1, 2], 3).issues[0].code == "negative"
    assert check_weights([1, 2], 3).issues[0].code == "shape"
    assert check_weights([1, np.nan, 2], 3).issues[0].code == "nan"


def test_types():
    assert check_types([1, 0, -1], 3).issues[0].code == "type"
    assert check_types([1, -1], 3).issues[0].code == "shape"


def test_engine_raises_on_bad_input(paper):
    with pytest.raises(DataError):
        fuzzy_topsis(paper.X, np.zeros(15), paper.types)
    X = paper.X.copy()
    X[:, 12] = 0.0                     # C13 là chi phí → chia cho 0
    with pytest.raises(DataError):
        fuzzy_topsis(X, paper.weights, paper.types)
    with pytest.raises(EngineError):
        normalize(X, paper.types)


def test_all_zero_benefit_column(paper):
    X = paper.X.copy()
    X[:, 0] = 0.0
    rep = check_all(X, paper.weights, paper.types)
    assert any(i.code == "div0" for i in rep.issues)


def test_ties_are_stable_and_warned(paper):
    X = paper.X.copy()
    X[3] = X[0]                        # A4 giống hệt A1
    res = fuzzy_topsis(X, paper.weights, paper.types)
    assert res["ties"] == [(0, 3)]
    assert res["rank"][0] < res["rank"][3]
    assert res["warnings"]


def test_identical_alternatives_paper_mode_ok():
    X = np.tile(np.array([0.2, 0.5, 0.8]), (3, 2, 1))
    res = fuzzy_topsis(X, [1, 1], [1, 1])
    assert np.allclose(res["cc"], res["cc"][0])


def test_float_or_bool_types_rejected(paper):
    t = paper.types.astype(float)
    t[0] = 1.5
    with pytest.raises(DataError):
        fuzzy_topsis(paper.X, paper.weights, t)
    t2 = [True] + list(paper.types[1:])
    with pytest.raises(DataError):
        fuzzy_topsis(paper.X, paper.weights, t2)


def test_negative_weight_message_not_zero_sum():
    codes = [i.code for i in check_weights([-1, 0, 0], 3).issues]
    assert codes == ["negative"]


def test_div0_collected_even_with_other_errors(paper):
    X = paper.X.copy()
    X[0, 0] = [0.6, 0.5, 0.7]          # lỗi thứ tự ở C1
    X[2, 12] = [0.0, 0.1, 0.2]         # C13 chi phí có số 0
    codes = {(i.code, i.row, i.col) for i in check_all(X, paper.weights, paper.types).issues}
    assert ("order", 0, 0) in codes and ("div0", 2, 12) in codes


def test_tie_within_tolerance_keeps_original_order():
    from dss.engine import rank_from_cc, ranking_order
    cc = np.array([0.5, 0.5 + 1e-15, 0.2])
    assert list(rank_from_cc(cc)) == [1, 2, 3]
    assert ranking_order(cc, ["a", "b", "c"]) == ["a", "b", "c"]


def test_dynamic_identical_alternatives_raises():
    X = np.tile(np.array([0.2, 0.5, 0.8]), (3, 2, 1))
    with pytest.raises(EngineError):
        fuzzy_topsis(X, [1, 1], [1, 1], mode="dynamic")


def test_invalid_mode_and_types_in_normalize(paper):
    with pytest.raises(ValueError):
        fuzzy_topsis(paper.X, paper.weights, paper.types, mode="abc")
    with pytest.raises(EngineError):
        normalize(paper.X, np.zeros(15))


def test_scale_1_to_9_and_single_criterion():
    X = np.array([[[1, 3, 5]], [[5, 7, 9]]], float)
    res = fuzzy_topsis(X, [1], [1])
    assert list(res["rank"]) == [2, 1]
    res = fuzzy_topsis(X, [1], [-1])
    assert list(res["rank"]) == [1, 2]


def test_dataset_integrity(paper):
    assert paper.X.shape == (4, 15, 3) and not np.isnan(paper.X).any()
    assert sorted(j for v in paper.group_index().values() for j in v) == list(range(15))
    with pytest.raises(ValueError):
        paper.X[0, 0, 0] = 9          # dữ liệu gốc chỉ đọc
