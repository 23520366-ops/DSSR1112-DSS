"""Phân hệ mô hình: Fuzzy TOPSIS.

Tái hiện đúng cách tính của pyFDM 1.2.3 (`fTOPSIS` với `linear_normalization`
và `vertex_distance`), là cách bài báo Więckowski và cộng sự (2023) đã dùng:

1. Chuẩn hóa tuyến tính
   - tiêu chí lợi ích:  r_ij = (l/u*_j, m/u*_j, u/u*_j), u*_j = max_i u_ij
   - tiêu chí chi phí:  r_ij = (l⁻_j/u, l⁻_j/m, l⁻_j/l), l⁻_j = min_i l_ij
2. Nhân trọng số crisp (đã chuẩn hóa tổng = 1): v_ij = w_j · r_ij
3. Nghiệm lý tưởng
   - mode="paper"   : FPIS = (1,1,1), FNIS = (0,0,0) cho mọi tiêu chí (như pyFDM)
   - mode="dynamic" : FPIS/FNIS là max/min từng thành phần của v theo cột
4. Khoảng cách đỉnh: d(a, b) = sqrt(((l_a-l_b)² + (m_a-m_b)² + (u_a-u_b)²) / 3)
5. D⁺_i = Σ_j d(v_ij, FPIS_j), D⁻_i = Σ_j d(v_ij, FNIS_j)
6. CC_i = D⁻_i / (D⁺_i + D⁻_i); CC càng lớn càng tốt.

Các hàm `*_batch` tính cùng lúc cho nhiều bộ trọng số (dùng cho bản đồ vùng
thắng, độ nhạy) bằng numpy vector hóa.
"""
from __future__ import annotations

from typing import Literal

import numpy as np

from .validate import check_all

Mode = Literal["paper", "dynamic"]
TIE_TOL = 1e-12


class EngineError(ValueError):
    """Lỗi tính toán (mẫu số bằng 0...)."""


def normalize(X: np.ndarray, types: np.ndarray) -> np.ndarray:
    """Bước 1: chuẩn hóa tuyến tính. X dạng (..., m, n, 3), trả về cùng dạng."""
    X = np.asarray(X, dtype=float)
    types = np.asarray(types)
    N = np.zeros_like(X)
    ben = types == 1
    cost = types == -1
    if not np.all(ben | cost):
        raise EngineError("Loại tiêu chí chỉ được là 1 (lợi ích) hoặc -1 (chi phí)")
    if ben.any():
        Xb = X[..., ben, :]
        denom = Xb.max(axis=(-3, -1), keepdims=True)
        if np.any(denom <= 0):
            raise EngineError("Mẫu số chuẩn hóa bằng 0 ở một tiêu chí lợi ích")
        N[..., ben, :] = Xb / denom
    if cost.any():
        Xc = X[..., cost, :]
        num = Xc.min(axis=(-3, -1), keepdims=True)
        rev = Xc[..., ::-1]
        if np.any(rev <= 0):
            raise EngineError("Tiêu chí chi phí có giá trị bằng 0, không thể chia")
        N[..., cost, :] = num / rev
    return N


def cc_stack(Xs: np.ndarray, w: np.ndarray, types: np.ndarray, mode: Mode = "paper") -> np.ndarray:
    """CC cho nhiều ma trận khác nhau cùng một bộ trọng số. Xs: (k, m, n, 3) → (k, m)."""
    wn = _normalize_weights(w)
    V = normalize(Xs, types) * wn[None, None, :, None]
    fpis, fnis = ideals(V, mode)
    dp = _vertex(V, fpis[:, None]).sum(axis=-1)
    dm = _vertex(V, fnis[:, None]).sum(axis=-1)
    tot = dp + dm
    if np.any(tot <= 0):
        raise EngineError("D⁺ + D⁻ bằng 0, không tính được CC")
    return dm / tot


def _normalize_weights(W: np.ndarray) -> np.ndarray:
    W = np.asarray(W, dtype=float)
    if not np.all(np.isfinite(W)) or np.any(W < 0):
        raise EngineError("Trọng số phải là số hữu hạn và không âm")
    s = W.sum(axis=-1, keepdims=True)
    if np.any(s <= 0):
        raise EngineError("Tổng trọng số bằng 0, không thể chuẩn hóa")
    return W / s


def _vertex(a: np.ndarray, b: np.ndarray) -> np.ndarray:
    return np.sqrt(((a - b) ** 2).sum(axis=-1) / 3.0)


def ideals(V: np.ndarray, mode: Mode):
    """V: (..., m, n, 3) → FPIS, FNIS dạng (..., n, 3)."""
    if mode == "paper":
        shape = V.shape[:-3] + V.shape[-2:]
        return np.ones(shape), np.zeros(shape)
    if mode == "dynamic":
        return V.max(axis=-3), V.min(axis=-3)
    raise ValueError(f"mode không hợp lệ: {mode}")


def cc_batch(N: np.ndarray, W: np.ndarray, mode: Mode = "paper") -> np.ndarray:
    """Tính CC cho nhiều bộ trọng số cùng lúc.

    N: ma trận đã chuẩn hóa (m, n, 3); W: (k, n) trọng số (không cần tổng = 1).
    Trả về (k, m).
    """
    W = _normalize_weights(np.atleast_2d(W))
    V = N[None, :, :, :] * W[:, None, :, None]          # (k, m, n, 3)
    fpis, fnis = ideals(V, mode)                          # (k, n, 3)
    dp = _vertex(V, fpis[:, None]).sum(axis=-1)           # (k, m)
    dm = _vertex(V, fnis[:, None]).sum(axis=-1)
    tot = dp + dm
    if np.any(tot <= 0):
        raise EngineError("D⁺ + D⁻ bằng 0, không tính được CC")
    return dm / tot


def rank_from_cc(cc: np.ndarray) -> np.ndarray:
    """Hạng 1 = CC lớn nhất. Hai CC bằng nhau thì hãng đứng trước giữ hạng trước (ổn định)."""
    cc = np.asarray(cc, dtype=float)
    # gom các CC chênh nhau trong TIE_TOL về cùng khóa để thứ tự hòa điểm luôn giữ thứ tự ban đầu
    key = np.round(cc / TIE_TOL) * TIE_TOL
    order = np.argsort(-key, axis=-1, kind="stable")
    rank = np.empty_like(order)
    np.put_along_axis(rank, order, np.arange(1, cc.shape[-1] + 1)[None, :] if cc.ndim > 1
                      else np.arange(1, cc.shape[-1] + 1), axis=-1)
    return rank


def find_ties(cc: np.ndarray, tol: float = TIE_TOL) -> list[tuple[int, int]]:
    cc = np.asarray(cc)
    out = []
    for i in range(len(cc)):
        for k in range(i + 1, len(cc)):
            if abs(cc[i] - cc[k]) <= tol:
                out.append((i, k))
    return out


def fuzzy_topsis(X, w, types, mode: Mode = "paper", validate: bool = True, names=None) -> dict:
    """Chạy Fuzzy TOPSIS cho một bộ trọng số, trả về đủ kết quả trung gian.

    X: (m, n, 3) số mờ tam giác; w: (n,) crisp >= 0; types: (n,) 1 = lợi ích, -1 = chi phí.
    """
    if validate:
        check_all(X, w, types).raise_if_bad()   # kiểm tra trước khi ép kiểu để không cắt cụt âm thầm
    X = np.asarray(X, dtype=float)
    types = np.asarray(types, dtype=int)
    w = np.asarray(w, dtype=float)
    wn = _normalize_weights(w)
    N = normalize(X, types)
    V = N * wn[None, :, None]
    fpis, fnis = ideals(V, mode)
    dp_ij = _vertex(V, fpis[None])
    dm_ij = _vertex(V, fnis[None])
    dp = dp_ij.sum(axis=1)
    dm = dm_ij.sum(axis=1)
    if np.any(dp + dm <= 0):
        raise EngineError("D⁺ + D⁻ bằng 0, không tính được CC")
    cc = dm / (dp + dm)
    ties = find_ties(cc)
    nm = list(names) if names is not None and len(names) == len(cc) else [f"Phương án {i + 1}" for i in range(len(cc))]
    return {
        "mode": mode,
        "weights": wn,
        "normalized": N,
        "weighted": V,
        "fpis": fpis,
        "fnis": fnis,
        "d_plus_ij": dp_ij,
        "d_minus_ij": dm_ij,
        "d_plus": dp,
        "d_minus": dm,
        "cc": cc,
        "rank": rank_from_cc(cc),
        "ties": ties,
        "warnings": [f"{nm[i]} và {nm[k]} có CC bằng nhau; xếp theo thứ tự trong danh sách" for i, k in ties],
    }


def ranking_order(cc, names) -> list[str]:
    """Trả về danh sách tên theo thứ tự từ hạng 1 trở xuống (cùng quy tắc hòa điểm với rank_from_cc)."""
    rank = rank_from_cc(cc)
    return [names[i] for i in np.argsort(rank, kind="stable")]
