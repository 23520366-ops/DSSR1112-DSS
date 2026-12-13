"""Xuất báo cáo PDF một trang cho một kịch bản (matplotlib, không cần thư viện ngoài)."""
from __future__ import annotations

import io

import matplotlib

matplotlib.use("Agg")
from matplotlib.backends.backend_pdf import PdfPages  # noqa: E402
from matplotlib.figure import Figure  # noqa: E402

COLORS = ["#2B4C9B", "#D9480F", "#2F9E44", "#7048E8", "#868E96", "#C2255C"]


def scenario_pdf(sc: dict) -> bytes:
    res = sc["result"]
    matplotlib.rcParams["font.family"] = "DejaVu Sans"
    buf = io.BytesIO()
    with PdfPages(buf) as pdf:
        fig = Figure(figsize=(8.27, 11.69))   # không dùng pyplot để an toàn khi nhiều request cùng lúc
        fig.text(0.08, 0.95, "BÁO CÁO KỊCH BẢN – DSS CHỌN NHÀ CUNG CẤP PIN", fontsize=14, weight="bold")
        fig.text(0.08, 0.925, f"Kịch bản: {sc['name']}    |    Thời gian: {sc['created_at']}", fontsize=10)
        fig.text(0.08, 0.905, f"Cách tính: {'theo bài báo (pyFDM)' if res['mode'] == 'paper' else 'nghiệm lý tưởng động'}"
                 f"    |    Số tiêu chí đang bật: {len(res['criteria'])}", fontsize=10)
        ax = fig.add_axes([0.1, 0.62, 0.8, 0.25])
        sup = res["suppliers"]
        bars = ax.bar(sup, res["cc"], color=[COLORS[i % len(COLORS)] for i in range(len(sup))])
        for b, v in zip(bars, res["cc"]):
            ax.text(b.get_x() + b.get_width() / 2, v, f"{v:.4f}", ha="center", va="bottom", fontsize=9)
        ax.set_ylabel("CC")
        ax.set_ylim(0, max(res["cc"]) * 1.18)
        ax.set_title("Hệ số gần tương đối (CC) – càng cao càng tốt", fontsize=11)
        ax.spines[["top", "right"]].set_visible(False)
        fig.text(0.08, 0.57, "Thứ hạng: " + " > ".join(res["order"]), fontsize=11, weight="bold")
        import textwrap
        y = 0.54
        text = res["explanation"]["text"] + (f" Ghi chú: {sc['note']}" if sc.get("note") else "")
        for line in textwrap.wrap(text, 95)[:8]:
            fig.text(0.08, y, line, fontsize=9.5)
            y -= 0.018
        ax2 = fig.add_axes([0.08, 0.05, 0.84, max(0.15, y - 0.08)])
        ax2.axis("off")
        rows = [[c, res["criteria_names"][j][:34], f"{res['weights'][j]:.4f}",
                 "Lợi ích" if res["types"][j] == 1 else "Chi phí"] for j, c in enumerate(res["criteria"])]
        t = ax2.table(cellText=rows, colLabels=["Mã", "Tiêu chí", "Trọng số", "Loại"], loc="upper center",
                      colWidths=[0.08, 0.55, 0.15, 0.15])
        t.auto_set_font_size(False)
        t.set_fontsize(8.5)
        t.scale(1, 1.25)
        pdf.savefig(fig)
    return buf.getvalue()
