"""Kiểm tra hợp lệ dữ liệu đầu vào trước khi đưa vào mô hình Fuzzy TOPSIS.

Mọi lỗi được gom lại thành danh sách để giao diện tô đỏ đúng ô và hiện lý do,
thay vì dừng ở lỗi đầu tiên.
"""
from __future__ import annotations

from dataclasses import dataclass, field

import numpy as np


class DataError(ValueError):
    """Dữ liệu không hợp lệ. Thuộc tính `issues` chứa danh sách lỗi chi tiết."""

    def __init__(self, issues: list["Issue"]):
        self.issues = issues
        super().__init__("; ".join(i.message for i in issues) or "Dữ liệu không hợp lệ")


@dataclass
class Issue:
    code: str               # mã lỗi ngắn, ví dụ "order", "nan", "range"
    message: str            # câu giải thích tiếng Việt
    row: int | None = None  # chỉ số phương án (nhà cung cấp)
    col: int | None = None  # chỉ số tiêu chí

    def to_dict(self) -> dict:
        return {"code": self.code, "message": self.message, "row": self.row, "col": self.col}


@dataclass
class Report:
    issues: list[Issue] = field(default_factory=list)

    @property
    def ok(self) -> bool:
        return not self.issues

    def raise_if_bad(self) -> None:
        if self.issues:
            raise DataError(self.issues)


def _vn(x: float) -> str:
    """Số kiểu Việt Nam: 0,5 thay cho 0.5."""
    return f"{x:g}".replace(".", ",")


def check_matrix(X, alternatives=None, criteria=None) -> Report:
    """Kiểm tra ma trận mờ (m, n, 3): đủ ô, là số hữu hạn, không âm, l <= m <= u."""
    rep = Report()
    try:
        X = np.asarray(X, dtype=float)
    except (TypeError, ValueError):
        rep.issues.append(Issue("type", "Ma trận chứa giá trị không phải số"))
        return rep
    if X.ndim != 3 or X.shape[2] != 3:
        rep.issues.append(Issue("shape", f"Ma trận phải có dạng (m, n, 3), nhận được {X.shape}"))
        return rep
    m, n, _ = X.shape
    if m < 2:
        rep.issues.append(Issue("shape", "Cần ít nhất 2 nhà cung cấp để so sánh"))
    if n < 1:
        rep.issues.append(Issue("shape", "Cần ít nhất 1 tiêu chí"))
    an = list(alternatives) if alternatives is not None and len(alternatives) == m else [f"A{i + 1}" for i in range(m)]
    cn = list(criteria) if criteria is not None and len(criteria) == n else [f"C{j + 1}" for j in range(n)]
    for i in range(m):
        for j in range(n):
            l, mid, u = X[i, j]
            where = f"Ô {cn[j]} · {an[i]}"
            if not np.all(np.isfinite(X[i, j])):
                rep.issues.append(Issue("nan", f"{where}: trống hoặc không phải số, nhập số từ 0 đến 1", i, j))
                continue
            if min(l, mid, u) < 0:
                rep.issues.append(Issue("negative", f"{where}: giá trị âm, nhập số từ 0 trở lên", i, j))
            if not (l <= mid <= u):
                rep.issues.append(Issue("order", f"{where}: cần l ≤ m ≤ u, đang là ({_vn(l)}; {_vn(mid)}; {_vn(u)})", i, j))
    return rep


def check_weights(w, n: int) -> Report:
    rep = Report()
    try:
        w = np.asarray(w, dtype=float)
    except (TypeError, ValueError):
        rep.issues.append(Issue("type", "Trọng số chứa giá trị không phải số"))
        return rep
    if w.shape != (n,):
        rep.issues.append(Issue("shape", f"Cần {n} trọng số dạng một hàng, nhận được dạng {w.shape}"))
        return rep
    bad = ~np.isfinite(w)
    for j in np.where(bad)[0]:
        rep.issues.append(Issue("nan", f"Trọng số tiêu chí thứ {j + 1} bị trống hoặc không phải số", None, int(j)))
    if bad.any():
        return rep
    for j in np.where(w < 0)[0]:
        rep.issues.append(Issue("negative", f"Trọng số tiêu chí thứ {j + 1} bị âm", None, int(j)))
    if not (w < 0).any() and w.sum() <= 0:
        rep.issues.append(Issue("zero_sum", "Tổng trọng số phải lớn hơn 0 để chuẩn hóa"))
    return rep


def check_types(types, n: int) -> Report:
    rep = Report()
    try:
        t = np.asarray(types, dtype=object)
    except ValueError:
        rep.issues.append(Issue("type", "Danh sách loại tiêu chí không hợp lệ"))
        return rep
    if t.shape != (n,):
        rep.issues.append(Issue("shape", f"Cần {n} loại tiêu chí dạng một hàng, nhận được dạng {t.shape}"))
        return rep
    bad = [j for j, v in enumerate(t)
           if isinstance(v, (bool, np.bool_)) or not isinstance(v, (int, float, np.integer, np.floating))
           or v not in (1, -1)]
    for j in bad:
        rep.issues.append(Issue("type", f"Loại tiêu chí thứ {j + 1} phải là 1 (lợi ích) hoặc -1 (chi phí)", None, j))
    return rep


def check_all(X, w, types, alternatives=None, criteria=None) -> Report:
    rep = check_matrix(X, alternatives, criteria)
    if rep.issues and any(i.code in ("shape", "type") for i in rep.issues):
        return rep
    n = np.asarray(X).shape[1]
    rep.issues += check_weights(w, n).issues
    rep.issues += check_types(types, n).issues
    if check_types(types, n).ok:
        X = np.asarray(X, dtype=float)
        t = np.asarray(types)
        cn = list(criteria) if criteria is not None and len(criteria) == n else [f"C{j + 1}" for j in range(n)]
        for j in range(n):
            col = X[:, j, :]
            if not np.all(np.isfinite(col)):
                continue
            if t[j] == 1 and col.max() <= 0:
                rep.issues.append(Issue("div0", f"Tiêu chí {cn[j]}: mọi nhà cung cấp đều 0 điểm nên không chuẩn hóa được", None, j))
            if t[j] == -1:
                for i in np.where(col.min(axis=1) <= 0)[0]:
                    rep.issues.append(Issue("div0", f"Tiêu chí {cn[j]} là loại chi phí nên điểm phải lớn hơn 0 (công thức chia cho điểm)", int(i), j))
    return rep
