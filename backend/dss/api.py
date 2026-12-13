"""FastAPI: lớp giao tiếp giữa giao diện và hai phân hệ dữ liệu / mô hình."""
from __future__ import annotations

import csv
import io
import json
from pathlib import Path
from typing import Literal

import numpy as np
from fastapi import FastAPI, HTTPException
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import FileResponse, JSONResponse, Response
from fastapi.staticfiles import StaticFiles
from pydantic import BaseModel, Field
from sqlmodel import select

from . import db as D
from .dataset import GROUPS, PAPER_CC, PAPER_RANK, load_paper_problem
from .engine import EngineError, fuzzy_topsis, ranking_order
from .explain import explain_pair, explain_result, explain_seek, explain_winner_map
from .goal_seek import seek, seek_all
from .sensitivity import drop_one, monte_carlo, rank_reversal, winner_map, winner_share
from .validate import DataError, check_all

app = FastAPI(title="DSS chọn nhà cung cấp pin – DSSR1112", version="1.0")
app.add_middleware(CORSMiddleware, allow_origins=["*"], allow_methods=["*"], allow_headers=["*"])


# ---------- tiện ích ----------
def J(x):
    """Đổi numpy sang kiểu JSON."""
    if isinstance(x, dict):
        return {k: J(v) for k, v in x.items()}
    if isinstance(x, (list, tuple)):
        return [J(v) for v in x]
    if isinstance(x, np.ndarray):
        return J(x.tolist())
    if isinstance(x, (np.floating,)):
        v = float(x)
        return None if not np.isfinite(v) else v
    if isinstance(x, float):
        return None if not np.isfinite(x) else x
    if isinstance(x, (np.integer,)):
        return int(x)
    if isinstance(x, np.bool_):
        return bool(x)
    return x


@app.exception_handler(DataError)
async def _data_error(_, exc: DataError):
    return JSONResponse(status_code=422, content={"detail": str(exc), "issues": [i.to_dict() for i in exc.issues]})


@app.exception_handler(EngineError)
async def _engine_error(_, exc: EngineError):
    return JSONResponse(status_code=422, content={"detail": str(exc), "issues": []})


class EvalInput(BaseModel):
    weights: dict[str, float] | None = None      # theo mã tiêu chí; None = trọng số bài báo
    types: dict[str, int] | None = None          # None = theo từ điển tiêu chí
    active: list[str] | None = None              # tiêu chí đang bật; None = tất cả
    mode: Literal["paper", "dynamic"] = "paper"


def _paper_weights() -> dict[str, float]:
    p = load_paper_problem()
    return dict(zip(p.crit_codes, p.weights.tolist()))


def build(inp: EvalInput) -> dict:
    with D.session() as s:
        st = D.load_state(s)
    crits = st["criteria"]
    codes = [c.code for c in crits]
    active = inp.active if inp.active is not None else codes
    unknown = set(active) - set(codes)
    if unknown:
        raise HTTPException(400, f"Tiêu chí không tồn tại: {', '.join(sorted(unknown))}")
    idx = [j for j, c in enumerate(codes) if c in active]
    if not idx:
        raise HTTPException(400, "Cần bật ít nhất một tiêu chí")
    wmap = inp.weights if inp.weights is not None else _paper_weights()
    w = np.array([float(wmap.get(codes[j], 0.0)) for j in idx])
    tmap = inp.types or {}
    types = np.array([int(tmap.get(codes[j], crits[j].type)) for j in idx])
    alts = [x.code for x in st["suppliers"]]
    X = st["X"][:, idx]
    check_all(X, w, types, alts, [codes[j] for j in idx]).raise_if_bad()
    return {
        "X": X, "w": w, "types": types, "mode": inp.mode, "alts": alts,
        "alt_names": [x.name for x in st["suppliers"]],
        "crits": [codes[j] for j in idx], "names": [crits[j].name for j in idx],
        "groups": [crits[j].group for j in idx], "active_idx": idx,
        "is_paper_config": _is_paper_config(st, inp, w, types, idx),
    }


def _is_paper_config(st, inp, w, types, idx) -> bool:
    p = load_paper_problem()
    if [x.code for x in st["suppliers"]] != p.alt_codes or len(idx) != len(p.crit_codes):
        return False
    if inp.mode != "paper" or not np.array_equal(types, p.types):
        return False
    if not np.allclose(st["X"], p.X, atol=1e-12):
        return False
    return bool(np.allclose(w / w.sum(), p.weights / p.weights.sum(), atol=1e-9))


def _resolve_axis(axis: str, P: dict) -> tuple[list[int], str]:
    if axis in P["crits"]:
        j = P["crits"].index(axis)
        return [j], f"{axis} ({P['names'][j]})"
    if axis in GROUPS:
        idx = [j for j, g in enumerate(P["groups"]) if g == axis]
        if idx:
            return idx, f"nhóm {axis}"
    raise HTTPException(400, f"Trục không hợp lệ hoặc không có tiêu chí đang bật: {axis}")


# ---------- dữ liệu ----------
@app.get("/api/health")
def health():
    return {"ok": True}


@app.get("/api/meta")
def meta():
    with D.session() as s:
        st = D.load_state(s)
    return J({
        "suppliers": [x.model_dump() for x in st["suppliers"]],
        "criteria": [x.model_dump() for x in st["criteria"]],
        "groups": GROUPS,
        "paper_weights": _paper_weights(),
        "paper_cc": PAPER_CC, "paper_rank": PAPER_RANK,
    })


@app.get("/api/suppliers")
def suppliers():
    with D.session() as s:
        return [x.model_dump() for x in D.load_state(s)["suppliers"]]


class SupplierIn(BaseModel):
    code: str = Field(min_length=1, max_length=10)
    name: str = Field(min_length=1, max_length=80)
    location: str = ""


@app.post("/api/suppliers")
def add_supplier(inp: SupplierIn):
    with D.session() as s:
        if s.exec(select(D.Supplier).where(D.Supplier.code == inp.code)).first():
            raise HTTPException(409, f"Mã {inp.code} đã tồn tại")
        pos = len(s.exec(select(D.Supplier)).all())
        s.add(D.Supplier(code=inp.code, name=inp.name, location=inp.location, position=pos))
        for c in s.exec(select(D.Criterion)).all():
            s.add(D.Rating(supplier_code=inp.code, criterion_code=c.code, l=0.5, m=0.5, u=0.5))
        s.commit()
    return {"ok": True}


@app.delete("/api/suppliers/{code}")
def delete_supplier(code: str):
    with D.session() as s:
        sp = s.exec(select(D.Supplier).where(D.Supplier.code == code)).first()
        if not sp:
            raise HTTPException(404, "Không tìm thấy nhà cung cấp")
        if len(s.exec(select(D.Supplier)).all()) <= 2:
            raise HTTPException(400, "Cần giữ ít nhất 2 nhà cung cấp")
        for r in s.exec(select(D.Rating).where(D.Rating.supplier_code == code)).all():
            s.delete(r)
        s.delete(sp)
        s.commit()
    return {"ok": True}


@app.get("/api/criteria")
def criteria():
    with D.session() as s:
        return [x.model_dump() for x in D.load_state(s)["criteria"]]


class CriterionPatch(BaseModel):
    type: Literal[1, -1] | None = None
    name: str | None = None


@app.put("/api/criteria/{code}")
def patch_criterion(code: str, inp: CriterionPatch):
    with D.session() as s:
        c = s.exec(select(D.Criterion).where(D.Criterion.code == code)).first()
        if not c:
            raise HTTPException(404, "Không tìm thấy tiêu chí")
        if inp.type is not None:
            c.type = inp.type
        if inp.name:
            c.name = inp.name
        s.add(c)
        s.commit()
    return {"ok": True}


@app.get("/api/ratings")
def ratings():
    with D.session() as s:
        st = D.load_state(s)
    return J({"suppliers": [x.code for x in st["suppliers"]], "criteria": [x.code for x in st["criteria"]],
              "matrix": st["X"]})


class RatingsIn(BaseModel):
    matrix: list[list[list[float | None]]]


def _check_ratings(matrix) -> tuple[np.ndarray, list, list]:
    with D.session() as s:
        st = D.load_state(s)
    alts = [x.code for x in st["suppliers"]]
    crits = [x.code for x in st["criteria"]]
    try:
        X = np.array([[[np.nan if v is None else v for v in cell] for cell in row] for row in matrix], dtype=float) \
            if matrix else np.zeros((0, 0, 3))
    except (ValueError, TypeError):
        raise HTTPException(400, "Ma trận không đều hoặc có giá trị không phải số")
    if X.shape != (len(alts), len(crits), 3):
        raise HTTPException(400, f"Ma trận phải có kích thước {len(alts)}×{len(crits)}×3")
    return X, alts, crits


def _full_check(X, alts, crits):
    """Kiểm tra ma trận cùng loại tiêu chí hiện tại (bắt cả lỗi chia cho 0 ở tiêu chí chi phí)."""
    with D.session() as s:
        types = D.load_state(s)["types"]
    return check_all(X, np.ones(len(crits)), types, alts, crits)


@app.post("/api/ratings/validate")
def validate_ratings(inp: RatingsIn):
    X, alts, crits = _check_ratings(inp.matrix)
    rep = _full_check(X, alts, crits)
    return {"ok": rep.ok, "issues": [i.to_dict() for i in rep.issues]}


@app.put("/api/ratings")
def put_ratings(inp: RatingsIn):
    X, alts, crits = _check_ratings(inp.matrix)
    _full_check(X, alts, crits).raise_if_bad()
    with D.session() as s:
        rows = {(r.supplier_code, r.criterion_code): r for r in s.exec(select(D.Rating)).all()}
        for i, a in enumerate(alts):
            for j, c in enumerate(crits):
                r = rows.get((a, c)) or D.Rating(supplier_code=a, criterion_code=c, l=0, m=0, u=0)
                r.l, r.m, r.u = (float(v) for v in X[i, j])
                s.add(r)
        s.commit()
    return {"ok": True}


@app.post("/api/data/reset")
def reset_data():
    with D.session() as s:
        D.seed(s, keep_scenarios=True)
    return {"ok": True}


@app.get("/api/export/ratings.csv")
def export_ratings():
    with D.session() as s:
        st = D.load_state(s)
    buf = io.StringIO()
    wr = csv.writer(buf)
    wr.writerow(["criterion", "supplier", "l", "m", "u"])
    for j, c in enumerate(st["criteria"]):
        for i, a in enumerate(st["suppliers"]):
            wr.writerow([c.code, a.code, *[f"{v:.3f}" for v in st["X"][i, j]]])
    return Response(buf.getvalue(), media_type="text/csv; charset=utf-8",
                    headers={"Content-Disposition": "attachment; filename=ma_tran_mo.csv"})


class CsvIn(BaseModel):
    text: str


@app.post("/api/import/ratings")
def import_ratings(inp: CsvIn):
    with D.session() as s:
        st = D.load_state(s)
    alts = [x.code for x in st["suppliers"]]
    crits = [x.code for x in st["criteria"]]
    X = np.full((len(alts), len(crits), 3), np.nan)
    try:
        rows = list(csv.DictReader(io.StringIO(inp.text.lstrip("\ufeff").strip())))
        for r in rows:
            if None in r.values() or None in r:
                raise ValueError("có dòng thiếu hoặc thừa cột")
            a, c = r["supplier"].strip(), r["criterion"].strip()
            if a not in alts or c not in crits:
                raise HTTPException(400, f"Dòng có mã không tồn tại: {a}, {c}")
            X[alts.index(a), crits.index(c)] = [float(r["l"]), float(r["m"]), float(r["u"])]
    except (KeyError, ValueError, TypeError, AttributeError) as e:
        raise HTTPException(400, f"File CSV sai định dạng (cần cột criterion,supplier,l,m,u): {e}")
    rep = _full_check(X, alts, crits)
    if not rep.ok:
        return JSONResponse(status_code=422, content={"detail": "Dữ liệu nhập có lỗi", "issues": [i.to_dict() for i in rep.issues]})
    put_ratings(RatingsIn(matrix=X.tolist()))
    return {"ok": True, "rows": len(rows)}


# ---------- trọng số ----------
@app.get("/api/weight-sets")
def weight_sets():
    with D.session() as s:
        return [{"id": w.id, "name": w.name, "builtin": w.builtin, "weights": json.loads(w.weights_json)}
                for w in s.exec(select(D.WeightSet)).all()]


class WeightSetIn(BaseModel):
    name: str = Field(min_length=1, max_length=80)
    weights: dict[str, float]


@app.post("/api/weight-sets")
def add_weight_set(inp: WeightSetIn):
    vals = list(inp.weights.values())
    if not vals or not all(np.isfinite(v) and v >= 0 for v in vals) or sum(vals) <= 0:
        raise HTTPException(400, "Trọng số phải không âm và có tổng lớn hơn 0")
    with D.session() as s:
        ws = D.WeightSet(name=inp.name, weights_json=json.dumps(inp.weights))
        s.add(ws)
        s.commit()
        return {"id": ws.id}


# ---------- mô hình ----------
def _evaluate(P: dict) -> dict:
    res = fuzzy_topsis(P["X"], P["w"], P["types"], P["mode"], names=P["alts"])
    ex = explain_result(res, P["alts"], P["crits"], P["names"])
    mc = monte_carlo(P["X"], P["w"], P["types"], spread=0.2, runs=1000, mode=P["mode"])
    pairs = []
    order = np.argsort(res["rank"], kind="stable")
    for k in range(len(order) - 1):
        a, b = int(order[k]), int(order[k + 1])
        pairs.append(explain_pair(res, a, b, P["alts"], P["crits"], P["names"]))
    # điểm trung bình theo nhóm (giá trị m sau chuẩn hóa) cho biểu đồ radar
    radar = {}
    for g in GROUPS:
        idx = [j for j, gg in enumerate(P["groups"]) if gg == g]
        if idx:
            radar[g] = res["normalized"][:, idx, 1].mean(axis=1)
    paper_match = None
    if P["is_paper_config"]:
        exp = [PAPER_RANK[a] for a in P["alts"]]
        paper_match = bool(list(res["rank"]) == exp)
    return {
        "suppliers": P["alts"], "supplier_names": P["alt_names"], "criteria": P["crits"],
        "criteria_names": P["names"], "groups": P["groups"], "mode": P["mode"],
        "weights": res["weights"], "types": P["types"],
        "normalized": res["normalized"], "weighted": res["weighted"],
        "fpis": res["fpis"], "fnis": res["fnis"],
        "d_plus_ij": res["d_plus_ij"], "d_minus_ij": res["d_minus_ij"],
        "d_plus": res["d_plus"], "d_minus": res["d_minus"],
        "cc": res["cc"], "rank": res["rank"], "warnings": res["warnings"],
        "order": ranking_order(res["cc"], P["alts"]),
        "explanation": ex, "pair_explanations": pairs,
        "stability": {"spread": 0.2, "runs": 1000, "win_share": mc["win_share"]},
        "radar": radar, "paper_match": paper_match, "is_paper_config": P["is_paper_config"],
    }


@app.post("/api/evaluate")
def evaluate(inp: EvalInput):
    return J(_evaluate(build(inp)))


@app.post("/api/sensitivity/drop-one")
def api_drop_one(inp: EvalInput):
    P = build(inp)
    if len(P["crits"]) < 2:
        raise HTTPException(400, "Cần ít nhất 2 tiêu chí để loại từng tiêu chí")
    r = drop_one(P["X"], P["w"], P["types"], P["mode"])
    rows = []
    for row in r["rows"]:
        j = row["criterion"]
        rows.append({**row, "code": P["crits"][j], "name": P["names"][j],
                     "order": ranking_order(row["cc"], P["alts"]) if row["cc"] is not None else None})
    return J({"suppliers": P["alts"], "base_cc": r["base_cc"], "base_rank": r["base_rank"],
              "base_order": ranking_order(r["base_cc"], P["alts"]), "rows": rows})


class MapInput(EvalInput):
    axis_x: str = "C2"
    axis_y: str = "C4"
    lo: float = Field(0.0, ge=0, le=10)
    hi: float = Field(3.0, gt=0, le=10)
    steps: int = Field(50, ge=5, le=120)


@app.post("/api/sensitivity/winner-map")
def api_winner_map(inp: MapInput):
    if inp.hi <= inp.lo:
        raise HTTPException(400, "Giá trị lớn nhất của trục phải lớn hơn giá trị nhỏ nhất")
    P = build(inp)
    ix, lx = _resolve_axis(inp.axis_x, P)
    iy, ly = _resolve_axis(inp.axis_y, P)
    if set(ix) & set(iy):
        raise HTTPException(400, "Hai trục phải khác nhau")
    wm = winner_map(P["X"], P["w"], P["types"], ix, iy, inp.lo, inp.hi, inp.steps, P["mode"])
    base = fuzzy_topsis(P["X"], P["w"], P["types"], P["mode"], validate=False)
    bw = int(np.argmin(base["rank"]))
    return J({
        "suppliers": P["alts"], "xs": wm["xs"], "ys": wm["ys"], "winner": wm["winner"],
        "gap": wm["gap"], "rel_gap": wm["rel_gap"], "cc": wm["cc"],
        "label_x": lx, "label_y": ly, "base_winner": bw,
        "share": winner_share(wm["winner"], len(P["alts"])),
        "text": explain_winner_map(wm, P["alts"], bw, lx, ly),
        "axis_x_idx": [P["crits"][j] for j in ix], "axis_y_idx": [P["crits"][j] for j in iy],
    })


@app.post("/api/sensitivity/rank-reversal")
def api_rank_reversal(inp: EvalInput):
    P = build(inp)
    rows = rank_reversal(P["X"], P["w"], P["types"], mode=P["mode"])
    for r in rows:
        r["code"] = P["crits"][r["criterion"]]
        r["name"] = P["names"][r["criterion"]]
    return J({"suppliers": P["alts"], "rows": rows})


class McInput(EvalInput):
    spread: float = Field(0.2, gt=0, le=0.9)
    runs: int = Field(1000, ge=100, le=20000)


@app.post("/api/sensitivity/monte-carlo")
def api_mc(inp: McInput):
    P = build(inp)
    r = monte_carlo(P["X"], P["w"], P["types"], inp.spread, inp.runs, mode=P["mode"])
    return J({"suppliers": P["alts"], **r})


class SeekInput(EvalInput):
    supplier: str
    criterion: str


@app.post("/api/goal-seek")
def api_goal_seek(inp: SeekInput):
    P = build(inp)
    if inp.supplier not in P["alts"]:
        raise HTTPException(400, "Nhà cung cấp không tồn tại")
    if inp.criterion not in P["crits"]:
        raise HTTPException(400, "Tiêu chí không tồn tại hoặc đang tắt")
    i, j = P["alts"].index(inp.supplier), P["crits"].index(inp.criterion)
    r = seek(P["X"], P["w"], P["types"], i, j, P["mode"])
    r["text"] = explain_seek(r, P["alts"], P["crits"], P["names"])
    r["suppliers"] = P["alts"]
    return J(r)


@app.post("/api/goal-seek/all")
def api_goal_seek_all(inp: EvalInput):
    P = build(inp)
    rows = seek_all(P["X"], P["w"], P["types"], P["mode"])
    for r in rows:
        r["supplier"] = P["alts"][r["alternative"]]
        r["code"] = P["crits"][r["criterion"]]
        r["name"] = P["names"][r["criterion"]]
        r["text"] = explain_seek(r, P["alts"], P["crits"], P["names"])
    return J({"suppliers": P["alts"], "rows": rows})


@app.get("/api/compare-paper")
def compare_paper():
    import pyfdm
    p = load_paper_problem()
    ours = fuzzy_topsis(p.X, p.weights, p.types)
    ref = pyfdm.methods.fTOPSIS()(p.X, p.weights / p.weights.sum(), p.types)
    dyn = fuzzy_topsis(p.X, p.weights, p.types, mode="dynamic")
    rows = []
    for i, a in enumerate(p.alt_codes):
        rows.append({
            "supplier": a, "app_cc": ours["cc"][i], "pyfdm_cc": ref[i], "paper_cc": PAPER_CC[a],
            "app_rank": ours["rank"][i], "paper_rank": PAPER_RANK[a],
            "dynamic_cc": dyn["cc"][i], "dynamic_rank": dyn["rank"][i],
            "match_pyfdm": bool(abs(ours["cc"][i] - ref[i]) < 1e-9),
            "match_paper": bool(abs(ours["cc"][i] - PAPER_CC[a]) < 1e-4 and ours["rank"][i] == PAPER_RANK[a]),
        })
    dr = drop_one(p.X, p.weights, p.types)
    from .dataset import PAPER_DROP_CHANGES
    drops = []
    for row in dr["rows"]:
        code = p.crit_codes[row["criterion"]]
        order = ranking_order(row["cc"], p.alt_codes)
        expected = PAPER_DROP_CHANGES.get(code)
        drops.append({"code": code, "order": order, "changed": row["changed"],
                      "paper_changed": code in PAPER_DROP_CHANGES,
                      "match": (row["changed"] == (code in PAPER_DROP_CHANGES)) and (expected is None or expected == order)})
    return J({"rows": rows, "max_abs_diff_pyfdm": float(np.max(np.abs(ours["cc"] - ref))),
              "drops": drops, "all_match": all(r["match_paper"] and r["match_pyfdm"] for r in rows) and all(d["match"] for d in drops)})


# ---------- kịch bản ----------
class ScenarioIn(EvalInput):
    name: str = Field(min_length=1, max_length=80)
    note: str = ""


def _scenario_dict(sc: D.Scenario, full: bool = False) -> dict:
    res = json.loads(sc.result_json)
    d = {"id": sc.id, "name": sc.name, "created_at": sc.created_at.isoformat(timespec="seconds"),
         "mode": sc.mode, "note": sc.note, "order": res["order"], "cc": res["cc"],
         "suppliers": res["suppliers"], "weights": json.loads(sc.weights_json),
         "active": json.loads(sc.active_json), "types": json.loads(sc.types_json)}
    if full:
        d["result"] = res
    return d


@app.get("/api/scenarios")
def list_scenarios():
    with D.session() as s:
        return [_scenario_dict(x) for x in s.exec(select(D.Scenario).order_by(D.Scenario.id)).all()]


@app.post("/api/scenarios")
def save_scenario(inp: ScenarioIn):
    P = build(inp)
    res = J(_evaluate(P))
    with D.session() as s:
        weights = dict(zip(P["crits"], P["w"].tolist()))      # đúng bộ đã dùng để tính
        types = dict(zip(P["crits"], P["types"].tolist()))
        sc = D.Scenario(name=inp.name, note=inp.note, mode=inp.mode,
                        weights_json=json.dumps(weights), types_json=json.dumps(types),
                        active_json=json.dumps(P["crits"]), matrix_json=json.dumps(J(P["X"])),
                        result_json=json.dumps(res))
        s.add(sc)
        s.commit()
        s.refresh(sc)
        return _scenario_dict(sc)


@app.get("/api/scenarios/{sid}")
def get_scenario(sid: int):
    with D.session() as s:
        sc = s.get(D.Scenario, sid)
        if not sc:
            raise HTTPException(404, "Không tìm thấy kịch bản")
        return _scenario_dict(sc, full=True)


@app.delete("/api/scenarios/{sid}")
def delete_scenario(sid: int):
    with D.session() as s:
        sc = s.get(D.Scenario, sid)
        if not sc:
            raise HTTPException(404, "Không tìm thấy kịch bản")
        s.delete(sc)
        s.commit()
    return {"ok": True}


@app.get("/api/export/{sid}")
def export_scenario(sid: int, format: Literal["csv", "pdf"] = "csv"):
    sc = get_scenario(sid)
    res = sc["result"]
    if format == "csv":
        buf = io.StringIO()
        wr = csv.writer(buf)
        wr.writerow(["Kịch bản", sc["name"]])
        wr.writerow(["Thời gian", sc["created_at"]])
        wr.writerow([])
        wr.writerow(["Nhà cung cấp", "D+", "D-", "CC", "Hạng"])
        for i, a in enumerate(res["suppliers"]):
            wr.writerow([a, f"{res['d_plus'][i]:.6f}", f"{res['d_minus'][i]:.6f}", f"{res['cc'][i]:.6f}", res["rank"][i]])
        wr.writerow([])
        wr.writerow(["Tiêu chí", "Tên", "Trọng số (đã chuẩn hóa)", "Loại"])
        for j, c in enumerate(res["criteria"]):
            wr.writerow([c, res["criteria_names"][j], f"{res['weights'][j]:.4f}", "Lợi ích" if res["types"][j] == 1 else "Chi phí"])
        return Response("\ufeff" + buf.getvalue(), media_type="text/csv; charset=utf-8",
                        headers={"Content-Disposition": f"attachment; filename=kich_ban_{sid}.csv"})
    from .report_pdf import scenario_pdf
    pdf = scenario_pdf(sc)
    return Response(pdf, media_type="application/pdf",
                    headers={"Content-Disposition": f"attachment; filename=kich_ban_{sid}.pdf"})


# ---------- phục vụ giao diện đã build ----------
DIST = Path(__file__).resolve().parents[2] / "frontend" / "dist"
if (DIST / "assets").exists():
    app.mount("/assets", StaticFiles(directory=DIST / "assets"), name="assets")

    @app.get("/{path:path}", include_in_schema=False)
    def spa(path: str):
        if path == "api" or path.startswith("api/"):
            raise HTTPException(404, "Không có API này")
        f = (DIST / path).resolve()
        if path and f.is_file() and f.is_relative_to(DIST.resolve()):
            return FileResponse(f)
        return FileResponse(DIST / "index.html")
