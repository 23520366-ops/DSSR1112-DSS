"""Sinh câu giải thích tiếng Việt từ kết quả tính (phân hệ tri thức đơn giản)."""
from __future__ import annotations

import numpy as np


def fmt(x: float, d: int = 4) -> str:
    return f"{x:.{d}f}".replace(".", ",")


def pct(x: float, d: int = 1) -> str:
    return f"{x * 100:.{d}f}".replace(".", ",") + "%"


def contributions(res: dict, a: int, b: int) -> np.ndarray:
    """Đóng góp từng tiêu chí vào lợi thế của a so với b.

    Một tiêu chí giúp a hơn b nếu a xa hãng tệ nhất hơn (D⁻ lớn hơn) và gần hãng hoàn hảo hơn
    (D⁺ nhỏ hơn). Giá trị > 0 nghĩa là tiêu chí đó nghiêng về a.
    """
    dm, dp = res["d_minus_ij"], res["d_plus_ij"]
    return (dm[a] - dm[b]) + (dp[b] - dp[a])


def explain_result(res: dict, alts: list[str], crits: list[str], crit_names: list[str] | None = None) -> dict:
    cc = np.asarray(res["cc"])
    order = np.argsort(np.asarray(res["rank"]), kind="stable")   # cùng quy tắc hòa điểm với engine
    win, second = int(order[0]), int(order[1])
    gap = cc[win] - cc[second]
    rel = gap / cc[second] if cc[second] > 0 else 0.0
    names = crit_names or crits
    contrib = contributions(res, win, second)
    top = [int(j) for j in np.argsort(-contrib) if contrib[j] > 0][:3]
    against = [int(j) for j in np.argsort(contrib) if contrib[j] < 0][:2]
    sentences = [
        f"{alts[win]} được đề xuất với hệ số gần tương đối CC = {fmt(cc[win])}, "
        f"cao hơn {alts[second]} {fmt(gap)} điểm (khoảng {pct(rel)}).",
    ]
    if top:
        sentences.append(
            f"So với {alts[second]}, {alts[win]} có lợi thế lớn nhất ở "
            + ", ".join(f"{crits[j]} ({names[j]})" for j in top) + "."
        )
    if against:
        sentences.append(
            f"Ngược lại, {alts[second]} nhỉnh hơn ở "
            + ", ".join(f"{crits[j]} ({names[j]})" for j in against) + "."
        )
    if rel < 0.05:
        sentences.append("Khoảng cách giữa hai hãng dẫn đầu khá sát, nên cần xem phân tích độ nhạy trước khi chốt.")
    return {
        "winner": win, "runner_up": second, "gap": float(gap), "rel_gap": float(rel),
        "contrib": contrib.tolist(), "top_for": top, "top_against": against,
        "text": " ".join(sentences),
    }


def explain_pair(res: dict, a: int, b: int, alts, crits, names) -> str:
    """Giải thích vì sao a xếp trên b (ví dụ: vì sao A4 đứng trên A2)."""
    c = contributions(res, a, b)
    top = [int(j) for j in np.argsort(-c) if c[j] > 1e-15][:2]
    bad = [int(j) for j in np.argsort(c) if c[j] < -1e-15][:2]
    if not top:
        return f"{alts[a]} và {alts[b]} có điểm tương đương nhau trên các tiêu chí."
    s = f"{alts[a]} xếp trên {alts[b]} chủ yếu nhờ " + ", ".join(f"{crits[j]} ({names[j]})" for j in top)
    if bad:
        s += f"; dù {alts[b]} tốt hơn ở " + ", ".join(f"{crits[j]} ({names[j]})" for j in bad)
    return s + "."


def explain_winner_map(wm: dict, alts: list[str], base_winner: int, label_x: str, label_y: str) -> str:
    """Tìm điểm gần (1, 1) nhất mà hãng thắng đổi, mô tả bằng lời."""
    xs, ys, grid = wm["xs"], wm["ys"], wm["winner"]
    gx, gy = np.meshgrid(xs, ys)
    mask = (grid != base_winner) & (grid >= 0)
    share = (grid[grid >= 0] == base_winner).mean() if (grid >= 0).any() else 0
    s = f"Ở trọng số hiện tại, {alts[base_winner]} thắng; hãng này đứng nhất ở {pct(share, 1)} diện tích bản đồ."
    if not mask.any():
        return s + f" Trong toàn bộ vùng khảo sát, không có hãng nào vượt được {alts[base_winner]}."
    d = np.where(mask, (gx - 1) ** 2 + (gy - 1) ** 2, np.inf)
    r, c = np.unravel_index(np.argmin(d), d.shape)
    fx, fy = gx[r, c], gy[r, c]
    who = alts[int(grid[r, c])]
    return s + (f" Điểm đổi chủ gần nhất: nhân trọng số {label_x} với {fmt(fx, 2)} và {label_y} với "
                f"{fmt(fy, 2)} thì {who} sẽ thắng.")


def explain_seek(r: dict, alts, crits, names) -> str:
    i, j = r["alternative"], r["criterion"]
    who, c = alts[i], f"{crits[j]} ({names[j]})"
    if r["already_first"]:
        if r.get("tied_first"):
            return f"{who} đang đồng hạng nhất với {alts[r['leader']]}; chỉ cần cải thiện rất ít ở bất kỳ tiêu chí nào là vượt lên."
        return f"{who} đang đứng nhất, không cần cải thiện thêm."
    if not r["feasible"]:
        return (f"Dù cải thiện {c} tới mức tốt nhất của thang đo, {who} vẫn chưa vượt được "
                f"{alts[r['leader']]}. Không thể lên nhất nếu chỉ cải thiện tiêu chí này.")
    o, n = r["original"], r["new_tfn"]
    verb, direction = ("nâng", "lên") if r["type"] == 1 else ("giảm", "xuống")
    if r["pct_change_m"] is not None:
        amount = f"tức giá trị giữa thay đổi khoảng {fmt(abs(r['pct_change_m']), 1)}%"
    else:
        amount = f"tức giá trị giữa thay đổi {fmt(abs(n[1] - o[1]), 3)} điểm trên thang đo"
    return (f"{who} cần {verb} điểm {c} từ ({fmt(o[0], 3)}; {fmt(o[1], 3)}; {fmt(o[2], 3)}) {direction} khoảng "
            f"({fmt(n[0], 3)}; {fmt(n[1], 3)}; {fmt(n[2], 3)}), {amount}, để vượt {alts[r['leader']]}.")
