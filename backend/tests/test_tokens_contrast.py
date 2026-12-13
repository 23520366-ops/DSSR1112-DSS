"""Kiểm tra tương phản chữ/nền của bảng màu dùng chung (WCAG 2.1).

Cặp thường phải >= 4.5:1. Chữ mờ (faint) chỉ dùng cho chữ >= 14px đậm hoặc >= 18px,
nên áp ngưỡng chữ lớn 3:1.
"""
import json
from pathlib import Path

import pytest

TOKENS = json.loads((Path(__file__).resolve().parents[2] / "frontend" / "src" / "tokens.json").read_text(encoding="utf-8"))


def _lum(hex_color: str) -> float:
    h = hex_color.lstrip("#")
    rgb = [int(h[i:i + 2], 16) / 255 for i in (0, 2, 4)]
    lin = [c / 12.92 if c <= 0.04045 else ((c + 0.055) / 1.055) ** 2.4 for c in rgb]
    return 0.2126 * lin[0] + 0.7152 * lin[1] + 0.0722 * lin[2]


def contrast(a: str, b: str) -> float:
    la, lb = sorted((_lum(a), _lum(b)), reverse=True)
    return (la + 0.05) / (lb + 0.05)


CASES = [(theme, fg, bg, 4.5) for theme in ("light", "dark") for fg, bg in TOKENS["contrast_pairs"]]
CASES += [(theme, fg, bg, 3.0) for theme in ("light", "dark") for fg, bg in TOKENS["contrast_large_only"]]


@pytest.mark.parametrize("theme,fg,bg,need", CASES)
def test_contrast(theme, fg, bg, need):
    t = TOKENS[theme]
    r = contrast(t[fg], t[bg])
    assert r >= need, f"{theme}: {fg} {t[fg]} trên {bg} {t[bg]} = {r:.2f} < {need}"


def test_supplier_colors_fixed():
    s = TOKENS["suppliers"]["light"]
    assert s == {"A1": "#1F3A5F", "A2": "#E09F3E", "A3": "#B8BEC6", "A4": "#3E8E82"}


def test_supplier_colors_distinct_lightness():
    """Bốn màu hãng phải khác nhau cả độ sáng (đọc được khi in đen trắng)."""
    for theme in ("light", "dark"):
        lums = sorted(_lum(v) for v in TOKENS["suppliers"][theme].values())
        assert all(b - a > 0.03 for a, b in zip(lums, lums[1:])), (theme, lums)
