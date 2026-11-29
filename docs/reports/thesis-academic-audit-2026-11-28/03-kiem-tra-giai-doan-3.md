# Kiểm tra Giai đoạn 3

## 1. Số liệu của bản gốc không còn xuất hiện ở bản mới (4 token)

- `30%` (KẾT LUẬN): …Câu trả lời của trợ lý vẫn còn lỗi ở khoảng 30% số lượt trong tập kiểm thử, chủ yếu là …
- `174` (PL): …<TABLE rows=174 cols=4>…
- `09388` (TLTK): …2025), “Qwen3 Technical Report”, arXiv preprint arXiv:2505.​09388.…
- `154` (ĐÁNH GIÁ VÀ THẢO LUẬN): …ng cách khác trước khi VNPay xác nhận. Các ca này nằm trong 154 ca đạt của Borrow Service ở  . Dữ liệu …

## 2. Cụm từ cần rà (bản mới, theo chương)

| Cụm | Số lần theo chương |
|---|---|
| `phiên bản cũ` | PHÂN TÍCH YÊU CẦU: 1 |
| `phiên bản trước` | HIỆN THỰC VÀ TRIỂN KHAI: 2, ĐÁNH GIÁ VÀ THẢO LUẬN: 2 |
| `commit` | HIỆN THỰC VÀ TRIỂN KHAI: 3, ĐÁNH GIÁ VÀ THẢO LUẬN: 1 |
| `bản cập nhật` | HIỆN THỰC VÀ TRIỂN KHAI: 1 |
| `không còn` | CƠ SỞ LÝ THUYẾT: 2, PHÂN TÍCH YÊU CẦU: 5, GIẢI PHÁP CÔNG NGHỆ: 1, ĐÁNH GIÁ VÀ THẢO LUẬN: 1 |

- FR: gốc 56 mã, mới 56 mã; mất: —; thêm: —

- UC: gốc 66 mã, mới 66 mã; mất: —; thêm: —

- NFR-AI: gốc 7 mã, mới 7 mã; mất: —; thêm: —
- Đoạn có IMG: gốc 182, mới 182
- Đoạn có MATH: gốc 18, mới 18
- Bảng: gốc 138, mới 141
