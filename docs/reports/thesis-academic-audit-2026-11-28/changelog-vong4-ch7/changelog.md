# Vòng 4 – Chương 7 rút gọn theo Chương 7 bài mẫu

Nguồn: `work/d34` (Ch7 = P6304–P8282). Ops sinh bằng `out4/c7/gen.py`. 252 ops (76 sửa/chèn, 176 xóa), apply `0 failed`.

## Cấu trúc mới
- Tên chương giữ nguyên; mở chương 2 câu (P6305).
- 7.1 Mục tiêu và phạm vi (1 đoạn, bốn câu hỏi).
- 7.2 Môi trường, phương pháp, quy ước: 2 đoạn (gộp quy ước và bốn mức đáp ứng) + Bảng 7.1 (giữ, viết gọn ô). Một câu nêu kết quả gắn với phiên bản được đánh giá trên CI (GitHub Actions) và Docker Compose.
- 7.3 Kết quả kiểm thử tự động: Bảng 7.N1 (Nhóm | Số trường hợp | Đạt | Không đạt | Bỏ qua; giữ đủ số theo gói, tổng 3.477/3.317/0/160) + 2 đoạn (CI đạt mọi job; đầu – cuối 93/110, 17 bỏ qua vì nguồn ngoài; bộ 20 ca giao diện).
- 7.4 Kết quả kiểm thử tích hợp và kiểm thử tải: Bảng 7.N2 (7 nhóm kịch bản) + 2 đoạn (35/35 luồng CI; ba kịch bản cần cập nhật; kiểm thử tải viết bằng lời). Tiểu mục 7.4.1 "Phân tích các điều kiện nghiệp vụ đã kiểm" (Thứ nhất…Thứ tư, không số). Đặt dưới 7.4 thay vì 7.3 vì phân tích dựa trên kết quả tích hợp và tải.
- 7.5–7.9 Nhóm 1–5: 1–2 câu dẫn + bảng 8 cột, 4 ca mỗi nhóm (Bảng 7.N3–7.N7). Cột Dữ liệu/Thực tế viết bằng lời.
- 7.10: Bảng 7.N8 `Mã | Yêu cầu | Mức đáp ứng | Căn cứ kiểm chứng và giới hạn`, đủ 56 FR, mức giữ nguyên (script so khớp với T117 của d34), căn cứ dẫn tới XT/LT/KV/TX/AI, mục 7.3, 7.4, 7.11; câu tổng hợp 41 (27/14), 12, 3.
- 7.11 "Đánh giá cơ chế trí tuệ nhân tạo": 2 đoạn + Bảng 7.N9 (11 dòng) + 1 đoạn giới hạn.
- 7.12: Bảng 7.N10 (8 nhóm, `Nhóm yêu cầu | Kết quả có căn cứ | Giới hạn đánh giá`) + câu 13/1/4/3 trên 21.
- 7.13: 3 đoạn ngắn; 7.14: 1 đoạn.
- Ước lượng độ dài (văn xuôi / số dòng bảng / ký tự bảng): mới 11,5k / 130 / 26k; bài mẫu 10,9k / 103 / 19k; d34 50k / 364 / 64k. Chênh lệch chủ yếu do bảng FR 56 dòng (mẫu 16).

## Nhóm ca đại diện (nguồn trong d34)
- XT-01 (XT-01 cũ), XT-02 (XT-02), XT-03 (XT-05), XT-04 (XT-06).
- LT-01 (LT-01), LT-02 (gộp LT-03 tranh chấp và LT-04 tải), LT-03 (LT-06 VNPay, 16 ca), LT-04 (LT-05, Không đạt do dữ liệu tài khoản thử).
- KV-01, KV-02, KV-03 (giữ mã), KV-04 (KV-04 chuyển kho).
- TX-01 (TX-01), TX-02 (TX-03), TX-03 (TX-04, Không đạt), TX-04 (TX-05, Đạt).
- AI-01 (AI-01), AI-02 (gộp AI-03 và AI-04), AI-03 (gộp AI-05 và AI-06), AI-04 (AI-07).

## Đã lược (không xóa kết quả khỏi báo cáo nguồn; chỉ còn ở dạng lời hoặc bỏ chi tiết)
- Bảng phiên bản P1–P6, bảng các đợt đánh giá, bảng bộ dữ liệu, các đoạn môi trường chi tiết (Node/Python, mô hình qwen, ngày chạy).
- Bảng kết quả giao diện 20 ca, bảng 14 kịch bản tích hợp, bảng chạy lại tại P4/P5, bảng k6 (số yêu cầu, ms, p95, 409/429) – thay bằng Bảng 7.N2 và đoạn văn; đoạn ba vấn đề môi trường khi chạy tích hợp.
- Toàn bộ bảng AI chi tiết cũ (Bảng 7.15–7.34), Hình 7.1, 7.2 và các đoạn chỉ số/định nghĩa chỉ số; chỉ giữ các số đang nêu ở Tóm tắt, Abstract, Ch1, Ch8.
- Bảng NFR 21 dòng – thay bằng 8 nhóm; đoạn lỗi vận hành chi tiết ở Hạn chế (kết nối PostgreSQL 82/100/200, 64/65/68 quyền, cảnh báo React) – còn một câu tổng quát.
- Ca đại diện bị bỏ: XT-03, XT-04, XT-07 cũ, LT-07 (VNPay sandbox, Bỏ qua – còn nêu ở 7.3, 7.13, 7.14), KV-05, KV-06 (độ bền sự kiện – còn ở Bảng 7.N2 và mục 7.4.1), KV-07 (Bỏ qua – còn ở FR-29), TX-02 (ISBN trên CI, Bỏ qua – còn ở 7.3), TX-06, TX-07 (ảnh bìa – còn ở Bảng 7.N2, FR-39).

## Dẫn chiếu ngoài chương đã sửa
- `mục 7.11.x` → `mục 7.11`: P882, P1038 (7.11.14), P980, P5924, P5926 (7.11.9), P995 (7.11.8), P1026, P6118 (7.11.11), P5942, P5943 (7.11.10), P6012 (7.11.4), P6016 (7.11.3).
- P6021: `mục 7.11.3 (Bảng 7.18 và Bảng 7.19)` → `mục 7.11 (Bảng 7.N9)`; `(mục 7.11.7)` → `(Bảng 7.N7)`.
- P6112: `(Bảng 7.14)` → `(Bảng 7.N8)`.
- P8316: `Bảng 7.14` → `Bảng 7.N8`, `Bảng 7.35` → `Bảng 7.N10`.
- P8327: `(Bảng 7.7)` → `(Bảng 7.N2)`; `(mục 7.3.3, 7.4.2)` → `(mục 7.3, mục 7.4)`.
- Bảng 8.1 (T139.r1–r7, cột bằng chứng): 7.14/7.35 → N8/N10; 7.5/7.6/7.7 → N2, N5; 7.8 → N4 (không bán vượt) và N10 (23,5 ms); mục 7.3.2 → LT-03; 7.16–7.34, 7.19, 7.21, 7.26–7.32 → N9; mục 7.11.7 → N7; mục 7.11.15 → N2. Phần chữ còn lại của mỗi ô giữ nguyên.
- P8286 (`mục 7.10`, `mục 7.12`) không cần sửa. Không có dẫn chiếu `Hình 7.x` ngoài chương.

## Kiểm tra
- `python -I tools\sbdoc.py apply work\d34\word\document.xml out4\c7\ops.json out4\c7\check.xml` → `applied 252 ok, 0 failed`; dump `check.txt`, đã đọc lại toàn Chương 7.
- `numcheck.py`: mọi số ở Ch1 và Ch8 có trong Ch7 mới; Abstract chỉ "thiếu" 0.352, 0.428, 1,002 do định dạng tiếng Anh (Ch7 có 0,352, 0,428, 1.002).
- Không còn `Bảng 7.2`–`7.35`, `Hình 7.x` hoặc `mục 7.x.y` (trừ mapping) ngoài chương; grep giọng nhật ký trong Ch7 không còn kết quả.
- Chú thích bảng mới chèn bằng `like` = P6313 nên mất trường SEQ (giống vòng 3); người điều phối đánh số lại.

## Cần chủ đề tài quyết định
- Bảng 7.N8 bỏ các dòng nhóm phân hệ (bảng dựng mới không gộp ô); thứ tự FR vẫn theo Bảng 3.2–3.6.
- Ch8 vẫn giữ nhiều số (23,5 ms, 97 kiểm tra, 108 lượt, 130 truy vấn, 67 cuốn…), nên Ch7 phải giữ các số này trong Bảng 7.N2, 7.N9, 7.N10. Nếu muốn Ch7 ít số hơn nữa, cần rút số ở Ch8 trước.
