"""Phân hệ quản lý dữ liệu: SQLite qua SQLModel.

Bảng: Supplier, Criterion, Rating, WeightSet, Scenario. Lần chạy đầu tự nạp dữ liệu bài báo.
"""
from __future__ import annotations

import json
import os
import threading
from datetime import datetime, timezone
from pathlib import Path

import numpy as np
from sqlmodel import Field, Session, SQLModel, create_engine, select

from .dataset import load_paper_problem

DEFAULT_DB = Path(__file__).resolve().parents[1] / "dss.db"


class Supplier(SQLModel, table=True):
    id: int | None = Field(default=None, primary_key=True)
    code: str = Field(index=True, unique=True)
    name: str
    location: str = ""
    position: int = 0


class Criterion(SQLModel, table=True):
    id: int | None = Field(default=None, primary_key=True)
    code: str = Field(index=True, unique=True)
    name: str
    group: str
    type: int = 1            # 1 lợi ích, -1 chi phí
    description: str = ""
    position: int = 0


class Rating(SQLModel, table=True):
    id: int | None = Field(default=None, primary_key=True)
    supplier_code: str = Field(index=True)
    criterion_code: str = Field(index=True)
    l: float
    m: float
    u: float


class WeightSet(SQLModel, table=True):
    id: int | None = Field(default=None, primary_key=True)
    name: str
    weights_json: str        # {"C1": 0.136, ...}
    builtin: bool = False


class Scenario(SQLModel, table=True):
    id: int | None = Field(default=None, primary_key=True)
    name: str
    created_at: datetime = Field(default_factory=lambda: datetime.now(timezone.utc))
    weights_json: str
    types_json: str
    active_json: str
    mode: str = "paper"
    matrix_json: str         # ảnh chụp dữ liệu lúc lưu, để so sánh lại đúng
    result_json: str
    note: str = ""


_engine = None
_lock = threading.Lock()


def get_engine():
    """Tạo kết nối một lần; khóa để nhiều request đầu tiên không cùng nạp dữ liệu mẫu."""
    global _engine
    if _engine is None:
        with _lock:
            if _engine is None:
                path = os.environ.get("DSS_DB", str(DEFAULT_DB))
                eng = create_engine(f"sqlite:///{path}", connect_args={"check_same_thread": False})
                SQLModel.metadata.create_all(eng)
                with Session(eng) as s:
                    if s.exec(select(Supplier)).first() is None:
                        seed(s)
                _engine = eng
    return _engine


def reset_engine():
    global _engine
    if _engine is not None:
        _engine.dispose()
    _engine = None


def seed(s: Session, keep_scenarios: bool = True) -> None:
    """Nạp (lại) dữ liệu bài báo: nhà cung cấp, tiêu chí, ma trận, bộ trọng số có sẵn."""
    for model in (Rating, Supplier, Criterion):
        for row in s.exec(select(model)).all():
            s.delete(row)
    for row in s.exec(select(WeightSet).where(WeightSet.builtin == True)).all():  # noqa: E712
        s.delete(row)
    if not keep_scenarios:
        for row in s.exec(select(Scenario)).all():
            s.delete(row)
    s.flush()                      # xóa và nạp lại trong cùng một giao dịch
    p = load_paper_problem()
    for k, sp in enumerate(p.suppliers):
        s.add(Supplier(code=sp["code"], name=sp["name"], location=sp["location"], position=k))
    for k, c in enumerate(p.criteria):
        s.add(Criterion(code=c["code"], name=c["name"], group=c["group"], type=c["type"],
                        description=c["description"], position=k))
    for i, a in enumerate(p.alt_codes):
        for j, c in enumerate(p.crit_codes):
            l, m, u = p.X[i, j]
            s.add(Rating(supplier_code=a, criterion_code=c, l=l, m=m, u=u))
    s.add(WeightSet(name="Trọng số bài báo (entropy)", builtin=True,
                    weights_json=json.dumps(dict(zip(p.crit_codes, p.weights.tolist())))))
    s.add(WeightSet(name="Chia đều", builtin=True,
                    weights_json=json.dumps({c: 1 / len(p.crit_codes) for c in p.crit_codes})))
    s.commit()


def load_state(s: Session) -> dict:
    """Đọc dữ liệu hiện tại thành mảng numpy cho engine."""
    sups = s.exec(select(Supplier).order_by(Supplier.position, Supplier.id)).all()
    crits = s.exec(select(Criterion).order_by(Criterion.position, Criterion.id)).all()
    a_idx = {x.code: i for i, x in enumerate(sups)}
    c_idx = {x.code: j for j, x in enumerate(crits)}
    X = np.full((len(sups), len(crits), 3), np.nan)
    for r in s.exec(select(Rating)).all():
        if r.supplier_code in a_idx and r.criterion_code in c_idx:
            X[a_idx[r.supplier_code], c_idx[r.criterion_code]] = [r.l, r.m, r.u]
    return {"suppliers": sups, "criteria": crits, "X": X,
            "types": np.array([c.type for c in crits], dtype=int)}


def session() -> Session:
    return Session(get_engine())
