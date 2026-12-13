import os
import tempfile

import pytest
from fastapi.testclient import TestClient


@pytest.fixture()
def client(monkeypatch):
    from dss import db
    tmp = tempfile.mkdtemp()
    monkeypatch.setenv("DSS_DB", os.path.join(tmp, "test.db"))
    db.reset_engine()
    from dss.api import app
    with TestClient(app) as c:
        yield c
    db.reset_engine()


def test_meta_and_seed(client):
    m = client.get("/api/meta").json()
    assert [s["code"] for s in m["suppliers"]] == ["A1", "A2", "A3", "A4"]
    assert len(m["criteria"]) == 15
    assert next(c for c in m["criteria"] if c["code"] == "C13")["type"] == -1


def test_evaluate_default_matches_paper(client):
    r = client.post("/api/evaluate", json={}).json()
    assert r["order"] == ["A1", "A4", "A2", "A3"]
    assert r["paper_match"] is True
    assert abs(sum(r["weights"]) - 1) < 1e-12
    assert "A1" in r["explanation"]["text"]
    assert len(r["normalized"]) == 4 and len(r["normalized"][0]) == 15


def test_evaluate_custom_weights_not_paper_config(client):
    w = {f"C{j}": 1 for j in range(1, 16)}
    r = client.post("/api/evaluate", json={"weights": w}).json()
    assert r["paper_match"] is None and r["is_paper_config"] is False


def test_evaluate_inactive_criterion(client):
    act = [f"C{j}" for j in range(1, 16) if j != 2]
    r = client.post("/api/evaluate", json={"active": act}).json()
    assert r["order"] == ["A2", "A1", "A3", "A4"]


def test_evaluate_errors(client):
    assert client.post("/api/evaluate", json={"weights": {f"C{j}": 0 for j in range(1, 16)}}).status_code == 422
    assert client.post("/api/evaluate", json={"active": []}).status_code == 400
    assert client.post("/api/evaluate", json={"active": ["C99"]}).status_code == 400
    assert client.post("/api/evaluate", json={"mode": "xyz"}).status_code == 422


def test_ratings_validate_and_put(client):
    rt = client.get("/api/ratings").json()
    mat = rt["matrix"]
    mat[0][0] = [0.9, 0.5, 0.6]
    v = client.post("/api/ratings/validate", json={"matrix": mat}).json()
    assert not v["ok"] and v["issues"][0]["row"] == 0 and v["issues"][0]["col"] == 0
    bad = client.put("/api/ratings", json={"matrix": mat})
    assert bad.status_code == 422 and bad.json()["issues"]
    mat[0][0] = [0.4, 0.5, 0.6]
    assert client.put("/api/ratings", json={"matrix": mat}).status_code == 200
    assert client.get("/api/ratings").json()["matrix"][0][0] == [0.4, 0.5, 0.6]
    assert client.post("/api/evaluate", json={}).json()["paper_match"] is None
    client.post("/api/data/reset")
    assert client.post("/api/evaluate", json={}).json()["paper_match"] is True


def test_ratings_null_cell(client):
    mat = client.get("/api/ratings").json()["matrix"]
    mat[1][1] = [None, 0.2, 0.3]
    v = client.post("/api/ratings/validate", json={"matrix": mat}).json()
    assert v["issues"][0]["code"] == "nan"


def test_csv_roundtrip(client):
    text = client.get("/api/export/ratings.csv").text
    assert text.startswith("criterion,supplier,l,m,u")
    assert client.post("/api/import/ratings", json={"text": text}).json()["rows"] == 60
    bad = text.replace("C1,A1,0.375,0.500,0.750", "C1,A1,0.900,0.500,0.750")
    assert client.post("/api/import/ratings", json={"text": bad}).status_code == 422
    assert client.post("/api/import/ratings", json={"text": "a,b\n1,2"}).status_code == 400


def test_suppliers_add_delete(client):
    assert client.post("/api/suppliers", json={"code": "A5", "name": "Thử"}).status_code == 200
    assert client.post("/api/suppliers", json={"code": "A5", "name": "Thử"}).status_code == 409
    r = client.post("/api/evaluate", json={}).json()
    assert len(r["cc"]) == 5
    assert client.delete("/api/suppliers/A5").status_code == 200
    assert client.delete("/api/suppliers/ZZ").status_code == 404


def test_criterion_type_toggle(client):
    client.put("/api/criteria/C13", json={"type": 1})
    r = client.post("/api/evaluate", json={}).json()
    assert r["is_paper_config"] is False
    client.put("/api/criteria/C13", json={"type": -1})
    assert client.post("/api/evaluate", json={}).json()["paper_match"] is True


def test_drop_one(client):
    r = client.post("/api/sensitivity/drop-one", json={}).json()
    assert [x["code"] for x in r["rows"] if x["changed"]] == ["C2", "C4", "C11"]


def test_winner_map(client):
    r = client.post("/api/sensitivity/winner-map", json={"axis_x": "C2", "axis_y": "Môi trường", "steps": 20}).json()
    assert len(r["winner"]) == 20 and len(r["winner"][0]) == 20
    assert r["base_winner"] == 0 and "A1" in r["text"]
    assert client.post("/api/sensitivity/winner-map", json={"axis_x": "C2", "axis_y": "C2"}).status_code == 400
    assert client.post("/api/sensitivity/winner-map", json={"axis_x": "C2", "axis_y": "Kinh tế"}).status_code == 400
    assert client.post("/api/sensitivity/winner-map", json={"axis_x": "X", "axis_y": "C4"}).status_code == 400
    assert client.post("/api/sensitivity/winner-map", json={"lo": 2, "hi": 1}).status_code == 400


def test_rank_reversal_and_mc(client):
    r = client.post("/api/sensitivity/rank-reversal", json={}).json()
    assert len(r["rows"]) == 15
    mc = client.post("/api/sensitivity/monte-carlo", json={"runs": 200}).json()
    assert abs(sum(mc["win_share"]) - 1) < 1e-9


def test_goal_seek(client):
    r = client.post("/api/goal-seek", json={"supplier": "A2", "criterion": "C2"}).json()
    assert r["feasible"] and "A2" in r["text"] and len(r["curve"]["t"]) == 101
    assert client.post("/api/goal-seek", json={"supplier": "A9", "criterion": "C2"}).status_code == 400
    all_ = client.post("/api/goal-seek/all", json={}).json()
    assert all_["rows"][0]["supplier"] == "A2" and all_["rows"][0]["code"] == "C2"


def test_compare_paper(client):
    r = client.get("/api/compare-paper").json()
    assert r["all_match"] is True
    assert r["max_abs_diff_pyfdm"] < 1e-9


def test_scenarios_and_export(client):
    s = client.post("/api/scenarios", json={"name": "Gốc"}).json()
    assert s["order"] == ["A1", "A4", "A2", "A3"]
    s2 = client.post("/api/scenarios", json={"name": "Bỏ C2", "active": [f"C{j}" for j in range(1, 16) if j != 2]}).json()
    lst = client.get("/api/scenarios").json()
    assert [x["name"] for x in lst] == ["Gốc", "Bỏ C2"]
    csv_ = client.get(f"/api/export/{s['id']}?format=csv")
    assert csv_.status_code == 200 and "A1" in csv_.text
    pdf = client.get(f"/api/export/{s['id']}?format=pdf")
    assert pdf.status_code == 200 and pdf.content[:4] == b"%PDF"
    assert client.delete(f"/api/scenarios/{s2['id']}").status_code == 200
    assert client.get(f"/api/scenarios/{s2['id']}").status_code == 404
    assert client.post("/api/scenarios", json={"name": ""}).status_code == 422


def test_weight_sets(client):
    ws = client.get("/api/weight-sets").json()
    assert {w["name"] for w in ws} >= {"Trọng số bài báo (entropy)", "Chia đều"}
    assert client.post("/api/weight-sets", json={"name": "Thử", "weights": {"C1": 1, "C2": 2}}).status_code == 200
    assert client.post("/api/weight-sets", json={"name": "Sai", "weights": {"C1": -1}}).status_code == 400
    assert client.post("/api/weight-sets", json={"name": "Sai", "weights": {"C1": 0}}).status_code == 400
    assert client.post("/api/weight-sets", json={"name": "Sai", "weights": {}}).status_code == 400


def test_validate_catches_cost_zero(client):
    mat = client.get("/api/ratings").json()["matrix"]
    mat[0][12] = [0, 0.5, 0.6]                      # C13 là chi phí
    v = client.post("/api/ratings/validate", json={"matrix": mat}).json()
    assert not v["ok"] and any(i["code"] == "div0" for i in v["issues"])
    assert client.put("/api/ratings", json={"matrix": mat}).status_code == 422


def test_ragged_matrix_400(client):
    assert client.post("/api/ratings/validate", json={"matrix": [[[0.1, 0.2]]]}).status_code == 400
    assert client.post("/api/ratings/validate", json={"matrix": [[[0.1, 0.2], [0.1, 0.2, 0.3]]]}).status_code == 400


def test_csv_bom_and_missing_column(client):
    text = client.get("/api/export/ratings.csv").text
    assert client.post("/api/import/ratings", json={"text": "\ufeff" + text}).status_code == 200
    broken = text.replace("C1,A1,0.375,0.500,0.750", "C1,A1,0.375")
    assert client.post("/api/import/ratings", json={"text": broken}).status_code == 400


def test_more_guards(client):
    client.delete("/api/suppliers/A4")
    client.delete("/api/suppliers/A3")
    assert client.delete("/api/suppliers/A2").status_code == 400     # phải còn 2
    client.post("/api/data/reset")
    assert client.post("/api/sensitivity/drop-one", json={"active": ["C1"]}).status_code == 400
    act = [f"C{j}" for j in range(1, 16) if j != 2]
    assert client.post("/api/goal-seek", json={"supplier": "A2", "criterion": "C2", "active": act}).status_code == 400
    assert client.get("/api/khong-co").status_code in (404, 405)


def test_scenario_stores_full_types_and_dynamic_pdf(client):
    s = client.post("/api/scenarios", json={"name": "Động", "mode": "dynamic", "types": {"C1": -1}, "note": "thử ghi chú"}).json()
    assert len(s["types"]) == 15 and s["types"]["C1"] == -1 and s["types"]["C13"] == -1
    assert len(s["weights"]) == 15
    pdf = client.get(f"/api/export/{s['id']}?format=pdf")
    assert pdf.content[:4] == b"%PDF"


def test_empty_weights_dict_is_not_paper(client):
    assert client.post("/api/evaluate", json={"weights": {}}).status_code == 422
