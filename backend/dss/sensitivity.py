"""Phân tích độ nhạy: loại từng tiêu chí, bản đồ vùng thắng, ngưỡng đảo hạng, Monte Carlo.

Mọi phép tính đều gọi lại engine đã kiểm chứng (không dùng công thức xấp xỉ).
"""
from __future__ import annotations

import numpy as np

from .engine import Mode, cc_batch, fuzzy_topsis, normalize, rank_from_cc


def _winner(cc: np.ndarray) -> np.ndarray:
    """Hãng hạng 1 theo đúng quy tắc hòa điểm của engine (rank_from_cc)."""
    return np.argmin(rank_from_cc(cc), axis=-1)


def drop_one(X, w, types, mode: Mode = "paper") -> dict:
    """Loại lần lượt từng tiêu chí (cách phân tích của bài báo)."""
    X = np.asarray(X, float)
    w = np.asarray(w, float)
    types = np.asarray(types)
    base = fuzzy_topsis(X, w, types, mode)
    base_rank = base["rank"]
    rows = []
    n = X.shape[1]
    for j in range(n):
        keep = [k for k in range(n) if k != j]
        if w[keep].sum() <= 0:
            rows.append({"criterion": j, "cc": None, "rank": None, "changed": False, "winner_changed": False, "skipped": True})
            continue
        res = fuzzy_topsis(X[:, keep], w[keep], types[keep], mode, validate=False)
        rows.append({
            "criterion": j,
            "cc": res["cc"],
            "rank": res["rank"],
            "changed": bool(np.any(res["rank"] != base_rank)),
            "winner_changed": int(np.argmin(res["rank"])) != int(np.argmin(base_rank)),
            "skipped": False,
        })
    return {"base_cc": base["cc"], "base_rank": base_rank, "rows": rows}


def scale_weights(w: np.ndarray, groups: list[list[int]], factors: np.ndarray) -> np.ndarray:
    """Nhân trọng số của từng nhóm tiêu chí với hệ số tương ứng.

    factors: (k, len(groups)) → trả về (k, n), chưa chuẩn hóa (engine tự chuẩn hóa).
    """
    factors = np.atleast_2d(factors)
    W = np.repeat(np.asarray(w, float)[None, :], factors.shape[0], axis=0)
    for g, idx in enumerate(groups):
        W[:, idx] *= factors[:, [g]]
    return W


def winner_map(X, w, types, idx_x: list[int], idx_y: list[int], lo: float = 0.0, hi: float = 3.0,
               steps: int = 50, mode: Mode = "paper") -> dict:
    """Bản đồ vùng thắng: lưới hệ số nhân trọng số của hai tiêu chí/nhóm tiêu chí.

    Trục X nhân trọng số các tiêu chí trong idx_x, trục Y nhân idx_y; trọng số còn lại giữ
    nguyên rồi chuẩn hóa lại tổng = 1. Ô nào toàn bộ trọng số bằng 0 thì đánh dấu -1.
    """
    if set(idx_x) & set(idx_y):
        raise ValueError("Hai trục phải là hai tiêu chí (nhóm) khác nhau")
    xs = np.linspace(lo, hi, steps)
    ys = np.linspace(lo, hi, steps)
    gx, gy = np.meshgrid(xs, ys)                      # gy theo hàng, gx theo cột
    F = np.stack([gx.ravel(), gy.ravel()], axis=1)
    W = scale_weights(w, [idx_x, idx_y], F)
    valid = W.sum(axis=1) > 0
    N = normalize(np.asarray(X, float), types)
    cc = np.full((len(W), N.shape[0]), np.nan)
    cc[valid] = cc_batch(N, W[valid], mode)
    srt = np.sort(np.nan_to_num(cc, nan=-1), axis=1)
    winner = np.where(valid, _winner(np.nan_to_num(cc, nan=-1)), -1)
    gap = np.where(valid, srt[:, -1] - srt[:, -2], np.nan)
    # cùng định nghĩa với explain_result: chênh lệch so với CC của hãng hạng 2
    rel_gap = np.where(valid, np.where(srt[:, -2] > 0, gap / np.where(srt[:, -2] > 0, srt[:, -2], 1), 0.0), np.nan)
    return {
        "xs": xs, "ys": ys,
        "winner": winner.reshape(steps, steps),
        "gap": gap.reshape(steps, steps),
        "rel_gap": rel_gap.reshape(steps, steps),
        "cc": cc.reshape(steps, steps, -1),
    }


def winner_share(winner_grid: np.ndarray, m: int) -> np.ndarray:
    g = winner_grid[winner_grid >= 0]
    return np.array([(g == i).mean() if g.size else 0 for i in range(m)])


def _winner_at(N, w, types, j, f, mode):
    W = np.asarray(w, float).copy()
    W[j] *= f
    return int(_winner(cc_batch(N, W[None], mode))[0])


def rank_reversal(X, w, types, max_factor: float = 10.0, grid: int = 400, mode: Mode = "paper") -> list[dict]:
    """Ngưỡng đảo hạng từng tiêu chí (dữ liệu cho biểu đồ tornado).

    Với mỗi tiêu chí j, nhân w_j với hệ số f (các trọng số khác giữ nguyên, rồi chuẩn hóa).
    Tìm f nhỏ nhất < 1 và f lớn nhất > 1 mà hãng đứng nhất chưa đổi (quét lưới rồi chia đôi).
    """
    X = np.asarray(X, float)
    w = np.asarray(w, float)
    N = normalize(X, types)
    base_w = int(_winner(cc_batch(N, w[None], mode))[0])
    out = []
    n = len(w)
    for j in range(n):
        down = np.linspace(1.0, 0.0, grid // 2)
        up = np.linspace(1.0, max_factor, grid)
        res = {"criterion": j, "base_weight": float(w[j] / w.sum()), "winner": base_w,
               "lower": None, "lower_winner": None, "upper": None, "upper_winner": None}
        for side, seq in (("lower", down), ("upper", up)):
            F = seq
            W = np.repeat(w[None, :], len(F), axis=0)
            W[:, j] *= F
            ok = W.sum(axis=1) > 0
            win = np.full(len(F), -1)
            win[ok] = _winner(cc_batch(N, W[ok], mode))
            flip = np.where(ok & (win != base_w))[0]
            if flip.size == 0:
                continue
            k = flip[0]
            a, b = F[k - 1], F[k]              # a còn giữ, b đã đổi
            for _ in range(40):
                mid = (a + b) / 2
                if mid * w[j] + (w.sum() - w[j]) <= 0 or _winner_at(N, w, types, j, mid, mode) == base_w:
                    a = mid
                else:
                    b = mid
            res[side] = float(b)
            res[f"{side}_winner"] = _winner_at(N, w, types, j, b, mode)
        out.append(res)
    return out


def monte_carlo(X, w, types, spread: float = 0.2, runs: int = 1000, seed: int = 42, mode: Mode = "paper") -> dict:
    """Nhiễu mỗi trọng số ngẫu nhiên đều trong [1-spread, 1+spread] lần, đếm tỉ lệ mỗi hãng đứng nhất."""
    rng = np.random.default_rng(seed)
    w = np.asarray(w, float)
    F = rng.uniform(1 - spread, 1 + spread, size=(runs, len(w)))
    W = w[None, :] * F
    N = normalize(np.asarray(X, float), types)
    cc = cc_batch(N, W, mode)
    win = _winner(cc)
    m = N.shape[0]
    ranks = rank_from_cc(cc)
    return {
        "spread": spread, "runs": runs, "seed": seed,
        "win_share": np.array([(win == i).mean() for i in range(m)]),
        "mean_rank": ranks.mean(axis=0),
    }
