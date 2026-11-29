# Changelog vòng 2 – Chương 3, 4, 6 (b3-ch3-ch4-ch6)

Phạm vi: Ch3 P1196–P4670, Ch4 P4671–P5992, Ch6 P6214–P6391. Không sửa bảng, chú thích, heading, hình, đoạn nhãn hình con "(a) …".

## 1. Gạch đầu dòng → đoạn văn (29 gạch, không còn dòng LIST ngoài bảng/heading trong phạm vi)

| Mục | Gạch | Cách làm |
|---|---|---|
| 3.1.1 Quy trình hiện tại | P1201–P1205 (5) | P1200 viết lại thành đoạn lưu thông + mua hàng; chèn 1 đoạn biên mục, kho, ra quyết định |
| 3.1.2 Các vấn đề | P1208–P1213 (6) | Gộp vào P1207, "Thứ nhất … Thứ sáu" |
| 3.2.2 Tác nhân hệ thống | P1242–P1246 (5) | Gộp vào P1241 ("năm tác nhân hệ thống") |
| 3.4.1 | P1449–P1450 (2) | 1 đoạn, "Yêu cầu thứ nhất/thứ hai/thứ ba" (giữ 1 giây, dạng luồng, mở rộng độc lập) |
| 3.4.2 | P1452–P1456 (5) | 1 đoạn, "thứ nhất … thứ năm" (giữ HMAC-SHA256, 5 phút, 5 lần, 60 giây, 10 lần/giờ) |
| 3.4.3 | P1458–P1460 (3) | 1 đoạn, "thứ nhất … thứ ba" |
| 3.4.4 | P1462–P1464 (3) | 1 đoạn, "thứ nhất … thứ ba" |

Mỗi yêu cầu phi chức năng vẫn là một câu riêng theo đúng thứ tự cũ, nên các hàng 3.4.x của Bảng 7.29 vẫn đối chiếu được.

## 2. Tỷ lệ rút gọn (ký tự văn xuôi ngoài bảng; không tính heading, chú thích, hình, nhãn hình con)

| Chương | Trước | Sau | Giảm |
|---|---|---|---|
| Ch3 | 27.673 | 23.384 | 15,5% |
| Ch4 | 28.219 | 20.631 | 26,9% |
| Ch6 | 17.373 | 12.745 | 26,6% |
| Tổng | 73.265 | 56.760 | 22,5% (số từ: 21,3%) |

Ch3 giảm ít hơn vì: chuyển 29 gạch thành văn xuôi phải thêm từ nối; mỗi yêu cầu phi chức năng phải giữ nguyên ngưỡng và nhận diện được; khoảng 40 đoạn dẫn sơ đồ ở 3.6–3.7 vốn đã 1–2 câu. Các đoạn dẫn dài (3.7: P4408, P4443+P4444, P4451, P4458–P4459, P4470, P4486, P4504…) đã rút còn 1–3 câu nêu điểm cốt lõi.

## 3. Thay đổi đáng chú ý

- P4444 (đoạn dẫn thứ hai của Hình 3.16) bị xóa, nội dung gộp vào P4443.
- Ch4 4.1.4: P4781 tách thành hai đoạn (cấu hình triển khai; mạng và giới hạn container). 4.2.2: P4815 tách thành hai đoạn (quy tắc nghiệp vụ, phạm vi kho; nguyên tắc từ chối khi lỗi).
- Ch4 4.5.3: mỗi đoạn lý do thiết kế của bảng CSDL còn 1–2 câu. 4.6: mỗi hình 1–2 câu.
- Ch6: viết lại 6.10.2 theo khuôn "quyết định → lý do → đánh đổi" (dừng ứng dụng, sửa xuôi; đổi lại ngừng phục vụ); bỏ cụm "commit SHA" trong văn xuôi (thay "mã phiên bản"), tránh "phiên bản trước".
- Kết chương 3, 4, 6: mỗi chương 2 đoạn ≤ 120 từ; Ch3 nêu "năm tác nhân hệ thống" thay vì liệt kê lại tên.

## 4. Nội dung đã lược và nơi vẫn còn

- Ch3 P4504: chi tiết Semantic Planner bật mặc định, bước trích nhận định tắt mặc định → còn ở Ch5 (P6093, P6098) và Ch1.
- Ch3 P4470: "không đếm được cuốn nào là không khớp", "chuẩn hóa bỏ dấu" → còn ở Ch5 (P6198).
- Ch3 P4443: tên endpoint /webhooks/vnpay/return, /ipn → còn ở 6.7 (P6354); tên bảng fine_payment_intents, fine_payments → bỏ khỏi văn xuôi (fine_payments không xuất hiện ở nơi khác trong báo cáo; nếu cần giữ, thêm lại vào P4443).
- Ch3 P4486: băm ảnh, mã vạch EAN-13 ở trình duyệt → còn ở Ch5 (pipeline OCR).
- Ch3 P4349, P4451: bỏ câu outbox lặp (đã có ở 3.4.3, 4.1.3, 6.4.3).
- Ch4 P4678: chu kỳ đồng bộ 300 giây → còn ở Bảng 6.3.
- Ch4 P4781: cổng 5173/3000 → còn ở P6376; VPS 6 vCPU, 12 GB, tên miền → còn ở P6379; danh sách tên volume, giới hạn PostgreSQL 2 GB, biến MONITORING_DB_PASSWORD/MONITORING_INGEST_TOKEN ≥ 24 ký tự, cổng 127.0.0.1:3100 → bỏ (chi tiết cấu hình, không phải kết quả). verify.py chỉ báo mất token `127` (địa chỉ localhost), không phải số kết quả.
- Ch4 P4787–P4788: tên biến REGISTRATION_EMAIL_VERIFICATION, STAFF_EMAIL_OTP_MODE, OTP_HMAC_SECRET, bảng email_otp_challenges, đường dẫn /auth/login/verify-otp → bỏ (ý "bật mặc định", ba mức off/optional/required giữ bằng tiếng Việt).
- Ch4 P4791: ví dụ ba quyền monitoring.* → bỏ. P4815: đường dẫn /iam/users/:id/warehouse-scopes, /api/borrow-integration… → bỏ (Phụ lục B).
- Ch4 P4817: lấy quyền qua /auth/me; liệt kê đủ mười thao tác cấm → rút còn ví dụ (danh sách đầy đủ ở Ch5).
- Ch4 P5957: mô tả chi tiết 2 trường xung đột (NXB khác nhau, tác giả khác nguồn ISBN) → bỏ; số 8/3/2 giữ.
- Ch6: tên tệp vnpay.service.js, *.controller.js, deploy-production.yml, reindex_embeddings.py, EXPO_PUBLIC_*, OTP_HMAC_SECRET, định danh com.smartbook.picking; MeterProvider; danh sách 9 image; nội dung chi tiết từng bản dump → bỏ. Bảng 6.1–6.3 giữ nguyên.

## 5. Kiểm tra

- `sbdoc apply`: 163 ops, **0 failed**. `verify.py`: FR 56/56, UC 66/66 mã (gồm cả mã UC36 được nhắc trong ghi chú), NFR-AI 7/7, IMG 182/182, MATH 18/18, bảng 141/141.
- Số liệu mất: chỉ `127` (127.0.0.1) – không phải kết quả.
- Cụm nhật ký: trong phạm vi không còn "phiên bản trước"/"commit" ở văn xuôi; "commit SHA" còn trong ô Bảng 6.2 (T101.r10, không sửa bảng); "không còn" ở Ch3 nằm trong bảng đặc tả use case.
- Không còn dòng `[|LIST]`/`[List Paragraph|LIST]` ngoài bảng trong Ch3, Ch4, Ch6.

## 6. Điểm cần chủ đề tài quyết định / đề nghị cho phạm vi khác

- Ch3 giảm 15,5% (dưới mức 25%); muốn giảm thêm phải gộp các đoạn dẫn sơ đồ tuần tự ngắn hoặc bỏ phần mô tả quy ước ký hiệu ở P4340/P4408.
- Bảng 6.2 ô "image gắn theo commit SHA" nên đổi thành "gắn theo mã phiên bản" (sửa bảng, ngoài quyền của vòng này).
