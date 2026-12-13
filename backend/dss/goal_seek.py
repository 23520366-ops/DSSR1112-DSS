"""Máy đàm phán (goal seeking): nhà cung cấp X cần cải thiện tiêu chí Y bao nhiêu để đứng nhất.

Cách dịch chuyển số mờ (giữ dạng tam giác):
- tiêu chí lợi ích: (l, m, u) → (l+t, m+t, u+t), từng thành phần kẹp tối đa ở trần thang đo (1).
- tiêu chí chi phí: (l, m, u) → (l−t, m−t, u−t), từng thành phần kẹp tối thiểu ở sàn COST_FLOOR
  (không cho về 0 vì chuẩn hóa chi phí chia cho giá trị).
Kẹp từng thành phần theo cùng một hướng nên vẫn giữ l ≤ m ≤ u.

Vì chuẩn hóa tuyến tính chia cho giá trị lớn nhất của cột, khi X vượt mức cao nhất cũ thì điểm
chuẩn hóa của các hãng khác cũng đổi, nên CC không chắc đơn điệu theo t. Do đó không chia đôi
mù trên cả đoạn: quét lưới dày trước, tìm điểm đầu tiên X đứng nhất, rồi mới chia đôi trong ô
lưới đó. Mọi điểm đều tính bằng engine đã kiểm chứng.
"""
from __future__ import annotations

import numpy as np

from .engine import TIE_TOL, Mode, cc_stack, rank_from_cc

SCALE_MAX = 1.0
COST_FLOOR = 0.05
GRID = 400
BISECT_ITERS = 50


def shift_tfn(tfn: np.ndarray, t, ctype: int, cap: float | None = None) -> np.ndarray:
    """Dịch số mờ một đoạn t (vô hướng hoặc mảng) theo hướng tốt hơn.

    cap: trần thang đo của tiêu chí lợi ích (mặc định max(1, u của ô)); seek() truyền
    max(1, u lớn nhất của cả cột) để thang 1–9 cũng dùng được.
    """
    tfn = np.asarray(tfn, float)
    t = np.asarray(t, float)[..., None]
    if ctype == 1:
        cap = max(SCALE_MAX, float(tfn[2])) if cap is None else max(cap, float(tfn[2]))
        return np.minimum(tfn + t, cap)
    floor = min(COST_FLOOR, float(tfn[0]))
    return np.maximum(tfn - t, floor)


def max_shift(tfn: np.ndarray, ctype: int, cap: float | None = None) -> float:
    tfn = np.asarray(tfn, float)
    if ctype == 1:
        c = max(SCALE_MAX, float(tfn[2])) if cap is None else max(cap, float(tfn[2]))
        return c - float(tfn[0])
    return float(tfn[2]) - min(COST_FLOOR, float(tfn[0]))


def _cap(X, j):
    return max(SCALE_MAX, float(np.asarray(X)[:, j, 2].max()))


def _stack(X, i, j, ts, ctype):
    Xs = np.repeat(np.asarray(X, float)[None], len(ts), axis=0)
    Xs[:, i, j, :] = shift_tfn(X[i, j], ts, ctype, _cap(X, j))
    return Xs


def _is_first(cc, i):
    """Đứng nhất rõ ràng: CC của i vượt mọi hãng khác quá ngưỡng hòa điểm của engine,
    để khi chạy lại fuzzy_topsis thì rank của i chắc chắn là 1."""
    others = np.delete(cc, i, axis=-1)
    return cc[..., i] > others.max(axis=-1) + 2 * TIE_TOL


def _opponent(cc, i):
    """Hãng mạnh nhất trong các hãng còn lại (đối thủ cần vượt)."""
    others = [k for k in range(len(cc)) if k != i]
    rk = rank_from_cc(np.asarray(cc))
    return int(others[int(np.argmin(rk[others]))])


def seek(X, w, types, i: int, j: int, mode: Mode = "paper", curve_points: int = 101) -> dict:
    """Tìm t nhỏ nhất để phương án i đứng hạng 1 khi chỉ cải thiện tiêu chí j."""
    X = np.asarray(X, float)
    types = np.asarray(types)
    ctype = int(types[j])
    tmax = max_shift(X[i, j], ctype, _cap(X, j))
    base_cc = cc_stack(X[None], w, types, mode)[0]
    base_rank = rank_from_cc(base_cc)
    leader = _opponent(base_cc, i)
    out = {
        "alternative": i, "criterion": j, "type": ctype, "t_max": tmax,
        "original": X[i, j].tolist(), "leader": leader, "base_cc": base_cc.tolist(),
        "already_first": bool(base_rank[i] == 1),
        "tied_first": bool(base_rank[i] == 1 and not _is_first(base_cc, i)),
        "feasible": False, "t": None, "new_tfn": None, "pct_change_m": None, "cc_after": None,
    }
    ts_curve = np.linspace(0, tmax, curve_points) if tmax > 0 else np.zeros(1)
    curve_cc = cc_stack(_stack(X, i, j, ts_curve, ctype), w, types, mode)
    out["curve"] = {"t": ts_curve.tolist(), "cc": curve_cc.tolist()}
    if out["already_first"]:
        out.update(feasible=True, t=0.0, new_tfn=X[i, j].tolist(), pct_change_m=0.0, cc_after=base_cc.tolist())
        return out
    if tmax <= 0:
        return out
    ts = np.linspace(0, tmax, GRID + 1)
    cc = cc_stack(_stack(X, i, j, ts, ctype), w, types, mode)
    first = np.where(_is_first(cc, i))[0]
    if first.size == 0:
        return out
    k = int(first[0])
    a, b = ts[k - 1], ts[k]
    for _ in range(BISECT_ITERS):
        mid = (a + b) / 2
        c = cc_stack(_stack(X, i, j, [mid], ctype), w, types, mode)[0]
        if _is_first(c, i):
            b = mid
        else:
            a = mid
    new = shift_tfn(X[i, j], b, ctype, _cap(X, j))
    c_after = cc_stack(_stack(X, i, j, [b], ctype), w, types, mode)[0]
    m_old = X[i, j, 1]
    out.update(
        feasible=True, t=float(b), new_tfn=new.tolist(),
        pct_change_m=float((new[1] - m_old) / m_old * 100) if m_old > 0 else None,
        cc_after=c_after.tolist(),
    )
    return out


def seek_all(X, w, types, mode: Mode = "paper") -> list[dict]:
    """Quét mọi cặp (nhà cung cấp chưa đứng nhất, tiêu chí); sắp theo mức dịch chuyển t tăng dần."""
    X = np.asarray(X, float)
    m, n, _ = X.shape
    base_cc = cc_stack(X[None], w, types, mode)[0]
    base_rank = rank_from_cc(base_cc)
    rows = []
    for i in range(m):
        if base_rank[i] == 1:
            continue
        for j in range(n):
            r = seek(X, w, types, i, j, mode, curve_points=2)
            r.pop("curve", None)
            rows.append(r)
    rows.sort(key=lambda r: (not r["feasible"], r["t"] if r["t"] is not None else np.inf))
    return rows
