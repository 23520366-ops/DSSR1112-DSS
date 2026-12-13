"""Nạp dữ liệu gốc của bài báo (Bảng 1, Bảng 2) từ các file CSV trong dss/data."""
from __future__ import annotations

import csv
from dataclasses import dataclass, field
from pathlib import Path

import numpy as np

DATA_DIR = Path(__file__).parent / "data"

GROUPS = ["Kinh tế", "Môi trường", "Xã hội", "Kỹ thuật", "Dịch vụ"]

# Kết quả công bố trong bài báo (Bảng 3, fTOPSIS), dùng để đối chiếu
PAPER_CC = {"A1": 0.0451, "A2": 0.0429, "A3": 0.0397, "A4": 0.0435}
PAPER_RANK = {"A1": 1, "A2": 3, "A3": 4, "A4": 2}
# Thứ tự sau khi loại từng tiêu chí, theo mô tả của bài báo (chỉ đổi ở C2, C4, C11)
PAPER_DROP_CHANGES = {
    "C2": ["A2", "A1", "A3", "A4"],
    "C4": ["A1", "A2", "A4", "A3"],
    "C11": ["A4", "A1", "A2", "A3"],
}


def _read(name: str) -> list[dict]:
    with open(DATA_DIR / name, encoding="utf-8-sig", newline="") as f:
        return list(csv.DictReader(f))


@dataclass
class Problem:
    suppliers: list[dict]
    criteria: list[dict]
    X: np.ndarray            # (m, n, 3)
    weights: np.ndarray      # (n,) trọng số entropy gốc (chưa chuẩn hóa, tổng 0.999)
    types: np.ndarray        # (n,)
    meta: dict = field(default_factory=dict)

    @property
    def alt_codes(self) -> list[str]:
        return [s["code"] for s in self.suppliers]

    @property
    def crit_codes(self) -> list[str]:
        return [c["code"] for c in self.criteria]

    def group_index(self) -> dict[str, list[int]]:
        out: dict[str, list[int]] = {g: [] for g in GROUPS}
        for j, c in enumerate(self.criteria):
            out.setdefault(c["group"], []).append(j)
        return out


def load_paper_problem() -> Problem:
    suppliers = _read("suppliers.csv")
    criteria = _read("criteria.csv")
    for c in criteria:
        c["type"] = int(c["type"])
    alt = [s["code"] for s in suppliers]
    crit = [c["code"] for c in criteria]
    X = np.full((len(alt), len(crit), 3), np.nan)
    for r in _read("matrix.csv"):
        X[alt.index(r["supplier"]), crit.index(r["criterion"])] = [float(r["l"]), float(r["m"]), float(r["u"])]
    wmap = {r["criterion"]: float(r["weight"]) for r in _read("weights.csv")}
    w = np.array([wmap[c] for c in crit])
    types = np.array([c["type"] for c in criteria])
    if np.isnan(X).any() or np.isnan(w).any():
        raise ValueError("Dữ liệu gốc bị thiếu ô, kiểm tra lại dss/data/*.csv")
    for arr in (X, w, types):
        arr.setflags(write=False)    # tránh vô tình sửa dữ liệu gốc dùng chung
    return Problem(suppliers, criteria, X, w, types, meta={"source": "Więckowski và cộng sự (2023), Bảng 1–2"})
