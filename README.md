# DSS chọn nhà cung cấp pin bền vững cho trạm đổi pin xe điện

Đồ án môn IS254 – Hệ hỗ trợ quyết định, nhóm DSSR1112 (Phan Tuấn Huy, Lê Đình Duy).

Hệ thống xếp hạng 4 nhà cung cấp pin theo 15 tiêu chí bền vững bằng Fuzzy TOPSIS, dùng dữ liệu của Więckowski và cộng sự (2023), rồi cho phép người dùng thử kịch bản: đổi trọng số (what-if), bỏ từng tiêu chí, xem bản đồ vùng thắng, và tìm mức cải thiện để một nhà cung cấp lên nhất (goal seeking).

## Cài đặt

Cần cài trước (chỉ làm một lần):

1. **Python 3.11 trở lên**: tải ở https://www.python.org/downloads/ , lúc cài nhớ tick ô **"Add python.exe to PATH"**.
2. **Node.js 20 trở lên** (bản LTS): tải ở https://nodejs.org/
3. **Git**: tải ở https://git-scm.com/download/win (hoặc bấm nút Code → Download ZIP trên GitHub rồi giải nén, khỏi cần Git).

Kiểm tra bằng PowerShell: `python --version`, `node --version` đều phải in ra số phiên bản.

Lấy mã nguồn:

```powershell
cd D:git clone https://github.com/23520366-ops/DSSR1112-DSS.git
cd DSSR1112-DSS
```

## Chạy bằng một lệnh

Đứng trong thư mục mã nguồn (thư mục có file `run.ps1`), chạy:

```powershell
powershell -ExecutionPolicy Bypass -File run.ps1
```

Lưu ý: phải `cd` vào đúng thư mục chứa `run.ps1` trước, nếu không PowerShell báo "The argument 'run.ps1' ... does not exist".

Lần đầu script sẽ tạo môi trường Python, cài thư viện, cài và build giao diện (mất vài phút). Sau đó trình duyệt tự mở `http://127.0.0.1:8000`. Nhấn Ctrl+C trong cửa sổ PowerShell để dừng.

Chạy toàn bộ kiểm thử (pytest cho backend, Playwright cho kịch bản trình diễn):

```powershell
powershell -ExecutionPolicy Bypass -File run.ps1 -Test
```

Đổi cổng: `run.ps1 -Port 8080`.

## Chạy thủ công (khi phát triển)

```powershell
# Backend
cd backend
..\.venv\Scripts\python -m uvicorn dss.api:app --reload --port 8000
# Giao diện (cửa sổ khác), có hot reload, gọi API qua proxy /api
cd frontend
npm run dev        # mở http://localhost:5173
```

Tài liệu API tự sinh: `http://127.0.0.1:8000/docs`.

## Cấu trúc

```
.
├── backend/
│   ├── dss/
│   │   ├── data/          dữ liệu gốc của bài báo (CSV): tiêu chí, nhà cung cấp, ma trận mờ, trọng số
│   │   ├── dataset.py     nạp dữ liệu gốc, kết quả công bố của bài báo để đối chiếu
│   │   ├── validate.py    luật kiểm tra dữ liệu (l ≤ m ≤ u, ô trống, số âm, chia 0...)
│   │   ├── engine.py      Fuzzy TOPSIS (trùng pyFDM 1.2.3 tới 1e-9), có bản vector hóa
│   │   ├── sensitivity.py bỏ từng tiêu chí, bản đồ vùng thắng, ngưỡng đảo hạng, Monte Carlo
│   │   ├── goal_seek.py   máy đàm phán (goal seeking)
│   │   ├── explain.py     sinh câu giải thích tiếng Việt
│   │   ├── db.py          SQLite (SQLModel): nhà cung cấp, tiêu chí, đánh giá, bộ trọng số, kịch bản
│   │   ├── report_pdf.py  xuất PDF cho kịch bản
│   │   └── api.py         FastAPI
│   └── tests/             72 hàm test (116 ca), trong đó golden test đối chiếu bài báo và pyFDM
├── frontend/              React + Vite + TypeScript + Tailwind + Recharts
├── e2e/                   Playwright chạy kịch bản trình diễn và chụp ảnh màn hình
└── run.ps1                chạy một lệnh
```

## Hướng dẫn sử dụng nhanh

1. **Tổng quan**: bấm "Tính với trọng số bài báo".
2. **Dữ liệu**: xem hoặc sửa ma trận mờ 4 × 15; ô sai bị tô đỏ kèm lý do; nhập/xuất CSV; thêm, xóa nhà cung cấp; tab Từ điển tiêu chí cho phép đổi loại lợi ích/chi phí.
3. **Trọng số**: kéo thanh trượt từng tiêu chí hoặc cả nhóm; bỏ chọn ô vuông để tắt tiêu chí. Tổng luôn được chuẩn hóa về 100%.
4. **Kết quả**: hãng đề xuất, độ chênh với hạng 2, độ ổn định (Monte Carlo ±20%), có khớp bài báo không; lý do bằng lời; mở khung "Các bước tính" để thấy 6 bước của Fuzzy TOPSIS.
5. **Độ nhạy**: bảng bỏ từng tiêu chí, biểu đồ luồng thứ hạng, tornado ngưỡng đảo hạng, Monte Carlo.
6. **Bản đồ vùng thắng**: chọn hai tiêu chí hoặc hai nhóm; rê chuột xem thứ hạng; bấm vào ô để áp dụng bộ trọng số đó.
7. **Máy đàm phán**: chọn nhà cung cấp và tiêu chí, bấm "Tìm mức cần đạt"; "Quét mọi cặp hãng, tiêu chí" để xem mọi cách lên nhất.
8. **Đối chiếu bài báo**: hệ thống, pyFDM và Bảng 3 của bài báo đặt cạnh nhau.
9. **Kịch bản**: lưu, so sánh 2–3 kịch bản, xuất CSV/PDF.

Nút "Đổi nền sáng / tối" ở góc dưới thanh bên (hoặc phím T) chuyển giữa nền sáng và tối. Phím 1–9 chuyển nhanh giữa các màn hình, phím ? mở bảng phím tắt.

## Ghi chú về dữ liệu

- Bài báo không nêu tên đầy đủ của C6–C9 nên hệ thống giữ nguyên mã.
- Bài báo không nêu tiêu chí nào là chi phí. Nhóm giả thuyết C13 (thời gian giao hàng) là tiêu chí chi phí, các tiêu chí khác là lợi ích; với giả thuyết này hệ thống tái hiện đúng thứ hạng A1 > A4 > A2 > A3 và đúng ba tiêu chí làm đổi hạng (C2, C4, C11) như bài báo.
- Muốn khôi phục dữ liệu gốc: màn Dữ liệu → "Về dữ liệu gốc", hoặc xóa file `backend/dss.db`.
