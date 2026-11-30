# Báo cáo chỉnh sửa (Giai đoạn 2) và kiểm tra cuối (Giai đoạn 3)

Ngày: 28/11/2026. Căn cứ: audit `01-audit-giai-doan-1.md` và quyết định của chủ đề tài (Q1 có; Q2 giữ khoảng trống UC36; Q3 không đưa tỷ lệ OCR vào Tóm tắt/Abstract/1.6.2; Q4 không tạo phụ lục lịch sử; Q5 mở rộng FR-43; Q6 Phụ lục C chủ đề tài tự điền; Q7 giữ lề và cách đánh số trang; Q8 tái cấu trúc Chương 7 và 8).

## 1. Sản phẩm

| Tệp | Ghi chú |
|---|---|
| `Downloads\SMARTBOOK_KLTN_ACADEMIC_REVISED.docx` | Bản đã chỉnh sửa, 475 trang, mục lục và danh mục đã được Word cập nhật |
| `Downloads\SMARTBOOK_KLTN_ACADEMIC_REVISED.pdf` | Bản xuất PDF để xem nhanh |
| `Downloads\NHD82_..._demo32.BACKUP-2026-11-28.docx` | Bản sao lưu file gốc (SHA256 trùng file gốc `14fe12cd…f736`) |
| `Downloads\NHD82_..._demo32.docx` | File gốc, **không bị sửa** (SHA256 không đổi) |
| `changelog/*.md` | Nhật ký thay đổi chi tiết theo từng chương: mã đoạn, trước → sau, lý do, căn cứ mã nguồn |
| `changelog/ch7-mapping.json`, `changelog/dinh-dang-va-danh-so.txt` | Ánh xạ đánh số mục/bảng Chương 7 và các nhãn bảng/hình được đánh lại |
| `03-kiem-tra-giai-doan-3.md` | Kết quả kiểm tra số liệu, cụm từ và mã yêu cầu |

Cách làm: văn bản được sửa trên bản sao bằng thao tác theo mã đoạn ổn định (506 thao tác, 0 lỗi), giữ nguyên style, hình, bảng và công thức; Word 2016 cập nhật trường và số trang. Các chương được soạn song song theo một bản giao việc chung (quy tắc văn phong, thuật ngữ, quyết định Q1–Q8), mỗi mâu thuẫn kỹ thuật đều được đối chiếu với mã nguồn trước khi sửa.

## 2. Thay đổi quan trọng

**Tóm tắt, Abstract.** Viết lại theo trình tự vấn đề → giải pháp → phương pháp AI → kết quả → giới hạn. Thể hiện rõ hai trọng tâm (hỗ trợ ra quyết định; trích xuất thông tin sách gồm ISBN đa nguồn, hợp nhất theo trường, OCR nhiều ảnh có người duyệt). Bổ sung kết quả trích xuất (25/25 ISBN, 96% trường chính; xung đột 18/18). OCR chỉ nói đã đánh giá ban đầu, chưa có bộ dữ liệu chuẩn đủ lớn (Q3). Thay "stop-and-fix" bằng mô tả đúng cơ chế triển khai. Thêm đoạn giới hạn và từ khóa OCR.

**Chương 1.** Sửa 1.4.3: tách mô hình được huấn luyện (hồi quy logistic) với công thức không huấn luyện (EWMA, tồn kho an toàn, phân bổ cận biên) và trọng số gợi ý chọn trên dữ liệu tổng hợp. Bỏ ngày tháng và "Copilot 3.3". 1.6.2 thêm kết quả trích xuất thông tin sách. Thêm đoạn đóng góp ngắn ở 1.7.1; 1.8 mô tả chức năng lập luận của từng chương.

**Chương 2.** Ví dụ hóa đơn ở 2.7.3 thay bằng đọc bìa/trang thông tin xuất bản và ba cơ chế kiểm soát ảo giác. 2.2.4 giữ ba trụ cột quan sát ở mức lý thuyết, nói rõ SmartBook chỉ áp dụng trụ cột chỉ số. 2.4.5 thay thuật toán tham lam cũ bằng lý thuyết phân bổ cận biên, Poisson, vị thế tồn kho, chu kỳ xem xét, Kaplan–Meier. Bổ sung Croston/SBA/TSB, mức phục vụ theo chu kỳ và mức đáp ứng nhu cầu, Brier/ECE, hệ gợi ý và chỉ số xếp hạng. 2.8 viết theo "chọn X vì …; đổi lại …". Hạ mức các nhận định không có nguồn ở 2.5, 2.9, Bảng 2.3.

**Chương 3.** Bỏ nhận định "FR-40 không còn sử dụng"; ghi chú trung tính UC36. FR-43 mở rộng sang cân bằng tồn; FR-56 truy vết vào UC49. Chuyển UC63–UC66 về đúng nhóm tác nhân/phân hệ (bảng đặc tả được đánh lại số tự động). Sửa các mâu thuẫn nghiệp vụ theo mã nguồn: UC02/UC63 (xác thực email không cấp phiên), UC05 (tra cứu ẩn danh), UC11 (chỉ bạn đọc đã mượn và trả mới được đánh giá), UC44 (tra cứu hai vòng mặc định), OTP hai lớp, phạm vi nhật ký kiểm toán, hiệu lực quyền mới, UC43, UC50 (5 vai trò, chỉ mức rủi ro thấp/trung bình). Thêm tác nhân "Dịch vụ email (SMTP)". 3.1 đổi tên "Phân tích hiện trạng". Bỏ lịch sử lỗi "Hết sách".

**Chương 4.** Bảng 4.16 "sáu loại hành động"; Bảng 4.8 `location_id` bắt buộc; kết luận "sáu góc nhìn". Bỏ WAREHOUSE_MANAGER, tên migration, "phiên bản hiện tại", ngày chụp. Thêm đoạn lý do thiết kế cho từng bảng CSDL 4.5–4.16 và sơ đồ lớp; thêm câu dẫn cho các hình chưa được dẫn.

**Chương 5.** 5.2.3 chỉ còn thuật toán phân bổ hiện hành, kèm lý do và đánh đổi. 5.2.7 hợp nhất thành quy trình kiểm chứng năm bước, nói rõ mức kiểm chứng của từng bước. **Mục mới 5.3.9** "Xác minh ảnh đóng gói bằng mô hình thị giác" (FR-40), viết theo mã. 5.5 chỉ trình bày bộ gợi ý đang dùng; **sửa sai lệch kỹ thuật**: đặc trưng "ngữ nghĩa" của V2 là tương đồng nội dung TF-IDF (không phải vector nhúng); V1 dùng vector nhúng; μ là trung bình mọi đánh giá.

**Chương 6.** Mở chương nêu cả hai môi trường (máy cá nhân, VPS production), CI/CD, sao lưu, xử lý khi phát hành lỗi. 6.6 viết lại không lịch sử (chỉ số, Grafana, cảnh báo → Monitoring Service). 6.10 rút đường dẫn máy chủ về mức cơ chế, giữ đủ trình tự triển khai và quay lui.

**Chương 7 (tái cấu trúc).** Mở chương bằng bốn câu hỏi đánh giá → 7.1 Phương pháp, môi trường, phiên bản (Bảng 7.1 có nhánh đúng theo Git: P1, P6 – khoa; P2 – main, triển khai production; P3–P5 – hungg) → 7.2 Bộ dữ liệu (Bảng 7.2 các đợt đánh giá, Bảng 7.3 các bộ dữ liệu – mới) → 7.3 Tiêu chí và chỉ số (mới) → 7.4 Kiểm thử chức năng → 7.5 AI hỗ trợ ra quyết định → 7.6 AI trích xuất thông tin sách → 7.7 Mức đáp ứng yêu cầu → 7.8 Thảo luận (7.8.3 "Bài học từ quá trình đánh giá") → 7.9 Kết luận. Sửa "ba đợt", "154 ca", dẫn chiếu sai ở FR-46/FR-47, ô "hai đợt đánh giá". Lịch sử CI chuyển vào Bảng 7.1/7.2. Mọi số liệu kết quả được giữ.

**Chương 8 (tái cấu trúc).** 8.1 Kết quả theo mục tiêu → 8.2 Đánh giá tổng thể, Bảng 8.1 mức độ hoàn thành mục tiêu → 8.3 Đóng góp theo bốn trục → 8.4 Hạn chế (giữ đủ, thêm các hạn chế đã có ở Ch7 nhưng thiếu ở Ch8; "khoảng 30%" sửa thành 13–17/44) → 8.5 Hướng phát triển (nền hiện có → việc bổ sung → cách kiểm chứng) → 8.6 Kết luận chung.

**Tài liệu tham khảo, phụ lục.** Thêm 10 nguồn kinh điển có thật cho lý thuyết mới (Croston 1972; Syntetos & Boylan 2005; Teunter et al. 2011; Kaplan & Meier 1958; Järvelin & Kekäläinen 2002; Sarwar et al. 2001; Brier 1950; Guo et al. 2017; RFC 2104; RFC 9700), chèn đúng thứ tự chữ cái, đánh số lại toàn bộ trích dẫn (41 → 51 mục). Xóa ký tự ẩn ở [31]. Phụ lục B gom các nhóm "Bổ sung (đối chiếu …)" vào nhóm chức năng (437 endpoint trước và sau, không mất). Thống nhất chú thích "Bảng A.1".

**Định dạng Word.** 252 chú thích chuyển sang style riêng và trường `SEQ` (tự đánh số theo chương); danh mục hình và danh mục bảng thay bằng trường Table of Figures; Tài liệu tham khảo và Phụ lục A–C có trong mục lục; ngắt section tách khỏi gạch đầu dòng; phần tài liệu tham khảo/phụ lục có header và số trang; 78 thuộc tính phông lạc (Cardo, Gungsuh) đổi về Times New Roman; độ rộng cột của ba bảng mới được cố định.

## 3. Nội dung đã loại bỏ và lý do

| Nội dung | Lý do | Nơi còn giữ |
|---|---|---|
| Thuật toán phân bổ ngân sách tham lam cũ (2.4.5, 5.2.3) và các mốc 18/10, 26/11 | Không còn là phương pháp của hệ thống; giọng nhật ký | Kết quả so sánh với tám cách chi thực tế ở 7.5.9 |
| Loki, Tempo, Promtail; "đã bị loại bỏ", "từ ngày 16/10/2026" | Thành phần không triển khai; giọng lịch sử | Lý thuyết ba trụ cột (2.2.4); giới hạn ở 8.4 |
| Ví dụ OCR hóa đơn (2.7.3); lịch sử "Hết sách" (3.7.13); WAREHOUSE_MANAGER, tên migration (4.2.2) | Chức năng/cách gọi không còn đúng; lịch sử lỗi trong đặc tả | — |
| Nhận định "FR-40 không còn sử dụng" | Sai – FR-40 đang dùng | FR-40 giữ ở Bảng 3.5, UC27, Bảng 7.28, mục 5.3.9 |
| "154 ca đạt" (7.4.5) | Mâu thuẫn Bảng 7.4 (203 ca) | — |
| "khoảng 30%" lỗi của trợ lý (8.4) | 17/44 ≈ 39%, không phải 30% | "13–17/44" |
| Ngày bật/tắt cờ, "Copilot 3.3", "phiên bản hiện tại/trước", lượt CI trong văn xuôi | Giọng nhật ký | Bảng 7.1, 7.2 (truy xuất phiên bản) |
| Đường dẫn máy chủ, tên biến môi trường ở 6.10; phiên bản công nghệ chi tiết ở Bảng 2.2; bullet lặp Bảng 2.2 | Chương 6 không là hướng dẫn cài đặt; trùng lặp | Bảng 6.2, Phụ lục A |
| Chi tiết hiện thực trong Chương 2 (phiếu lấy bù, tên quyền, ngưỡng, cache Redis, 768 chiều…) | Không phải lý thuyết | Chương 4–6 |
| Nhóm "Nhóm use case xác thực OTP, nhập sách bằng OCR và phân công kho" | Nhóm phụ lục chen giữa cách nhóm theo tác nhân | UC63–UC66 chuyển về nhóm đúng, giữ nguyên mã |

Chi tiết từng đoạn: mục (b) của các tệp trong `changelog/`.

## 4. Nội dung bổ sung

- Lý thuyết: nhu cầu gián đoạn (Croston, SBA, TSB); mức phục vụ theo chu kỳ, mức đáp ứng nhu cầu; hiệu chuẩn xác suất (Brier, ECE); phân bổ ngân sách cận biên, Poisson, vị thế tồn kho, Kaplan–Meier; hệ gợi ý và HR/Recall/NDCG/MRR; kiểm soát ảo giác của mô hình thị giác.
- Chương 3–4: tác nhân Dịch vụ email; lý do thiết kế cho 12 bảng CSDL và sơ đồ lớp; câu dẫn hình.
- Chương 5: mục 5.3.9 xác minh ảnh đóng gói; câu quyết định → lý do → đánh đổi ở các giải pháp chính.
- Chương 7: câu hỏi đánh giá; Bảng 7.2 (15 đợt đánh giá), Bảng 7.3 (14 bộ dữ liệu); mục 7.3 Tiêu chí và chỉ số; quy ước bốn mức kết quả ở 7.1; loại bằng chứng trong Bảng 7.28.
- Chương 8: Bảng 8.1, mục Đánh giá tổng thể, Đóng góp chính, Kết luận chung.
- 10 tài liệu tham khảo kinh điển.

Mọi con số trong nội dung bổ sung đều lấy từ báo cáo gốc hoặc mã nguồn; không có số liệu thực nghiệm mới.

## 5. Vấn đề còn tồn tại (cần chủ đề tài xử lý hoặc quyết định)

1. **Phụ lục C** "Phân công công việc" vẫn là mẫu nhật ký trống (Q6).
2. **Hình 3.1** (sơ đồ use case tổng quát) có thể chưa khớp đặc tả mới: UC50 nay có 5 tác nhân theo mã; quan hệ «include» UC02 → UC63; tác nhân Dịch vụ email. Hình là ảnh nên chưa được vẽ lại.
3. **Đánh số trang phần cuối**: Tài liệu tham khảo và phụ lục vẫn đánh số lại từ 1 theo cấu hình gốc (Q7); nay số trang đã hiển thị ở footer. Nếu muốn đánh số liên tục, chỉ cần bỏ tùy chọn "Start at 1" của section cuối.
4. **Mức chấm trong Bảng 8.1 và Bảng 7.28**: lưu thông và kho vận ghi "Hoàn thành" (luồng chính có minh chứng hệ thống, phần thiếu ghi trong ô); FR-42 và FR-45 giữ "Đạt" kèm loại bằng chứng. Nếu muốn chặt hơn: FR-42 → "Một phần" thì tổng thành 26/14/13/3 và phải sửa 7.7, 7.9, 8.2.
5. **UC46**: mã cho phép Thủ thư xem chỉ số lưu thông; chưa thêm Thủ thư làm tác nhân UC46.
6. **Mã nguồn so với đặc tả**: không ghi nhật ký kiểm toán khi tạo vai trò/đổi tập quyền; ba bảng `refresh_tokens`, `password_reset_tokens`, `email_verification_tokens` có trong lược đồ nhưng không được dùng. Đặc tả đã được viết theo mã; cần quyết định có nêu ở hạn chế không.
7. **Tài liệu tham khảo**: nguồn web vẫn thiếu ngày truy cập (không thể tự điền); [12], [36] thiếu trang; chưa có nguồn riêng cho XAI và tìm kiếm toàn văn PostgreSQL; nhận định Evergreen dùng OpenSRF dựa trên hiểu biết chung, chưa tra lại tài liệu chính thức (có thể xóa mệnh đề này).
8. **Câu chữ nhỏ**: Ch5 "tăng độ trễ p95 thêm 7,0–8,3 giây" và Ch7 "độ trễ trích nhận định p95 7,0–8,3 giây" giữ nguyên cách nói gốc mỗi chương; Ch6 còn tên tệp `reindex_embeddings.py` và các tệp VNPay.
9. **Bảng 7.2**: ngày chạy bộ 34 câu chọn công cụ không có trong báo cáo nên ghi "–".

## 6. Kết quả kiểm tra chất lượng cuối

| Kiểm tra | Kết quả |
|---|---|
| Áp dụng thao tác | 506/506 thành công |
| Số liệu của bản gốc còn xuất hiện ở bản mới | Mất 4 token, đều có chủ đích: `154` (lỗi P0), `30%` (sửa thành 13–17/44), `174` (số dòng bảng Phụ lục B sau khi gom nhóm), `09388` (tách ký tự ẩn khỏi mã arXiv) |
| Mã FR / UC / NFR-AI | 56 / 65 (+ ghi chú UC36) / 7 – không mất, không thêm |
| Hình, công thức | 182 đoạn có hình, 18 công thức – không đổi; Word: 185 hình nhúng như bản gốc |
| Bảng | 138 → 141 (thêm Bảng 7.2, 7.3, 8.1) |
| Giọng nhật ký, từ cũ | Không còn "phiên bản hiện tại", "trước đây", "từ ngày …", "đã bị loại bỏ", "đã được khắc phục", "Ghi chú phiên bản", WAREHOUSE_MANAGER, Loki/Tempo/Promtail, "ba đợt", "hai đợt", "Copilot 3", "trợ lý phân tích". Các chỗ "không còn", "phiên bản trước", "commit" còn lại đều mang nghĩa nghiệp vụ hoặc thuộc truy xuất phiên bản ở Ch7/cơ chế quay lui ở Ch6 |
| Từ quảng cáo | 0 |
| Đánh số bảng/hình sau tái cấu trúc | Ánh xạ tự động khớp hoàn toàn với ánh xạ dự kiến của Ch3 và Ch7 (0 sai lệch); 168 dẫn chiếu được cập nhật |
| Tài liệu tham khảo | 51 mục, không còn trích dẫn tạm chưa giải quyết |
| Trường Word | Mục lục (gồm TLTK, Phụ lục), danh mục hình, danh mục bảng sinh lại; không có lỗi trường ("Error!") trong PDF |
| Kiểm tra trực quan | Đã xem PDF: mục lục, danh mục hình/bảng, Bảng 7.2, 7.3, 8.1, bảng UC63 sau khi chuyển, Bảng 7.28, trang Tài liệu tham khảo. Chưa đọc lại toàn bộ 475 trang dưới dạng hình |
