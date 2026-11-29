# Audit Giai đoạn 1 – Báo cáo khóa luận SmartBook (demo32)

Ngày audit: 28/11/2026. Chỉ đọc, **chưa sửa file Word nào**.

- Tài liệu chính: `NHD82_KLTN_2026_HeThongQuanLyKhoSachThongMinhTichHopAI_demo32.docx` (4.640 đoạn/dòng bảng, 139 bảng, 190 hình nhúng, 18 công thức OMML).
- Tài liệu tham khảo phong cách: `KLTN-IS-2026-2027_Nhom06.docx` (Atrium).
- Cách đọc: trích toàn văn từ XML của hai file (giữ style đoạn, bảng, trường Word). Đọc trực tiếp Tóm tắt/Abstract, Chương 1, 5, 6, 7, 8. Chương 2, 3, 4, tài liệu tham khảo và phụ lục do ba tác tử con đọc toàn bộ; mọi mục P0 trong báo cáo này đã được đối chiếu lại bằng văn bản gốc hoặc mã nguồn/Git.
- Đối chiếu mã nguồn: `git branch --contains` cho 6 commit ở Bảng 7.1; `schema.prisma` của Inventory Service; `services/ai-service/agent_actions.py`; `budget-allocation.js`; route AI Service.
- **Chưa kiểm tra được:** nội dung bên trong ảnh và sơ đồ (Hình 3.1 có vẽ UC63–UC66 hay không), nội dung 18 công thức OMML, bố cục trang thực tế (chưa render bằng Word). Word 2016 có trên máy nên Giai đoạn 2/3 có thể dùng Word để cập nhật trường và xuất PDF kiểm tra.

Ký hiệu dòng `Lxxxx` là vị trí trong bản trích văn bản (thứ tự đoạn), dùng để định vị nhanh; mục lục (số mục) được ghi kèm.

---

## A. Tổng quan chất lượng

### A.1. Đánh giá từng chương

| Chương | Văn phong học thuật | Tính logic | Độ đầy đủ | Tính nhất quán | Mức cần chỉnh sửa |
|---|---|---|---|---|---|
| Tóm tắt / Abstract | Khá; câu dài, dồn nhiều tên công nghệ | Khá | Thiếu kết quả OCR | Mô tả tính năng chỉ có trên nhánh như đã triển khai | Vừa |
| 1. Giới thiệu | Khá | Tốt (vấn đề → giải pháp hiện có → mục tiêu → phạm vi → phương pháp → kết quả) | Khá; thiếu OCR ở 1.6.2, chưa có mục đóng góp | Trung bình: 1.4.3 sai về "huấn luyện", có ngày tháng, "không còn" | Vừa |
| 2. Cơ sở lý thuyết | Khá | Khá; nhiều mục chưa nối lý thuyết với cách áp dụng | Trung bình: thiếu lý thuyết cho thuật toán ngân sách hiện hành (cận biên, Poisson, Kaplan–Meier), Croston/SBA/TSB, hệ gợi ý | Trung bình: Loki/Tempo, thuật toán cũ, ví dụ hóa đơn | Nhiều |
| 3. Phân tích yêu cầu | Khá; đặc tả UC đúng mẫu | Khá | Tốt (56 FR, 65 UC, 57 hình) | Trung bình: FR-40, tác nhân thiếu, một số UC mâu thuẫn nhau | Vừa – nhiều |
| 4. Thiết kế hệ thống | Trung bình (tên migration, "phiên bản hiện tại", "trước đây") | Khá | Khá; bảng CSDL chỉ liệt kê cột | Trung bình: 5/6 loại hành động, NOT NULL, năm/sáu góc nhìn | Vừa |
| 5. Giải pháp công nghệ | Trung bình: lịch sử phiên bản dày ở 5.2.3, 5.2.7, 5.5 | Tốt | Khá; thiếu giải pháp xác minh ảnh đóng gói (FR-40) | Khá | Vừa – nhiều (giữ nguyên chiều sâu) |
| 6. Hiện thực và triển khai | Trung bình ("Từ ngày…", "đã bị loại bỏ", đường dẫn máy chủ) | Khá | Tốt | Khá: mở chương chỉ nhắc máy cá nhân; Bảng 6.4 khác Bảng 6.2 | Vừa |
| 7. Đánh giá và thảo luận | Cần sửa nhiều: nhật ký phiên bản, lượt CI, "Lịch sử", "Ghi chú phiên bản" | Trung bình: tổ chức theo đợt chạy thay vì theo logic nghiên cứu | Tốt: số liệu phong phú, trung thực về giới hạn | Trung bình: "ba đợt", nhánh của P1, 154 so với 203 ca | Nhiều |
| 8. Kết luận | Khá | Trung bình: thiếu đánh giá tổng thể, đóng góp, kết luận chung | Trung bình | Khá | Nhiều (tái cấu trúc) |
| TLTK, phụ lục | — | — | Phụ lục C là mẫu trống | Định dạng tham khảo chưa thống nhất | Vừa |

### A.2. Nhận xét chung

1. **Điểm mạnh cần giữ.** Chiều sâu kỹ thuật cao (Chương 5), số liệu đánh giá có giao thức đăng ký trước, tập kiểm thử đóng băng, khoảng tin cậy, và cách nói giới hạn rất trung thực ("chưa đủ để kết luận…", "ước lượng lạc quan"). Không có từ ngữ quảng cáo nào ("đột phá", "tối ưu nhất", "hoàn hảo", "vượt trội": 0 lần trên toàn văn). Giai đoạn 2 không được làm mất các điểm này.
2. **Vấn đề lớn nhất là giọng nhật ký phát triển**, tập trung ở Chương 5, 6, 7: các mốc ngày, "phiên bản trước/hiện tại", "từ bản cập nhật", "đã bị loại bỏ", "đã được khắc phục ở phiên bản hiện tại". Đếm sơ bộ: "phiên bản hiện tại" 14 lần (có ở mọi chương), "không còn" 22 lần (một phần là nghĩa nghiệp vụ), "Từ ngày …" 7 lần, "commit" 9 lần, "đã được khắc phục" 4 lần, "Ghi chú phiên bản" 3 lần.
3. **Có một sai lệch bằng chứng quan trọng:** hệ thống đang chạy trên VPS là phiên bản P2 (`origin/main` = `origin/production` = `b8f1163`), nhưng Tóm tắt, 1.6.1, Chương 5 và 8.1 mô tả cả các tính năng chỉ có trên nhánh `hungg` (P3–P5) và `khoa` (P6) như một phần của hệ thống đã triển khai (mục P0-2).
4. **Định dạng Word:** toàn bộ 591 chú thích hình/bảng là văn bản gõ tay, không có trường `SEQ`; danh mục hình và danh mục bảng là văn bản tĩnh nằm trong một trường `TOC \t "Heading 1,…"`. Nếu bấm cập nhật trường (F9), hai danh mục này sẽ bị thay bằng bản sao của mục lục chương (mục P3-1).

### A.3. Bài học phong cách từ Atrium (chỉ phương pháp, không lấy nội dung)

Báo cáo chi tiết của tác tử đọc Atrium được tóm lại thành các mẫu có thể áp dụng:

- **Mở chương** 2–3 câu: "Chương này + động từ + trọng tâm" và một giới hạn diễn giải. **Kết chương** 1–2 đoạn theo ba ý: nguyên tắc/quyết định chính, giới hạn còn giữ, chỉ sang chương sau.
- **Mỗi mục lý thuyết** theo khuôn ba nhịp: định nghĩa có trích dẫn → "Trong SmartBook, …" → câu giới hạn hoặc phần không vận dụng.
- **Lý do chọn công nghệ** viết thành "chọn X vì [đặc tính bài toán]; đổi lại [chi phí]", thay cho danh sách phiên bản.
- **Giải pháp (Chương 5)**: quyết định → lý do → đánh đổi, viết ngay trong văn xuôi.
- **Hiện thực (Chương 6)**: chỉ nêu công nghệ khi cần làm rõ cơ chế; phiên bản nêu một lần; không lệnh, không đường dẫn tệp.
- **Đánh giá (Chương 7)**: mục tiêu viết thành câu hỏi đánh giá; nêu quy ước ghi nhận trước khi đưa số; giữ ca "Chưa đánh giá" trong bảng; mỗi bảng có câu dẫn và đoạn "đọc đúng / không suy rộng thành…".
- **Kết luận (Chương 8)**: kết quả → đánh giá tổng thể kèm giới hạn kết luận → đóng góp theo trục → hạn chế → hướng phát triển (nền hiện có, việc bổ sung, cách kiểm chứng) → kết luận chung một đoạn.
- **Ngôn ngữ**: câu ngắn (trung vị ~18 âm tiết), mỗi câu một ý; chủ ngữ "nhóm", "hệ thống"; thuật ngữ tiếng Việt trước, tiếng Anh trong ngoặc ở lần đầu.
- **Định dạng**: style riêng cho chú thích; chú thích dạng `Hình 3.{SEQ Hình \r 1}`; danh mục hình/bảng sinh bằng `TOC \t` từ style chú thích; tiêu đề "Tài liệu tham khảo", "Phụ lục" có trong mục lục; trang mở đầu đánh số La Mã.
- **Không nên học theo Atrium**: tóm tắt dùng giọng quảng bá; thiếu đoạn mở Chương 7 và kết Chương 3; lạm dụng câu phủ định "không tự…".

---

## B. Danh sách vấn đề

Mức độ: **P0** sai số liệu, kết luận hoặc bản chất kỹ thuật; **P1** mâu thuẫn nội dung, nghiệp vụ; **P2** văn phong, bố cục; **P3** định dạng, trình bày.

### B.1. P0 – Sai số liệu, kết luận hoặc bản chất kỹ thuật

| STT | Vị trí | Nội dung hiện tại | Vấn đề | Phương án | Căn cứ |
|---|---|---|---|---|---|
| 1 | Ch7 mở đầu, câu sau Bảng 7.1 (L3681) | "các phiên bản P1–P5 thuộc nhánh phát triển hungg, riêng P6 thuộc nhánh khoa" | Sai. P1 `5f6587a` chỉ có trên `origin/khoa`; P2 `b8f1163` là commit hợp nhất trên `main` (và `production`); P3–P5 chỉ có trên `hungg`; P6 `fbb720b` trên `khoa` | Thêm cột "Nhánh" vào Bảng 7.1: P1 – khoa; P2 – main (triển khai production); P3, P4, P5 – hungg; P6 – khoa. Sửa câu dẫn tương ứng | `git branch -a --contains` cho từng SHA |
| 2 | Tóm tắt, Abstract, 1.6.1, 5.2.7, 8.1 | Tóm tắt: "kiểm chứng số liệu (câu chẩn đoán, so sánh cân bằng tồn dựng từ dữ liệu)"; 1.6.1: "đã được triển khai trên VPS…" | Production đang chạy P2. Các tính năng sau P2 (phạm vi một cuốn sách – P3; câu chẩn đoán/so sánh do backend dựng – P4; sửa bước kiểm tra thứ hai của OCR – P6) chưa có trên `main`/production nhưng được kể chung như hệ thống đã triển khai | Phân biệt "đã triển khai production (P2)" và "đã hiện thực, kiểm thử trên nhánh phát triển". **Cần anh/chị quyết định** (câu hỏi Q1) | `origin/main` = `origin/production` = `b8f1163` |
| 3 | 1.4.3 (L688); 2.4.2 (L803); 8.3 (L4183) | "Các mô hình dự báo và mô hình rủi ro được huấn luyện trên dữ liệu mô phỏng có kiểm soát" | Sai bản chất: dự báo EWMA có α = 0,35 cố định, không huấn luyện; chỉ hai mô hình hồi quy logistic được huấn luyện (và chỉ khi đủ 200 mẫu); dữ liệu tổng hợp được dùng để **đánh giá**; gợi ý V2 chọn trọng số trên tập kiểm định tổng hợp; chính sách nhập hàng được kiểm định bằng bộ mô phỏng tồn kho | Viết lại thành ba nhóm: (a) mô hình được huấn luyện: hồi quy logistic; (b) phương pháp có tham số chọn trên dữ liệu tổng hợp: trọng số gợi ý V2; (c) công thức/quy tắc không huấn luyện: EWMA, tồn kho an toàn, phân bổ cận biên. Ghi rõ dữ liệu huấn luyện, kiểm định, dữ liệu thật (Indonesia) | 5.2.1 (L3430), 5.2.5 (L3454, L3461), 5.5 (L3570), 7.7.1 (L3943) |
| 4 | 3.5.2 (L1066); Kết luận Ch3 (L2871) | "mã UC36 và mã yêu cầu FR-40 không còn được sử dụng…"; "56 yêu cầu… (mã FR-40 không còn sử dụng)" | Mâu thuẫn: FR-40 được định nghĩa ở Bảng 3.5 (L1008, xác minh ảnh đóng gói), dùng ở UC27 (L1096), Bảng 7.26 (L4104) và được tính trong 56 FR (L4147). Nếu bỏ FR-40 thì chỉ còn 55 | Xóa nhận định FR-40 không dùng ở cả hai nơi; giữ FR-40. Câu về UC36: xem Q2 | Bảng 3.5, 3.8, 7.26; báo cáo cập nhật 27/11 đã đánh số lại FR-41…57 thành FR-40…56 |
| 5 | 7.8 (L4053) | "Các ca này nằm trong 154 ca đạt của Borrow Service ở Bảng 7.2" | Bảng 7.2 ghi Borrow Service 203 ca đạt (314 ca, 111 bỏ qua). Số 154 là số của lượt chạy cũ | Bỏ con số, viết "nằm trong các ca đạt của Borrow Service ở Bảng 7.2" | Bảng 7.2 (L3704) |
| 6 | Bảng 4.16 (L3306) | `type`: "Loại hành động (một trong năm loại được phép)" | Bảng 5.5 và 1.6.1 nêu sáu loại (thêm CREATE_REBALANCE_DRAFT) | Sửa thành "sáu loại" và dẫn chiếu Bảng 5.5 | Bảng 5.5 (L3509–3516) |
| 7 | Bảng 4.8 (L3146) | `location_id` "FK → locations, NOT NULL" – ý nghĩa "(có thể rỗng nếu chưa xếp kệ)" | Ràng buộc đúng với lược đồ (bắt buộc), phần ý nghĩa sai | Bỏ "(có thể rỗng nếu chưa xếp kệ)"; nếu cần, mô tả hàng chưa xếp kệ nằm ở vị trí nhận hàng (cần xác minh tên vị trí trong seed) | `services/inventory-service/prisma/schema.prisma`, model `stock_balances`: `location_id String @db.Uuid` |
| 8 | 2.7.3 (L852) | Ví dụ mô hình thị giác "nhận ảnh hóa đơn và trả về danh sách dòng hàng dạng JSON" | Ví dụ thuộc chức năng nhập kho bằng OCR hóa đơn không còn trong hệ thống | Thay bằng ví dụ trích nhan đề, tác giả, ISBN, NXB từ bìa trước, bìa sau, trang thông tin xuất bản; bổ sung lý thuyết kiểm tra chéo bằng mô hình thứ hai | 5.3.7 (L3546–3555) |

### B.2. P1 – Mâu thuẫn nội dung và nghiệp vụ

| STT | Vị trí | Nội dung hiện tại | Vấn đề | Phương án | Căn cứ |
|---|---|---|---|---|---|
| 9 | Ch7 mở đầu (L3680) | "Kết quả đến từ ba đợt: …" rồi liệt kê ≥ 6 nguồn; thiếu dấu phẩy giữa các đợt | Mâu thuẫn số đợt; câu khó đọc | "Kết quả đến từ nhiều đợt đánh giá" + một bảng "Nguồn kết quả" (đợt, ngày, phiên bản, nội dung) thay cho câu liệt kê | Bảng 7.1 |
| 10 | 7.1 (L3693), Bảng 7.26–7.27 (nhiều ô), Kết luận Ch7 (L4161) | "đợt thứ nhất / thứ hai / thứ ba"; "chưa có kiểm thử tự động trong hai đợt đánh giá"; kết luận không nhắc đợt OCR 27–28/11 | Cách đếm đợt không thống nhất trong cùng chương | Dùng ký hiệu phiên bản P1–P6 và ngày; ô bảng ghi "Chưa có kiểm thử tự động" | — |
| 11 | 2.4.5 (L817–818); 5.2.3 (L3446–3449) | 2.4.5 mô tả cách tham lam cũ, "SmartBook dùng cách này trước ngày 18/10/2026"; 5.2.3: "phiên bản trước…", "Từ ngày 18/10/2026…", "phiên bản dùng từ 18/10 đến 26/11/2026…", "áp dụng từ phiên bản phát hành ngày 26/11/2026" | Thuật toán cũ và lịch sử phiên bản chiếm chỗ trong lý thuyết và giải pháp | 2.4.5: lý thuyết phân bổ ngân sách theo giá trị cận biên, nhu cầu Poisson, vị thế tồn kho, Kaplan–Meier, chu kỳ xem xét (có trích dẫn). 5.2.3: chỉ trình bày thuật toán hiện hành (ba bước). Cách tham lam cũ nếu cần thì chỉ còn là mốc so sánh ở Chương 7 hoặc phụ lục | 5.2.3, 7.7.4; báo cáo tác tử Ch2 |
| 12 | 5.2.6–5.2.7 (L3496, L3501–3503) | "được bật mặc định từ ngày 13/11/2026"; "Từ bản cập nhật ngày 26/11/2026…"; "(bổ sung trong cùng ngày…)"; "mô hình không còn tham số chọn sách"; "kết quả ở Bảng 7.9 và Bảng 7.10 thuộc phiên bản trước" | Cơ chế kiểm chứng được kể như chuỗi bản vá | Hợp nhất thành một quy trình kiểm chứng hiện hành: (1) lớp tất định; (2) lớp trích nhận định bằng mô hình (tắt mặc định, lý do độ trễ); (3) quy tắc cho số tiền rút gọn; (4) câu trả lời cân bằng tồn dựng từ dữ liệu phương án; (5) điều kiện `safe_to_act`. Mức kiểm chứng của từng thành phần chuyển thành một câu dẫn sang Chương 7 | 7.6.3, 7.6.10 |
| 13 | 2.2.4 (L782); 1.4.3 (L690); Bảng 6.2 (L3607); 6.6 (L3646) | "Loki lưu log, Tempo lưu trace…"; "hệ thống không còn truy vết phân tán…"; "Từ ngày 16/10/2026, cấu hình quan sát được rút gọn… Tempo, Loki và Promtail đã bị loại bỏ" | Lý thuyết lẫn với công nghệ đã gỡ; giọng lịch sử | 2.2.4: giữ ba trụ cột quan sát ở mức lý thuyết, không liệt kê sản phẩm không dùng (hoặc ghi rõ "đề tài chỉ áp dụng trụ cột số đo, vì …"). 6.6: mô tả Metrics (OpenTelemetry → Prometheus), Grafana (5 bảng điều khiển, 37 luật), cảnh báo → Monitoring Service, healthcheck. 1.4.3 và 8.2: giữ "chưa có truy vết phân tán và log tập trung" như giới hạn thực tế, một câu | 6.6 |
| 14 | 3.7.13 (L2696) | "…vì bạn đọc không có phạm vi kho nên trước đây luôn thấy 'Hết sách'" | Lịch sử lỗi trong đặc tả | Chỉ mô tả cơ chế: tình trạng có sách của ứng viên lấy từ danh mục công khai theo chi nhánh nhận sách, không theo phạm vi kho của người gọi | — |
| 15 | 4.2.2 (L2928) | "Mã vai trò quản lý trước đây là WAREHOUSE_MANAGER đã được đổi thành MANAGER bằng migration dữ liệu…"; tên migration `20261126100000_add_monitoring_permissions` | Lịch sử đổi tên và tên migration trong chương thiết kế | Bỏ câu WAREHOUSE_MANAGER và tên migration; giữ nguyên tắc "quyền bổ sung được cấp bằng migration dữ liệu, không khởi tạo lại CSDL". Toàn văn chỉ dùng MANAGER/"Quản lý" | Bảng 3.1, Bảng 4.3 |
| 16 | Ch5 (thiếu); 1.4.2 (L680); FR-40 | Phạm vi và FR-40 có "xác minh ảnh đóng gói" bằng AI | Chương 5 không có giải pháp nào cho chức năng này (đếm sách, đọc nhan đề trong ảnh, quy tắc so khớp) | Bổ sung một mục ngắn trong 5.3 hoặc 5.2: mục tiêu, quy tắc đếm (≤ 3 cuốn khớp đúng; > 3 cuốn có dung sai), đối chiếu nhan đề chạy nền, chỉ là tín hiệu cho người kiểm | FR-40 (L1008), UC27, Hình 3.20; mã `services/ai-service` (vision endpoints) |
| 17 | Tóm tắt, Abstract, 1.6.2 | Không có kết quả OCR | 7.6.8 và 8.1 đã có kết quả 50 cuốn × 3 lượt tại P6 | Bổ sung 1–2 câu: phạm vi (50 cuốn, 3 ảnh/cuốn, 3 lượt), ISBN và NXB khớp 100%, tác giả 76,9%, tên sách 50,0%; F1 bước đọc 88,5%; nêu rõ là đánh giá ban đầu, nhãn một người, chưa có bộ chuẩn lớn. **Xem Q3** | 7.6.8 (L3896–3900) |
| 18 | 1.4.3 (L692) | "OCR… mới được đánh giá ban đầu trên 50 cuốn…; lớp lập kế hoạch ngữ nghĩa chỉ được bật mặc định sau khi đạt đủ tiêu chí (13/11/2026)" | Ba ý khác nhau trong một gạch đầu dòng, có ngày | Tách thành các giới hạn riêng, bỏ ngày | — |
| 19 | 6 mở đầu (L3575); Kết luận Ch6 | Mở đầu chỉ nêu "triển khai hệ thống trên máy cá nhân" | Chương có cả VPS production, CI/CD, HTTPS, sao lưu, phát hành di động | Viết lại đoạn mở: hai môi trường (Docker Compose cục bộ; VPS production sau Caddy với HTTPS), CI/CD, sao lưu, cơ chế dừng ứng dụng và rollback thủ công | 6.9–6.10 |
| 20 | Bảng 6.4 (L3661) vs Bảng 6.2 (L3602–3604) | "Node.js 20 và Python 3.10 trong container (môi trường đánh giá ngày 05/10/2026)" vs Node.js 24, Python 3.12 | Hai phiên bản môi trường khác nhau, không giải thích | Bảng 6.4 tách cột "Đợt 05/10/2026" và "Đợt 26–28/11/2026", hoặc chuyển phần môi trường đánh giá sang 7.1 | — |
| 21 | 2.4.2 (L803) vs 7.7.3 (L3955) | Mô hình cơ sở chỉ có "giá trị cuối hoặc trung bình trượt 7 và 30 ngày"; "huấn luyện trên phần trước" | Chương 7 dùng thêm Croston, SBA, TSB chưa có lý thuyết; "huấn luyện" dùng sai cho EWMA | Bổ sung lý thuyết nhu cầu gián đoạn (có trích dẫn); đổi thành "ước lượng trên phần trước" | — |
| 22 | 2.4.3 (L808), 2.4.5 (L818), 7.7.4 (L3970), 5.2.6 (L3494) | "mức phục vụ 95%" / "xác suất đáp ứng nhu cầu" / "mức đáp ứng nhu cầu" / "mức đáp ứng" (tỷ lệ số thiếu được bù) | Bốn đại lượng khác nhau, tên gần giống nhau | Định nghĩa một lần ở Chương 2 (mức phục vụ theo chu kỳ, tỷ lệ đáp ứng nhu cầu) và ở 5.2.6 (tỷ lệ bù số thiếu), dùng nhất quán | — |
| 23 | Toàn văn | "Trợ lý AI", "Copilot", "Trợ lý AI (Copilot)", "trợ lý phân tích" (Bảng 5.3), "Copilot 3.3" (1.6.2, 7.6.3) | Tên thành phần không thống nhất; số phiên bản nội bộ trong văn chính | Dùng "Trợ lý AI" trong văn; "Copilot" một lần khi giới thiệu; tên phiên bản 3.2/3.3 chỉ trong bảng Chương 7 với chú thích | — |
| 24 | Bảng 7.26 (FR-42, FR-45); Bảng 7.27 (NFR-AI-01) | FR-42 "Đạt" (EWMA không tốt hơn mô hình cơ sở, dự báo dư trên dữ liệu thật); FR-45 "Đạt" (chỉ dữ liệu tổng hợp); NFR-AI-01 dùng Bảng 7.8 của phiên bản trước Copilot | Mức "Đạt" chưa nêu điều kiện; dễ bị hội đồng hỏi là diễn giải quá mức | Giữ kết quả, thêm cột hoặc ghi chú "Loại bằng chứng" (hệ thống thật / dữ liệu tổng hợp / dữ liệu thật bên ngoài / kiểm thử đơn vị); FR-42 ghi rõ "hiện thực đúng, độ chính xác tương đương mô hình cơ sở" | 7.7.3, 7.7.6 |
| 25 | Bảng 3.8, Bảng 7.26 | Cân bằng tồn giữa các kho không có FR riêng; được chấm dưới FR-43 (thời gian chờ hàng, phân bổ ngân sách) | Truy vết chưa rõ; không được thêm FR theo quy tắc 8 | **Xem Q5** | 7.6.10, Bảng 7.26 (L4109) |
| 26 | Bảng 3.8 | FR-56 (trực quan hóa trong hội thoại) | Không UC nào truy vết tới FR-56 | Thêm FR-56 vào cột FR của UC49 | Báo cáo tác tử Ch3 |
| 27 | 3.2 (L942–945) vs đặc tả UC | Đặc tả dùng "Dịch vụ email", "Nhân viên nội bộ", "Dịch vụ AI (mô hình thị giác)", "Hệ thống" | Các tác nhân này không có trong 3.2 | Bổ sung "Dịch vụ email (SMTP)" vào tác nhân hệ thống; "Nhân viên nội bộ" làm tác nhân tổng quát hóa (giữ nguyên số tác nhân người dùng) | Báo cáo tác tử Ch3 |
| 28 | UC63 (L2453–2458) vs UC02 bước 8 và mô tả Hình 3.12 (L1173, L2622) | UC63: xác thực xong thì tự đăng nhập; UC02/Hình 3.12: không cấp phiên, phải đăng nhập lại | Mâu thuẫn luồng nghiệp vụ | Đối chiếu `auth-service` rồi thống nhất ba chỗ (Giai đoạn 2) | — |
| 29 | Các mâu thuẫn nhỏ khác ở Ch3–4 | UC05 đòi đăng nhập nhưng có tra cứu ẩn danh qua `/public`; UC11 thiếu quy tắc "đã mượn mới được đánh giá"; UC44 mô tả luồng theo trường còn FR-34/5.3.2 là hai vòng; điều kiện OTP hai lớp (L3089 vs L2925); phạm vi FR-06 nhật ký kiểm toán (chỉ `borrow_audit_logs`); quyền có hiệu lực ngay hay ở lần đăng nhập sau (L2270 vs L2739); quyền phân tích của LIBRARIAN (L2935); vai trò của hành động AI (Bảng 5.5 có LIBRARIAN, CUSTOMER, WAREHOUSE_STAFF) vs UC50 (Quản lý, Admin); "hóa đơn" vs "phiếu giao hàng" (L2939, L3213); UC43 có luồng thêm sách thủ công vs L2851; UC50 có mức rủi ro "cao" nhưng CSDL và mã chỉ dùng LOW/MEDIUM | Mỗi điểm là một mâu thuẫn nghiệp vụ nhỏ | Đối chiếu mã từng điểm ở Giai đoạn 2, sửa theo mã; điểm nào mã không trả lời được sẽ hỏi lại | `agent_actions.py`: `RISK_HIGH` được khai báo nhưng không hành động nào dùng |
| 30 | 2.9.1 (L891) | "Cả hai [Koha, Evergreen] được phát triển theo kiến trúc nguyên khối" | Evergreen dùng khung dịch vụ OpenSRF; nhận định có thể sai | Giai đoạn 2 tra tài liệu chính thức; nếu không chắc thì viết "không tổ chức theo microservices độc lập" kèm nguồn | Cần xác minh |
| 31 | Phụ lục C (L4617) | Tiêu đề "PHÂN CÔNG CÔNG VIỆC", nội dung là mẫu "Nhật kí làm việc" để trống | Tiêu đề không khớp nội dung, nội dung trống | **Cần anh/chị cung cấp** bảng phân công và nhật ký (Q6) | — |
| 32 | Kết luận Ch4 (L3421) | "theo năm góc nhìn" | Mở đầu Ch4 nêu sáu góc nhìn | Sửa thành sáu | L2874 |

### B.3. P2 – Văn phong, bố cục, cách diễn đạt

| STT | Vị trí | Vấn đề | Phương án |
|---|---|---|---|
| 33 | Ch7 toàn chương | Tổ chức theo đợt chạy và lịch sử CI: "Lịch sử: tại phiên bản P3…", "Ghi chú phiên bản" (3 lần), lượt CI 45849116018, so sánh lượt trước cùng ngày | Tổ chức lại theo logic nghiên cứu (mục C.2). Lượt CI, commit và lịch sử chạy lại chuyển vào một bảng truy xuất phiên bản và một phụ lục "Nhật ký các đợt đánh giá" (Q4) |
| 34 | 7.10.3 (L4153–4159) | "Các vấn đề phát hiện…" viết như danh sách bug đã sửa ("đã được khắc phục ở phiên bản hiện tại") | Viết lại thành "Bài học từ quá trình đánh giá" (vì sao kiểm thử trên hệ thống thật phát hiện lỗi mà kiểm thử đơn vị không phát hiện), chi tiết bản sửa chuyển phụ lục |
| 35 | 7.6.1, 7.6.2 | Đánh giá của "phiên bản trước Copilot" đặt ngang hàng với kết quả hiện hành | Ghi rõ là đánh giá mốc (baseline), gom vào một tiểu mục "Mốc tham chiếu" |
| 36 | 7.8 VNPay | Đặt sau đánh giá mô hình DSS, tách khỏi kiểm thử chức năng | Chuyển vào nhóm kiểm thử chức năng |
| 37 | Ch8 | Chỉ có 8.1 Kết quả, 8.2 Hạn chế, 8.3 Hướng phát triển; 8.1 lặp lại 1.6 và 7.x | Tái cấu trúc 8.1–8.6 như đề xuất (mục C.3) |
| 38 | 1.6.1, 8.1 | Danh sách tính năng dài, lặp giữa hai chương | 1.6 giữ mức tóm lược; 8.1 tổ chức theo mục tiêu cụ thể ở 1.3.2 (mục tiêu → kết quả → mức độ hoàn thành) |
| 39 | Ch2 (2.1.2, 2.1.3, 2.3, 2.6, 2.7, 2.8) | Chi tiết hiện thực SmartBook trong lý thuyết: phiếu lấy bù (L747), nhà cung cấp không tạo phiếu nhập (L752), tên quyền (L790), ngưỡng hiệu chỉnh (L841), Redis lưu gợi ý vị trí (L860), thứ tự khởi động production (L864), véc-tơ 768 chiều (L870) | Chuyển về Ch4–6; Ch2 chỉ giữ khái niệm và một câu "Trong SmartBook, …" |
| 40 | 2.8 và Bảng 2.2 vs 6.2 và Bảng 6.2 | Hai bảng công nghệ gần trùng (React/Vite/TS/Tailwind, Expo, PostgreSQL/Redis, quan sát, triển khai); 2.8 chủ yếu là danh sách | Ch2 giữ lý do lựa chọn theo nhóm (vì sao microservices Node + FastAPI, vì sao PostgreSQL + pgvector thay CSDL vector riêng, vì sao RabbitMQ, vì sao OpenRouter); phiên bản chỉ ở Bảng 6.2 |
| 41 | Ch2 (thiếu) | Không có lý thuyết hệ gợi ý (lọc cộng tác, NDCG/HR/MRR), Poisson, Kaplan–Meier, ECE/Brier, trần AUC | Bổ sung mục ngắn có trích dẫn vì các khái niệm này được dùng ở Ch5, Ch7 |
| 42 | 2.5 (L823, L827, L828) | Trích Toolformer [36] cho function calling theo JSON Schema; "đo lường và giảm ảo giác một cách khách quan" (quá mạnh so với 8.2); XAI không trích dẫn | Đổi nguồn cho function calling; giảm mức khẳng định (chỉ kiểm soát lỗi số liệu); bổ sung nguồn XAI hoặc chuyển phân loại FACT/INFERENCE sang Ch5 |
| 43 | 2.6 (L833) | Gán chỉ mục toàn văn cho pgvector | Full-text là tính năng PostgreSQL; tách câu, dẫn tài liệu PostgreSQL |
| 44 | 2.1, 2.3 (OTP, refresh token), 2.7.1, 2.7.2 (noisy-OR) | Không có trích dẫn | Bổ sung nguồn (RFC 6238/4226, NIST SP 800-63B, OAuth Security BCP, schema.org/JSON-LD…), chỉ dùng nguồn có thật và kiểm tra được |
| 45 | 2.9.2, Bảng 2.3 | Nhận định về chatbot RAG thư viện, "Thường không" không dẫn công trình cụ thể | Dẫn 2–3 công trình cụ thể hoặc hạ mức nhận định |
| 46 | 3.1 | Tiêu đề "Khảo sát hiện trạng" nhưng văn bản tự nhận không phải khảo sát thực địa | Đổi thành "Phân tích hiện trạng" |
| 47 | 3.5.3 (nhóm L2445) | "Nhóm use case xác thực OTP, nhập sách bằng OCR và phân công kho" là nhóm bổ sung, phá cách nhóm theo tác nhân | Chuyển UC63, UC64 vào Nhóm chung; UC65 vào nhóm AI (sau UC44, UC45); UC66 vào nhóm Quản trị. **Giữ nguyên mã UC** để không đánh số lại bảng/hình; chỉ đổi vị trí |
| 48 | 3.7 | Thứ tự sơ đồ tuần tự không theo nhóm UC (Hình 3.29–3.57 nối thêm sau) | Giữ số hình, chỉ thêm câu dẫn nhóm; đánh số lại chỉ khi anh/chị đồng ý (ảnh hưởng danh mục hình) |
| 49 | Đặc tả UC | 8 UC thiếu luồng thay thế/ngoại lệ; 27 UC thiếu ngoại lệ; tiền điều kiện chung chung; mã lỗi kỹ thuật (`RETURN_LOCATION_REQUIRED`, `HTTP 409`) trong đặc tả; UC02 lặp gần hết UC63; mở chương hứa trường "Quy tắc nghiệp vụ" nhưng 0/65 đặc tả có | Ghi "Không" để giữ mẫu; tiền điều kiện gắn tên quyền trong seed; mã kỹ thuật chuyển Ch4/Phụ lục B; UC02 dùng «include» UC63; sửa câu mở chương |
| 50 | Ch4 (4.4, 4.5.3) | Sơ đồ lớp một đoạn; Bảng 4.5–4.16 chỉ liệt kê cột (chỉ Bảng 4.8 có giải thích) | Mỗi bảng thêm 1–2 câu lý do thiết kế (trạng thái, idempotency, tham chiếu logic giữa service) |
| 51 | Ch4, Ch5, Ch6 | "phiên bản hiện tại", "commit SHA", "theo cấu hình của phiên bản phát hành ngày 26/11/2026", "chụp lại ngày 26/11/2026 từ phiên bản P1" (P1 chưa định nghĩa ở Ch4), "Từ ngày 29/10/2026…", "Ở phiên bản ngày 26/11/2026…" | Viết ở thì mô tả thiết kế; ngày chụp ảnh và phiên bản chỉ ghi một lần ở chú thích ảnh hoặc ở 7.1 |
| 52 | 5.5 (L3565–3570) | "Phiên bản đầu (V1)…", "từ ngày 30/09/2026 hệ thống chuyển sang Recommendation V2" | Chỉ trình bày bộ gợi ý hiện hành; V1 trở thành mốc so sánh ở 7.7.5 |
| 53 | 6.8, 6.10 | Đường dẫn `/opt/smartbook`, `deploy/scripts/dc`, `state/release.env`, tên tệp kịch bản | Rút về mức cơ chế (sao lưu trước triển khai, migration bằng tài khoản sở hữu lược đồ, dừng ứng dụng khi lỗi, rollback thủ công không quay lui lược đồ); chi tiết sang Phụ lục A |
| 54 | Bảng 7.26, 7.27 – thuật ngữ tiếng Anh | CORS, idempotency, payload, endpoint, JSON-LD, SSE, IPN, worker, room, jti, subflow, superuser; MAE, RMSE, WAPE, AUC, ROC, NDCG, ECE, ORM thiếu trong danh mục viết tắt | Giải nghĩa lần đầu; bổ sung danh mục viết tắt |
| 55 | Lặp thông tin | Thông số OTP (5 phút, 5 lần, 60 giây) lặp ở 7 nơi; cách tính phí phạt, quy tắc đếm ảnh đóng gói, quy tắc phạm vi kho lặp nhiều nơi | Định nghĩa một nơi, các nơi khác dẫn chiếu |
| 56 | Phụ lục B | Nhóm "Bổ sung (đối chiếu mã nguồn ngày 27/11/2026)" (4 nơi), nhãn "(luồng cũ)", dòng VNPay nằm sai nhóm | Gộp vào đúng nhóm chức năng; bỏ nhãn lịch sử |
| 57 | Tóm tắt, Abstract | Câu dài, dồn tên công nghệ; Abstract dùng "stop-and-fix policy" chưa rõ nghĩa | Viết lại theo khuôn: vấn đề → mục tiêu → phương pháp → kết quả chính (có số) → giới hạn; giảm tên công nghệ còn những tên cần thiết |

### B.4. P3 – Định dạng và trình bày Word

| STT | Vị trí | Hiện trạng | Vấn đề | Phương án |
|---|---|---|---|---|
| 58 | Toàn bộ chú thích | 0 trường `SEQ`; 591 đoạn chú thích (kể cả danh mục) ở style Normal, không dùng style Caption | Không tự đánh số, không tạo danh mục tự động được | Gán style chú thích riêng; chuyển số thành `Hình {chương}.{SEQ Hình \s 1}` hoặc `\r` theo chương như Atrium; giữ đúng số hiện có |
| 59 | Danh mục hình ảnh, danh mục bảng biểu | Văn bản tĩnh nằm trong trường `TOC \h \u \z \t "Heading 1,1,…"` | **Rủi ro cao:** cập nhật trường sẽ thay hai danh mục bằng mục lục chương | Thay bằng trường Table of Figures (`TOC \h \z \t "<style chú thích hình>,1"` và tương tự cho bảng) |
| 60 | Tài liệu tham khảo, Phụ lục A–C | Style thường, không có trong mục lục (mục lục dừng ở 8.3) | Mục lục thiếu phần cuối | Gán heading không đánh số có trong mục lục |
| 61 | Section cuối | Ngắt section nằm trong gạch đầu dòng cuối của 8.3; footer của section TLTK/phụ lục không có trường `PAGE`, không có header | Phần tham khảo và phụ lục có thể không có số trang | Tách ngắt section ra đoạn riêng; thống nhất header/footer |
| 62 | Phần mở đầu | Section mở đầu đánh số Ả Rập bắt đầu từ 1 | Atrium dùng số La Mã cho phần mở đầu | Giữ theo quy định của trường; **cần anh/chị xác nhận mẫu IUH** (Q7) |
| 63 | Phông chữ | Mặc định Times New Roman 13 pt; còn 17 run phông Cardo và 3 run phông Gungsuh | Phông lạc | Đổi về Times New Roman |
| 64 | Đoạn trống | 577 đoạn trống dùng để tạo khoảng cách | Dễ gây trang trắng, lệch bố cục khi cập nhật | Chỉ xóa đoạn trống gây lỗi bố cục (kiểm tra bằng PDF), không xóa đồng loạt |
| 65 | Tài liệu tham khảo | Nguồn web [1], [7], [8], [11], [20], [22], [27], [28], [29] thiếu ngày truy cập; liệt kê tác giả không thống nhất ([3] đủ 13 tác giả, [4] "et al."); [12], [36] thiếu trang; [31] có ký tự ẩn trong "2505.09388"; RFC [10], [17] không có URL; thứ tự "[34], [19]" (L775) | Không đồng nhất | Chuẩn hóa theo mẫu đang dùng (xếp chữ cái, tách Việt/Anh); chỉ bổ sung thông tin kiểm tra được |
| 66 | Chú thích phụ lục | "Bảng A.1." có dấu chấm, thân bài "Bảng 2.1" không có | Không thống nhất | Thống nhất một kiểu |
| 67 | Hình 4.24, 4.32, 4.45, 4.46; mục 4.6 "Giao diện quản trị" | Không được dẫn chiếu trong văn bản | Hình "trôi" | Thêm câu dẫn |
| 68 | Bảng 3.2, 3.5, 3.6 | FR-53/54 nằm trong Bảng 3.2, FR-55 trong 3.5, FR-56 trong 3.6, chèn không theo thứ tự | Khó tra | Giữ mã (quy tắc 8), sắp dòng theo nhóm nghiệp vụ và thêm chú thích về cách đánh mã; **không đánh số lại** |
| 69 | Khác | Mã bookmark 420 bị trùng (ghi nhận từ bản cập nhật 27/11); tên file "HeThongQuanLyKhoSachThongMinhTichHopAI" khác tên đề tài trên bìa | — | Sửa bookmark; tên file đầu ra theo đề xuất `SMARTBOOK_KLTN_ACADEMIC_REVISED.docx`; **không đổi tên đề tài** |

---

## C. Phương án chỉnh sửa

### C.1. Phân loại nội dung

**Giữ nguyên (chỉ chỉnh câu chữ khi cần):**
- Toàn bộ số liệu thực nghiệm của Chương 7 (Bảng 7.2–7.25), các khoảng tin cậy, các câu nói giới hạn.
- Thuật toán và hằng số ở Chương 5 (trừ phần lịch sử); 65 đặc tả UC; 56 FR, 21 NFR; toàn bộ hình, sơ đồ, ERD, ảnh giao diện; Bảng 1.1, 2.1, 2.3.
- Cấu trúc tám chương và tên các chương.

**Viết lại:**
- Tóm tắt, Abstract (thêm OCR, phân biệt production/nhánh).
- 1.4.3 Giới hạn; 1.6.2 Kết quả đánh giá.
- 2.2.4; 2.4.2; 2.4.5; 2.7.3; câu nhận định ở 2.5, 2.9.
- 3.5.2 (câu FR-40/UC36); 3.7.13; kết luận Ch3.
- 4.2.2 (bỏ lịch sử vai trò); Bảng 4.8, 4.16; kết luận Ch4.
- 5.2.3, 5.2.6 (đoạn Semantic Planner), 5.2.7, 5.5; mở đầu Ch5 (bỏ "phiên bản hiện tại").
- Mở đầu Ch6, 6.6, 6.8, 6.9–6.10 (rút lệnh, đường dẫn).
- Mở đầu Ch7, 7.1, các đoạn "Lịch sử/Ghi chú phiên bản", 7.10.3, kết luận Ch7.
- Toàn bộ Chương 8.
- Mở và kết từng chương theo khuôn ở A.3.

**Lược bỏ khỏi phần chính (không mất – chuyển phụ lục nếu có giá trị):**
- Thuật toán ngân sách tham lam cũ ở 2.4.5 và 5.2.3 (nếu cần làm mốc so sánh thì đã có trong Chương 7).
- Câu lịch sử: WAREHOUSE_MANAGER, Loki/Tempo/Promtail "đã bị loại bỏ", "trước đây luôn thấy Hết sách", OCR hóa đơn "đã gỡ", "phiên bản trước Copilot" (giữ như mốc), ngày bật/tắt cờ.
- Lượt CI, mã commit trong văn xuôi (giữ trong Bảng 7.1 để truy xuất).

**Chuyển vị trí:**
- Chi tiết hiện thực từ Ch2 sang Ch4–6.
- Phiên bản công nghệ từ Bảng 2.2 sang Bảng 6.2 (Ch2 giữ lý do lựa chọn).
- Môi trường đánh giá từ Bảng 6.4 sang 7.1 (hoặc tách cột theo đợt).
- 7.8 VNPay vào nhóm kiểm thử chức năng.
- Lịch sử các đợt đánh giá, các lỗi phát hiện và bản sửa sang phụ lục mới (đề xuất Phụ lục D "Nhật ký các đợt đánh giá", Q4).
- UC63–UC66 về nhóm tác nhân/phân hệ đúng (giữ mã).

**Bổ sung:**
- Lý thuyết: phân bổ cận biên, Poisson, Kaplan–Meier, Croston/SBA/TSB, hệ gợi ý và chỉ số xếp hạng, ECE/Brier.
- Ch5: giải pháp xác minh ảnh đóng gói (FR-40).
- Ch7: đoạn mở chương có câu hỏi đánh giá; bảng "Nguồn kết quả và phiên bản" có cột nhánh; quy ước ghi nhận kết quả; cột "Loại bằng chứng" ở Bảng 7.26.
- Ch8: 8.2 Đánh giá tổng thể, 8.3 Đóng góp, 8.6 Kết luận chung.
- Danh mục viết tắt; trích dẫn còn thiếu (chỉ nguồn có thật, kiểm tra được).

### C.2. Cấu trúc đề xuất cho Chương 7 (giữ nguyên toàn bộ số liệu)

| Mục mới | Nội dung lấy từ |
|---|---|
| Mở chương | Mục tiêu đánh giá viết thành 3–4 câu hỏi (chức năng có đúng không; AI hỗ trợ ra quyết định đạt đến đâu; AI trích xuất đạt đến đâu; mức đáp ứng yêu cầu) |
| 7.1 Phương pháp, môi trường và phiên bản tham chiếu | 7.1 hiện tại + Bảng 7.1 (thêm cột nhánh) + môi trường đánh giá (từ Bảng 6.4) + quy ước ghi nhận kết quả |
| 7.2 Bộ dữ liệu đánh giá | Gom mô tả dữ liệu: dữ liệu mẫu, dữ liệu trình diễn, dữ liệu hành vi tổng hợp (seed 20260928), bộ 44/110 câu trợ lý, 130 truy vấn, 25 ISBN, 18 tình huống, 50+17 cuốn OCR, dữ liệu mượn thật Indonesia |
| 7.3 Tiêu chí và chỉ số | Định nghĩa ngắn các chỉ số dùng trong chương |
| 7.4 Kết quả kiểm thử chức năng | 7.2 đơn vị, 7.3 tích hợp, 7.4 giao diện, 7.5 tải, 7.8 VNPay |
| 7.5 Kết quả đánh giá AI hỗ trợ ra quyết định | Trợ lý AI (7.6.1–7.6.5), cân bằng tồn (7.6.10), mô hình rủi ro, dự báo, ngân sách, gợi ý, dữ liệu thật (7.7) |
| 7.6 Kết quả đánh giá AI trích xuất thông tin sách | 7.6.6 truy xuất lai, 7.6.7 ISBN và hợp nhất, 7.6.8 OCR, 7.6.9 ảnh bìa |
| 7.7 Mức đáp ứng yêu cầu | 7.9 (Bảng 7.26, 7.27) |
| 7.8 Thảo luận | Ưu điểm, hạn chế, bài học từ quá trình đánh giá |
| 7.9 Kết luận chương | Viết lại |

Đánh số bảng/hình Chương 7 sẽ thay đổi theo vị trí mới; dẫn chiếu "mục 7.6.8", "mục 7.7.6" ở các chương khác phải cập nhật theo. Đây là rủi ro chính của đợt này.

### C.3. Cấu trúc đề xuất cho Chương 8

8.1 Kết quả đạt được (theo mục tiêu cụ thể 1.3.2) · 8.2 Đánh giá tổng thể và mức độ hoàn thành mục tiêu (bảng mục tiêu → bằng chứng → mức độ) · 8.3 Đóng góp chính (kiến trúc và tích hợp nghiệp vụ; AI hỗ trợ ra quyết định; trích xuất và hợp nhất thông tin sách; phương pháp kiểm chứng và đánh giá) · 8.4 Hạn chế (giữ toàn bộ hạn chế hiện có, gồm truy vết phân tán/log tập trung, VPS đơn, dữ liệu tổng hợp, OCR, di động) · 8.5 Hướng phát triển (nền hiện có → việc bổ sung → cách kiểm chứng) · 8.6 Kết luận chung (một đoạn).

### C.4. Thay đổi cấu trúc chương khác

- Không đổi tên, không đổi số lượng chương.
- Ch2: tách 2.2.4 thành hai tiểu mục (giao tiếp thời gian thực; khả năng quan sát) hoặc đổi tên; thêm tiểu mục lý thuyết gợi ý và phân bổ cận biên (số mục 2.x sau đó dịch chuyển).
- Ch3: chỉ đổi vị trí nhóm UC bổ sung; không đổi mã.
- Ch5: thêm tiểu mục xác minh ảnh đóng gói.

---

## D. Kế hoạch thực hiện (Giai đoạn 2)

Công cụ: sao chép file gốc; sửa XML của bản sao bằng script (giữ style, hình, bảng); dùng Word 2016 trên máy (COM) để cập nhật mục lục, danh mục hình/bảng, số trang và xuất PDF kiểm tra; không ghi đè file gốc.

| Đợt | Phạm vi | Kiểm tra cuối đợt | Rủi ro |
|---|---|---|---|
| 0 | Sao lưu file gốc (và tính SHA256); tạo bản làm việc | Mở được trong Word, so số hình/bảng/đoạn với gốc | — |
| 1 | Sửa P0 (1–8) và các mâu thuẫn P1 có căn cứ rõ (9–24, 26–27, 32) | Grep lại: FR-40, 154/203, "năm loại", "huấn luyện", nhánh P1–P6 | Q1 ảnh hưởng nhiều câu ở Tóm tắt, Ch1, Ch5, Ch8 |
| 2 | Đối chiếu mã cho các mâu thuẫn nghiệp vụ Ch3–4 (28–30) và sửa | Mỗi điểm ghi căn cứ (tệp mã) trong báo cáo thay đổi | Điểm nào mã không trả lời được sẽ dừng lại hỏi |
| 3 | Văn phong Ch1, Ch2, Ch5, Ch6 (bỏ nhật ký phát triển, chuyển chi tiết, bổ sung lý thuyết có trích dẫn) | Đếm lại cụm từ nhật ký; so số mục | Lý thuyết bổ sung cần nguồn thật; nếu không tra được nguồn sẽ báo, không tự tạo |
| 4 | Tái cấu trúc Ch7 và Ch8 (nếu được duyệt), tạo phụ lục lịch sử đánh giá | So từng số liệu trước/sau bằng script (mọi con số ở Ch7 bản gốc phải còn ở bản mới hoặc phụ lục) | Đánh số lại bảng/hình Ch7 và dẫn chiếu chéo |
| 5 | Ch3–4: sắp lại nhóm UC, bổ sung tác nhân, lý do thiết kế ở bảng CSDL, mở/kết chương | Bảng 3.8 khớp đặc tả; số UC vẫn 65 | Thứ tự hình nếu được duyệt đánh số lại |
| 6 | Định dạng: style chú thích + `SEQ`, Table of Figures, heading cho TLTK/phụ lục, section/footer, phông lạc, tham khảo | Word cập nhật trường; xuất PDF; xem các trang có bảng lớn, hình lớn | Chuyển 591 chú thích là thay đổi cấu trúc lớn; làm sau cùng, kiểm tra kỹ |
| 7 (Giai đoạn 3) | Đọc lại toàn văn, chạy các kiểm tra ở mục 7 của đề bài | Báo cáo chất lượng cuối | — |

Rủi ro chung: (1) bản sửa XML có thể làm vỡ định dạng một số bảng – giảm thiểu bằng cách chỉ thay nội dung `w:t` và xuất PDF kiểm tra sau mỗi đợt; (2) độ dài chương có thể thay đổi – không xóa nội dung chỉ để giảm trang; (3) số trang chỉ chính xác sau khi Word cập nhật trường.

---

## E. Câu hỏi cần anh/chị quyết định trước Giai đoạn 2

| Mã | Câu hỏi | Đề xuất của tôi |
|---|---|---|
| Q1 | Production đang chạy P2. Trước buổi bảo vệ, nhánh `hungg` (P3–P5) và phần OCR ở `khoa` (P6) có được hợp nhất và triển khai lên VPS không? | Nếu **có**: giữ mô tả, thêm một câu "phiên bản đánh giá" ở 7.1. Nếu **không**: Tóm tắt, 1.6.1, 8.1 tách rõ "đã triển khai production" và "đã hiện thực, kiểm thử trên nhánh phát triển" |
| Q2 | Khoảng trống mã UC36: giữ khoảng trống với một ghi chú trung tính ("mã UC36 không được sử dụng") hay đánh số lại UC37–UC66? | Giữ mã (đánh số lại kéo theo 30 bảng, hình và Bảng 7.26); ghi chú trung tính, không kể lịch sử OCR hóa đơn |
| Q3 | Đưa kết quả OCR 50 cuốn (P6) vào Tóm tắt, Abstract, 1.6.2? Đề bài yêu cầu không tự tạo tỷ lệ OCR; kết quả này đã có sẵn trong 7.6.8 và 8.1 | Đưa vào, ghi rõ "đánh giá ban đầu, 50 cuốn, một người gán nhãn, chưa có bộ dữ liệu chuẩn đủ lớn" |
| Q4 | Có tạo Phụ lục D "Nhật ký các đợt đánh giá" để chứa lịch sử chạy lại, lượt CI, các lỗi đã phát hiện và bản sửa? | Có |
| Q5 | Cân bằng tồn giữa các kho chưa có FR riêng. Mở rộng mô tả FR-43 (hoặc FR-46) để bao gồm cân bằng tồn, hay giữ nguyên và chỉ ghi chú truy vết? | Mở rộng mô tả FR-43 thành "Thời gian chờ hàng, phân bổ ngân sách và cân bằng tồn giữa các kho" (không thêm mã mới) |
| Q6 | Phụ lục C "Phân công công việc" đang là mẫu nhật ký trống. Anh/chị cung cấp bảng phân công giữa hai thành viên và nhật ký? | Cần dữ liệu thật từ anh/chị; nếu chưa có thì tạm giữ nguyên và ghi vào danh sách tồn đọng |
| Q7 | Mẫu trình bày của trường có yêu cầu đánh số La Mã cho phần mở đầu, lề trang cụ thể không? | Giữ lề hiện tại (trùng Atrium: trên/dưới 3 cm, trái 3,5 cm, phải 2 cm); chỉ đổi số trang nếu anh/chị xác nhận |
| Q8 | Phạm vi Giai đoạn 2: làm cả tái cấu trúc Chương 7 và Chương 8 (đợt 4) hay chỉ chuẩn hóa văn phong trong cấu trúc mục hiện tại? | Làm cả hai; đây là phần tạo khác biệt lớn nhất về tính học thuật |
