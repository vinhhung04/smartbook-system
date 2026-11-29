# Changelog – Chương 7 (vòng 3)

Tệp: `ops.json` (88 ops, sinh bằng `gen.py`), `mapping.json`, `check.xml`/`check.txt` (apply: 88 ok, 0 failed).

## Cấu trúc mới
7.1 Mục tiêu và phạm vi kiểm thử (P6296/P6297 viết lại) · 7.2 Môi trường, phương pháp và quy ước ghi nhận (đoạn phương pháp mới, P6298, đoạn quy ước mới gộp P6395, P6396 sửa dẫn chiếu, Bảng 7.N1 mới, Bảng 7.1, 7.2) · 7.3 Kết quả kiểm thử tự động (7.3.1 đơn vị + CI 10/10; 7.3.2 VNPay; 7.3.3 giao diện đầu – cuối: Bảng 7.7, 110 ca 93/17) · 7.4 Kết quả kiểm thử tích hợp và kiểm thử tải (7.4.1 Bảng 7.5, 7.6 + đoạn 11/14; 7.4.2 Bảng 7.8; 7.4.3 phân tích "Thứ nhất…Thứ tư") · 7.5–7.9 Nhóm 1–5 (Bảng 7.N2–7.N6, 8 cột) · 7.10 FR (Bảng 7.28 + tổng hợp 27/14/12/3) · 7.11 AI (7.11.1 Bộ dữ liệu và chỉ số = 7.2+7.3 cũ; 7.11.2–7.11.12 = 7.5.1–7.5.11; 7.11.13–7.11.15 = 7.6.1–7.6.3) · 7.12 NFR (Bảng 7.29 dựng lại 5 cột: Mục/Mã | Yêu cầu | Kết quả có căn cứ | Giới hạn đánh giá | Kết quả; đủ 21 dòng, 13/1/4/3) · 7.13 Hạn chế và thảo luận (4 đoạn gộp 7.8.1–7.8.3) · 7.14 Kết luận chương (1 đoạn).
Xóa heading: P6397, P6461, P7472, P7875, P7877, P7879; xóa đoạn P6395, P7473, P7882, P7885 (nội dung đã gộp nơi khác). Bảng 7.29 cũ (T132) thay bằng bảng dựng lại, giữ chú thích P7783.

## Bảng ca kiểm thử và nguồn bằng chứng
- 7.N2 (XT-01..07): XT-01 Bảng 7.7 (đăng nhập 3/3); XT-02 Bảng 7.5/7.6 (97); XT-03 Bảng 7.5 (88) + 7.6 (85/86); XT-04 Bảng 7.5 (14), 7.7 (1/1); XT-05 Bảng 7.5 + P6603 + P6744 (403/401); XT-06 P6604, P7881, Bảng 7.4 (phạm vi kho); XT-07 P6604, P6680 (OTP).
- 7.N3 (LT-01..07): LT-01..03 Bảng 7.5/7.6; LT-04 Bảng 7.8; LT-05 Bảng 7.7 + P6679 (Không đạt, dữ liệu customer01); LT-06 mục 7.4.5 (16 ca); LT-07 P6680/P6700 (Bỏ qua).
- 7.N4 (KV-01..07): KV-01, 02, 05, 06 Bảng 7.5/7.6; KV-03 Bảng 7.7 + P6679; KV-04 Bảng 7.28 FR-28/FR-30; KV-07 P6680 + FR-29 (Bỏ qua).
- 7.N5 (TX-01..07): TX-01 Bảng 7.26; TX-02 P6680 (Bỏ qua); TX-03 Bảng 7.27; TX-04 P7539 (f97a13ea, 28/49, Không đạt); TX-05 P7539/P7540; TX-06 Bảng 7.5, P7544; TX-07 Bảng 7.6 (Không đạt, kiểm tra lỗi thời theo P7878).
- 7.N6 (AI-01..07): Bảng 7.18 từng bước, tiền điều kiện P6920, kết quả P7014/P7015 (1,2 phút; 17 ca bỏ qua).
Mỗi bảng có câu sau bảng nói ca thuộc tổng nào; không ca nào cộng thêm vào tổng.

## Bổ sung khác
Đoạn dẫn mới cho Bảng 7.19 (trước đó không có); câu giới hạn nối vào P6719, P6745, P6842, P6918, P7054, P7536, P7544. Ô T106.r1 viết lại dải "7.4.2–7.4.4" thành "7.4.2, 7.4.3, 7.4.4" để ánh xạ đúng.

## Kết quả script số liệu (`numcheck.py`, so tập số Chương 7 d33-ids.txt ↔ check.txt)
Không có số nào biến mất; không có số mới. Giảm số lần xuất hiện chỉ ở số dẫn chiếu: 7.1 (10→9), 7.4.1 (2→1, đoạn P6467 cũ "7.4.1 đến 7.4.5"), 7.29 (3→2), 3.4 và 3.7 (một dẫn chiếu "mục 3.4/Bảng 3.7" trong P7546 cũ, nay nằm ở P7782). Grep cụm giọng nhật ký: không có trong văn bản mới ("biến thể" còn lại là "câu biến thể", không phải ấn bản).

## Dẫn chiếu tới Chương 7 ở chương khác (kiểm tra sau ánh xạ)
P1016 (7.5.10), P1028 (7.6.2), P5914, P5916 (7.5.8), P5932, P5933 (7.5.9), P6002 (7.5.3), P6006, P6011 (7.5.2, 7.5.6), P6108 (7.5.10), P7889 (7.7 → 7.10, nhưng câu nói "mỗi yêu cầu được đối chiếu" gồm cả NFR nay ở 7.12 — nên sửa thành "mục 7.10 và 7.12"), P7930 ("mục 7.4.3, 7.4.4" → 7.3.3, 7.4.2), T133.r2/r4/r5/r7 (7.4.5, 7.6.2, 7.6.3, 7.5.6). Brief.md Q3 nhắc "mục 7.6.8" — mục này không tồn tại trong d33; OCR ở 7.6.2 → 7.11.14.

## Cần chủ đề tài quyết định
1. Bảng 7.N6 lặp nội dung Bảng 7.18 (brief yêu cầu giữ cả hai); có thể bỏ cột "Thời gian trả lời" ở một bảng.
2. Cột Kết quả dùng "Đạt / Không đạt / Bỏ qua", kèm ghi chú ngắn trong ngoặc ở LT-05, TX-07; XT-03 và XT-05 ghi Đạt theo đợt 05/10 (chi tiết chạy lại ghi ở cột Thực tế).
3. Mục 7.11 có 15 heading 3; nếu thấy dài có thể tách thành hai heading 2 (sẽ phải đổi số 7.12–7.14).
4. Ánh xạ "7.4" cũ → "7.3" (mục gốc chia sang 7.3 và 7.4 mới); "7.7" → "7.10" (phần NFR sang 7.12).
