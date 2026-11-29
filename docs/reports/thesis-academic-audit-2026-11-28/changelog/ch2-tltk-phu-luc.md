# Changelog – a2: Chương 2, Tài liệu tham khảo, Phụ lục A, Phụ lục B

Tệp: `ops.json` (146 thao tác, sinh bằng `gen_ops.py`), `new_refs.json` (10 tài liệu), `changelog.md`. Kết quả apply: **146 ok, 0 failed**. Mọi ID dưới đây là ID gốc trong `ids.txt`.

## (a) Thay đổi quan trọng

| ID | Trước → sau | Lý do / căn cứ |
|---|---|---|
| P930 | Mở chương chung chung → 3 câu: chương phục vụ hai bài toán (AI hỗ trợ ra quyết định, AI trích xuất thông tin sách), lộ trình nội dung, giới hạn diễn giải (chỉ khái niệm + nguyên tắc; chi tiết ở Ch4–6) | Việc 7; khuôn A.3 |
| P944 | Lấy bù mô tả "hệ thống tạo phiếu lấy bù nối tiếp phiếu gốc" → khái niệm chung (lượt lấy bù, cộng dồn số đã lấy); chỉ nhãn in đậm (trước đó cả đoạn bị in đậm) | VĐ 39 (L747) |
| P949 | "nhà cung cấp … không bao giờ được tự tạo phiếu nhập" (quy tắc SmartBook) → nguyên tắc chung tách biệt vai trò giữa bên cung cấp và bên mua | VĐ 39 (L752) |
| P953 | "một ấn bản có thể có nhiều biến thể lưu kho" → bỏ "biến thể"; thêm "Trong SmartBook, mỗi ấn bản được quản lý tồn kho riêng" | Thuật ngữ ấn bản (quy tắc 7) |
| P987 | "[34], [19]" → "[19], [34]" | Việc 8 |
| P992 (heading 2.2.4) | "Giao tiếp thời gian thực và khả năng quan sát" → "… khả năng quan sát hệ thống phân tán" (giữ số mục) | Việc 2 (được phép đổi chữ) |
| P994 + 1 đoạn mới | Bỏ "Loki lưu log, Tempo lưu trace", "Ở phiên bản hiện tại", "đã được loại khỏi cấu hình", chi tiết /metrics → ba trụ cột ở mức lý thuyết [28]; đoạn mới "Trong SmartBook, nhóm chọn áp dụng trụ cột số đo … vì một máy chủ đơn …; đổi lại … chưa áp dụng truy vết phân tán và log tập trung … nêu trong phần hạn chế ở Chương 8" | VĐ 13. Dẫn "phần hạn chế ở Chương 8" thay vì số mục vì Ch8 đang tái cấu trúc (8.2 hiện tại → dự kiến 8.4) |
| P999, P1000 | Thêm trích dẫn HMAC (RFC 2104) và xoay vòng/phát hiện tái sử dụng refresh token (RFC 9700) | VĐ 44 |
| P1002 | Bỏ tên quyền cụ thể (inventory.purchase.approve…) → định nghĩa đặc quyền tối thiểu + "Trong SmartBook … (mục 4.2.2)" | VĐ 39 (L790) |
| P1011 | "hồi quy tuyến tính trên chuỗi" → "phương pháp bình phương tối thiểu trên chuỗi quan sát" (khớp 5.2.1) | VĐ 21 |
| mới sau P1014 (2 đoạn) | (1) Ghi rõ (2.2)–(2.4) là cách kết hợp riêng do đề tài xây dựng, khác phương pháp Holt [14]; (2) lý thuyết nhu cầu gián đoạn: Croston, SBA, TSB, và vai trò mô hình cơ sở ở 7.7.3 | VĐ 21, 41; Bảng 7.20 dùng Croston/SBA/TSB |
| P1015 | "huấn luyện trên phần trước" → "ước lượng mô hình trên phần trước"; mô hình cơ sở thêm "các phương pháp cho nhu cầu gián đoạn"; "giá trị cuối" → "giá trị gần nhất" (khớp Bảng 7.20) | VĐ 3, 21 |
| mới trước P1018 | Định nghĩa "mức phục vụ theo chu kỳ" và "mức đáp ứng nhu cầu" [37], nêu mục nào dùng đại lượng nào | VĐ 22; quy tắc 7 |
| P1020 | "mức phục vụ (z = 1,645 cho mức phục vụ 95%)" → "mức phục vụ theo chu kỳ" | VĐ 22 |
| P1028 | Thêm định nghĩa hiệu chuẩn, điểm Brier, ECE (có trích dẫn) và dẫn sang 5.2.5, 7.7.2 | VĐ 41; Bảng 7.19 dùng Brier, ECE |
| P1030 + 4 đoạn mới | Viết lại 2.4.5: thanh lọc (giữ CREW, "biến thể" → "ấn bản", nêu giới hạn tiêu chí); phân bổ ngân sách theo giá trị cận biên; Poisson, vị thế tồn kho, chu kỳ xem xét định kỳ [37]; Kaplan–Meier với dữ liệu kiểm duyệt; đoạn "Trong SmartBook" dẫn 5.2.3 và 7.7.4 kèm giới hạn (giả định Poisson, chu kỳ cố định, mức đáp ứng là ước lượng). **Bỏ hoàn toàn** thuật toán tham lam cũ, "trước ngày 18/10/2026", "Phiên bản hiện tại", "cách phân bổ cũ" | VĐ 11, 41; nội dung khớp 5.2.3 (P5987–P5989) và 7.7.4 (P7083, P7409) |
| P1035 | Trích dẫn function calling [36] → [27] (OpenRouter API Reference); thêm câu riêng về Toolformer giữ [36]; dẫn 5.2.6 | VĐ 42 |
| P1039 | Bỏ "đo lường và giảm ảo giác một cách khách quan…" → nguyên tắc 3 chỉ kiểm soát lỗi đối chiếu được với dữ liệu công cụ, không phát hiện mọi dạng ảo giác | VĐ 42 |
| P1040 | XAI: dẫn nguyên tắc giải thích của [3] (không thêm nguồn XAI mới); phân loại dữ kiện/suy luận/giả định/chưa biết chỉ nhắc ngắn, dẫn 5.2.6, 5.2.7; câu giới hạn "không phải kỹ thuật giải thích bên trong mô hình" | VĐ 42 |
| P1045 | Tách ý: pgvector bổ sung véc-tơ + HNSW [29]; tìm kiếm toàn văn là tính năng của PostgreSQL | VĐ 43; căn cứ mã: `services/ai-service/pg_vector_store.py` dùng `to_tsvector`/`plainto_tsquery`/`unaccent` |
| P1053 | Bỏ "Ngưỡng quyết định được hiệu chỉnh trên một nửa bộ dữ liệu…" (chi tiết hiện thực) → nguyên tắc chung chọn ngưỡng trên một phần dữ liệu, báo cáo trên phần còn lại; dẫn 5.4 | VĐ 39 (L841) |
| mới sau P1053 (2 đoạn) | Lý thuyết hệ gợi ý: lọc theo nội dung, lọc cộng tác (item-based), kết hợp; chỉ số HR@k, Recall@k, NDCG@k, MRR; dẫn 5.5, 7.7.5; giới hạn đánh giá ngoại tuyến | VĐ 41; Bảng 7.25 dùng đúng các chỉ số này |
| P1056 | "hệ thống chỉ gọi thêm nguồn…" (quy tắc SmartBook) → nguyên tắc chung + "Trong SmartBook … mục 5.3.2" | VĐ 39 (L844) |
| P1060 | Bỏ chi tiết hiện thực (giới hạn "năm trang") → lý do lý thuyết (noisy-OR giả định độc lập, sao chép vi phạm giả định); dẫn 5.3.3 | VĐ 39 (L848); chi tiết số (50%, chặn 0,97) vẫn ở 5.3.3 (P6109) |
| P1064 + 2 đoạn mới | Ví dụ hóa đơn → ví dụ trích nhan đề, tác giả, ISBN, NXB, năm từ bìa trước, bìa sau, trang thông tin xuất bản; đoạn mới về ảo giác của mô hình thị giác – ngôn ngữ [16] và ba lớp kiểm soát (giá trị phải có trong đoạn chép, kiểm tra chéo bằng mô hình độc lập khác họ, con người duyệt), chữ số kiểm tra ISBN; dẫn 5.3.7, 7.6.8 (không nêu tỷ lệ). Đoạn CLIP tách riêng, hạ "nhận diện đúng sách kể cả khi" → "tăng khả năng nhận diện đúng"; dẫn 5.3.8 | P0-8; khớp P6149–P6153 |
| 2.8 (P1066–P1083) | Xóa 15 gạch đầu dòng (lặp Bảng 2.2) → 7 đoạn văn xuôi "chọn X vì …; đổi lại …": Node.js/Express/Prisma; Python/FastAPI; PostgreSQL + pgvector thay CSDL véc-tơ riêng; Redis + RabbitMQ; Docker Compose + Caddy (+ quan sát); React/Expo; OpenRouter/Qwen/CLIP. Bỏ: Redis lưu gợi ý vị trí, thứ tự khởi động production, véc-tơ 768 chiều, gắn nhãn image theo commit | VĐ 39 (L860, L864, L870), VĐ 40. Redis: căn cứ mã `services/*/src/lib/token-revocation.js` (thu hồi token khi đăng xuất/khóa tài khoản) |
| P1084, Bảng 2.2 (T3) | Câu dẫn chỉ sang Bảng 6.2 cho phiên bản; bỏ số phiên bản (React 18, Vite 6, TypeScript 5, Tailwind 4, Router 7, Expo SDK 58, RN 0.88, PostgreSQL 15, Redis 7); cột 3 → "Vai trò, lý do lựa chọn", thêm lý do ngắn ở 5 hàng | VĐ 40; phiên bản còn ở Bảng 6.2 (T101) |
| P1128 | "Cả hai được phát triển theo kiến trúc nguyên khối" → Evergreen có tầng dịch vụ trên khung OpenSRF, nhưng cả hai không tổ chức thành microservices triển khai độc lập theo nghiệp vụ kho; hạ mức các nhận định "không mô hình hóa kho", "không có khả năng AI" | VĐ 30, việc 6 |
| P1130 | "thường tập trung vào" → "thường gặp"; sắp thứ tự trích dẫn tăng dần | VĐ 45 (nhẹ) |
| P1132, Bảng 2.3 (T4) | Thêm câu: ô bảng là nhận định từ tài liệu giới thiệu [8], [11], [20], không phải khảo sát; "Không có sẵn" = không có trong bản phân phối chuẩn. Tiêu đề cột: "Hệ thống thư viện tích hợp (Koha, Evergreen)", "Nền tảng microservices thư viện (FOLIO)". Ô: "Thường không" → "Tùy hệ thống"; "Hạn chế" → "Tùy hệ thống"; các ô "Không" của chatbot ở tiêu chí không liên quan → "Không áp dụng"; "Không" của Koha/FOLIO ở tính năng → "Không có sẵn"; hợp nhất lưu thông–kho của Koha/Evergreen → "Không là trọng tâm" | VĐ 45; không bịa công trình |
| P1170, P1171 + 1 đoạn mới | Kết chương bổ sung: quan sát (áp dụng trụ cột số đo), refresh token, Croston/SBA/TSB, mức phục vụ theo chu kỳ, hiệu chuẩn, phân bổ cận biên + Poisson + KM, đọc ảnh bằng mô hình thị giác có kiểm tra chéo, hệ gợi ý; giới hạn (giả định Poisson, lỗi đọc của mô hình thị giác → Ch7); chỉ sang Chương 3 | Việc 7 |
| P7867 [31] | Xóa ký tự ẩn trong "2505.09388"; giữ in nghiêng "arXiv preprint" bằng `~~…~~` | Việc 8 |
| P7879, P7882 | Bỏ "theo cấu hình của phiên bản hiện tại", "của phiên bản hiện tại" | Quy tắc 4 |
| P7900, P7918, P7960, P8024, P8614, P8811, P8905 | "Bảng A.1." … "Bảng B.5." → bỏ dấu chấm sau số | VĐ 66; quy tắc 11 |
| P7959 | "vẫn được khai báo" → "được khai báo"; "ở cuối Bảng B.3" → "ở nhóm cuối của Bảng B.3" | Quy tắc 4; khớp vị trí mới |
| T134 (Bảng B.2) | Nhóm "(luồng cũ)" → "Cổng nhà cung cấp truy cập bằng liên kết có token (không cần đăng nhập)". Nhóm "Bổ sung (đối chiếu mã nguồn ngày 27/11/2026)" bị xóa; 27 endpoint được đưa về đúng nhóm: danh mục công khai (sitemap), tích hợp Borrow (5), đóng gói (2 video bằng chứng), đơn đặt hàng (5 hủy/từ chối revision, return), tài khoản nhà cung cấp (3 chứng từ), chứng từ mua hàng (2), kiểm kê (2), đối soát metadata (1), giao việc (2), nhận hàng chuyển kho (4) | VĐ 56 |
| T135 (Bảng B.3) | Hai dòng VNPay phí phạt (r52–r53, đang nằm sai trong nhóm "Quản lý thông báo") chuyển về nhóm cuối; nhóm cuối đổi tên "Ví bạn đọc, nạp tiền và thanh toán phí phạt qua VNPay"; nhóm "Bổ sung" xóa, return-preview (2) về "Phiếu mượn, gia hạn, trả sách", my/reservations/:id và unread-count về "Bạn đọc tự phục vụ" | VĐ 56; đoạn dẫn P7959 |
| T136, T137 | Nhóm "Bổ sung" xóa; 6 endpoint monitoring về nhóm Monitoring Service; 3 endpoint AI về nhóm đầu Bảng B.5 (giữ nguyên `/ai/api/ai/generate-book-summary`) | VĐ 56 |

Kiểm tra Phụ lục B bằng script: tập (bảng, phương thức, đường dẫn) trước và sau đều có **437 endpoint, không thiếu, không thừa**. Ô mới dùng ký tự ZWSP sau mỗi "/" giống các ô cũ để Word ngắt dòng trong cột hẹp.

## (b) Nội dung đã lược bỏ và nơi còn giữ

- Thuật toán ngân sách tham lam cũ và mốc "18/10/2026" (P1030): không còn ở Ch2; theo audit C.1, nếu cần chỉ là mốc so sánh ở Ch7.
- Loki/Tempo, "đã được loại khỏi cấu hình", chi tiết /metrics (P994): chi tiết quan sát ở 6.6 (P6312).
- Tên quyền cụ thể (P1002): Ch4 mục 4.2.2 và seed.
- Ngưỡng hiệu chỉnh "trên một nửa bộ dữ liệu" (P1053): **không tìm thấy ở Ch5/Ch7** – xem (e).
- Giới hạn "năm trang sao chép" (P1060): tương đương "chặn trên ở 0,97", chiết khấu 50% ở 5.3.3 (P6109).
- Bullet 2.8: Redis lưu gợi ý vị trí (không thấy nơi khác – xem (e)); thứ tự khởi động production (Bảng 6.2 r8, 6.10); véc-tơ 768 chiều (5.4 P6161, Bảng 6.2); image gắn nhãn theo commit (Bảng 6.2 r10); profile monitoring (Bảng 6.2 r8).
- Số phiên bản ở Bảng 2.2: Bảng 6.2 (T101).
- Ví dụ OCR hóa đơn (P1064): bỏ hẳn (chức năng không có trong hệ thống).

## (c) Nội dung bổ sung

- Lý thuyết: Holt (phân biệt), Croston/SBA/TSB, mức phục vụ theo chu kỳ vs mức đáp ứng nhu cầu, hiệu chuẩn (Brier, ECE), phân bổ cận biên, Poisson, vị thế tồn kho, chu kỳ xem xét định kỳ, Kaplan–Meier, hệ gợi ý và HR/Recall/NDCG/MRR, ảo giác của mô hình thị giác và ba lớp kiểm soát, tìm kiếm toàn văn PostgreSQL, đặc quyền tối thiểu.
- 10 tài liệu mới (`new_refs.json`, tối đa theo quy tắc 12, đều được dẫn trong văn bản): croston1972, syntetos2005, teunter2011, kaplan1958, jarvelin2002, sarwar2001, brier1950, guo2017, rfc2104 (HMAC), rfc9700 (OAuth 2.0 Security BCP – xoay vòng và phát hiện tái sử dụng refresh token). Tên nơi đăng/tên RFC đánh dấu nghiêng bằng `~~…~~` theo mẫu danh mục hiện có. Không thêm URL, ngày truy cập.
- Dùng nguồn sẵn có thay vì thêm mới: [37] cho mức phục vụ, Poisson, vị thế tồn kho, chu kỳ xem xét, phân bổ cận biên; [14] cho Holt; [27] cho function calling; [3] cho giải thích (XAI); [16] cho ảo giác.

## (d) Chưa xử lý được / cần chủ đề tài quyết định

1. **XAI:** không thêm nguồn XAI chuyên biệt vì đã dùng đủ 10 tài liệu mới; dùng [3]. Nếu muốn, có thể thay brier1950 bằng một nguồn XAI tổng quan.
2. **NIST SP 800-63B, RFC 6238/4226:** không dùng. 800-63B không chấp nhận email làm kênh xác thực ngoài băng (out-of-band), dẫn vào đoạn OTP qua email dễ bị hội đồng hỏi ngược; RFC 4226/6238 là thuật toán HOTP/TOTP, khác cơ chế mã ngẫu nhiên lưu HMAC của SmartBook.
3. **PostgreSQL full-text:** không có trích dẫn (không có nguồn trong danh mục và đã hết hạn mức 10). Có thể thêm "PostgreSQL Global Development Group, PostgreSQL Documentation – Full Text Search" nếu chấp nhận nguồn web (cần ngày truy cập do chủ đề tài điền).
4. **Evergreen/OpenSRF:** nhận định "Evergreen có tầng dịch vụ xây dựng trên khung OpenSRF" dựa trên hiểu biết chung về dự án, chưa tra lại tài liệu chính thức trong phiên này; [8] là trang chủ Evergreen. Nếu không muốn nêu OpenSRF, xóa mệnh đề đó, câu còn lại vẫn đúng.
5. **"Không có sẵn" ở Bảng 2.3:** nhận định theo bản phân phối chuẩn, chưa xác minh từng plugin/module của Koha, Evergreen, FOLIO.
6. **[37] cho phân bổ cận biên:** Silver, Pyke & Thomas có trình bày phân tích cận biên cho phân bổ nhiều mặt hàng; chưa xác minh số trang.
7. Các hạn chế khác trong audit mục 65 (thiếu ngày truy cập, tác giả "et al.", trang [12], [36]) **không sửa**, vì không có thông tin kiểm tra được.

## (e) Đề nghị cho phạm vi khác

- **Ch5 (5.4 hoặc 7.6.6):** câu cũ ở Ch2 "Ngưỡng quyết định được hiệu chỉnh trên một nửa bộ dữ liệu và báo cáo trên nửa còn lại" không có ở Ch5/Ch7. Nếu đúng với giao thức đánh giá truy xuất, nên đưa vào 7.6.6; nếu không, bỏ hẳn.
- **Ch6:** Redis còn làm bộ nhớ đệm gợi ý vị trí lưu trữ (`services/inventory-service/src/services/storage-suggestion.service.js`) và danh sách thu hồi token; 6.3/6.4 có thể nêu một câu. Bảng 6.2 r8 còn cụm "không còn trace và log tập trung" và 6.6 (P6312) còn "Từ ngày 16/10/2026", "đã bị loại bỏ" (VĐ 13).
- **Ch8:** mục Hạn chế phải giữ câu "chưa có truy vết phân tán và log tập trung" vì 2.2.4 dẫn sang "phần hạn chế ở Chương 8".
- **Ch5 5.2.3:** dùng đúng các thuật ngữ đã định nghĩa ở 2.4.3/2.4.5 ("vị thế tồn kho", "mức đáp ứng nhu cầu", "chu kỳ xem xét"); 5.2.1 có thể ghi một câu "cách kết hợp riêng, không phải Holt" dẫn 2.4.2.
- **Ch5 5.5 / Ch7 7.7.5:** 2.6 đã định nghĩa HR@k, Recall@k, NDCG@k, MRR; Ch7 không cần định nghĩa lại.
- **Phụ lục A P7889:** còn ZWSP trong "OPENROUTER_​API_​KEY" (dùng để ngắt dòng, không sửa).

## (f) Kết quả kiểm tra

- `python -I tools\sbdoc.py apply …` → **applied 146 ok, 0 failed**; dump → `check.txt` (4.643 dòng).
- Đọc lại toàn bộ Chương 2 trong `check.txt`; số heading và công thức (2.1)–(2.12) không đổi (không đụng đoạn MATH).
- Grep trong Ch2, TLTK, Phụ lục A/B: "phiên bản hiện tại/cũ/trước", "trước đây", "đã loại bỏ", "đã gỡ", "từ ngày" (chỉ còn nghĩa "khoảng cách từ ngày đặt hàng"), "commit", "Bổ sung (", "luồng cũ", "Copilot", "WAREHOUSE_MANAGER", "trợ lý phân tích", "chúng em", "Loki", "Tempo", từ quảng cáo, "2026" → không còn hit lịch sử. "không còn" chỉ còn ở P1034 theo nghĩa nghiệp vụ ("tài liệu không còn phù hợp"). "biến thể" không còn trong Ch2.
- Định dạng: kiểm tra run trong `check.xml` – chú thích bảng vẫn nghiêng, tiêu đề nhóm và tiêu đề cột vẫn đậm, [31] giữ nghiêng "arXiv preprint", ký hiệu toán (yₜ, t, Lₜ, α, b, z, ρᵢ, i) vẫn nghiêng.
- Phụ lục B: 437/437 endpoint giữ nguyên trước và sau khi sắp lại.
