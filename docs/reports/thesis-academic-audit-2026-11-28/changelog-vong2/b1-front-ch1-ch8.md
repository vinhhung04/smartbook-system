# b1-front-ch1-ch8 – Văn xuôi hóa và rút gọn (Abstract, Tóm tắt, Ch1, Ch8)

Ops: 131 (28 replace, 18 insert, 85 delete); `gen.py` sinh `ops.json`. Apply: 131 ok, 0 failed.

## Gạch đầu dòng đã chuyển thành đoạn văn
- Ch1: 61 gạch → đoạn (1.1.1 hai tuyến gộp vào P797; 1.1.2 sáu vấn đề → 2 đoạn "Thứ nhất… Cuối cùng"; 1.3.2 → 2 đoạn "Thứ nhất…Thứ bảy", đủ 7 mục tiêu khớp 7 hàng Bảng 8.1; 1.4.1 → 1 đoạn; 1.4.2 → gộp vào P884 (giữ dẫn Hình 1.1); 1.4.3 → 2 đoạn; 1.5 → 2 đoạn; 1.6 → 2 đoạn (sản phẩm; đánh giá với 3 số tiêu biểu); 1.8 → 1 đoạn).
- Ch8: 22 gạch → đoạn (8.1 → 3 đoạn; 8.4 → 5 đoạn; 8.5 → 4 đoạn "Thứ nhất…Cuối cùng"). P8056 "Mở rộng nghiệp vụ" chỉ có cờ LIST (đoạn SECTION là P8059 rỗng, giữ nguyên) nên được gộp vào đoạn cuối 8.5.
- Trong phạm vi không còn dòng `[|LIST]` ngoài heading; bảng 1.1 và 8.1 giữ nguyên.

## Tỷ lệ rút gọn (ký tự văn xuôi, không tính bảng)
| Phạm vi | Trước | Sau | Giảm |
|---|---|---|---|
| Abstract | 3.708 | 1.846 | 50,2% |
| Tóm tắt | 3.560 | ~1.490 | ~58% |
| Ch1 | 20.281 | 14.621 | 27,9% |
| Ch8 | 15.281 | ~13.900 | ~9% |
| Tổng | 42.830 | 31.854 | 25,6% |

Số từ (tách theo khoảng trắng): Tóm tắt 320 kể cả dòng từ khóa (không tính tiêu đề); Abstract 275 kể cả Keywords. Ch8 giảm ít vì phải giữ đủ mọi hạn chế và số liệu của 8.4.

## Nội dung đã lược và nơi vẫn còn
- Tóm tắt/Abstract: bỏ mô tả triển khai (sao lưu, quay lui, OTP, phạm vi kho), chi tiết EWMA/tồn kho an toàn, chênh lệch 0,34–2,35 điểm % → còn ở Ch7 (và 5.x/6.x). Dòng giới hạn bỏ "di động chưa thử trên điện thoại thật" và "một người gán nhãn" để vừa 1 trang → còn ở 1.4.3 và 8.4. Câu kết quả phân bổ ngân sách dùng "đáp ứng nhu cầu tốt hơn" (thay "mức đáp ứng nhu cầu cao hơn") và "lợi ích cận biên" để vừa giới hạn từ – có thể đổi lại nếu dư chỗ.
- Ch1 1.6.2: bỏ 60/61, 1.002 ô, F1 0,855→0,957, 0,810, A1–A8, 130 truy vấn/Recall@5 0,896/90%, 18/18 (12/18), NDCG@10, 12 cấu hình Indonesia → đều còn ở Ch7 (và 18/18, 12/18, 12 cấu hình còn ở 8.3; 1.002, NDCG còn ở Tóm tắt/Bảng 8.1). verify.py: 0 số bị mất.
- Ch1 1.4.2: bỏ chi tiết từng service (Socket.IO, JWT/refresh token, reset mật khẩu, ví, xác minh ảnh đóng gói, tìm kiếm lai pgvector, Caddy, Prometheus/Grafana tùy chọn, monitoring_db) → có ở Ch4/Ch6.
- Ch1 1.3.2: bỏ liệt kê chức năng con (QR, VNPay, đề xuất đơn giá, duyệt hóa đơn, tìm ảnh bìa, tóm tắt tiếng Việt, bản tin hằng đêm, OTP hai lớp, Docker Compose) → có ở Ch3 và 8.1.
- Ch8 8.1: bỏ "chuẩn hóa thực thể theo danh mục chuẩn", "giải thích dữ kiện – suy luận – giả định – chưa biết" (vẫn ở 8.3 P8035), "khi bản phát hành lỗi…" (Ch6), "Docker Compose trên máy cá nhân".
- Ch8 8.5: giữ đủ sáu hướng, nền – bổ sung – kiểm chứng; chỉ rút câu chữ. 8.6 bỏ câu "Hệ thống đã chạy trên production, được kiểm thử nhiều tầng…" (lặp 8.2).

## Cần chủ đề tài quyết định
- Tóm tắt 320 từ là cận trên; nếu Word đếm khác (dấu "–" tính là từ) có thể vượt nhẹ – kiểm tra trên bản Word rằng vừa 1 trang.
- 1.4.3 vẫn nêu "50 cuốn" (cỡ mẫu OCR, không phải tỷ lệ) – phù hợp Q3; xóa nếu muốn 1.4.3 hoàn toàn không có số OCR.
- Dẫn chiếu "mục 7.6.2" (OCR) giữ theo rev-ids.txt.

## Kiểm tra
- `sbdoc apply`: 131 ok, 0 failed; dump + `verify.py`: 0 token số bị mất; FR 56, UC 66 mã (như gốc), IMG/MATH/bảng không đổi; không có cụm nhật ký/quảng cáo mới trong phạm vi.
- Đọc lại check.txt: thứ tự đoạn đúng (P861–P862 sau heading 1.3.2; P871–P872 trước 1.5; P7942–P7944, P7980–P7984, P7986–P7989 theo ID dump mới).
