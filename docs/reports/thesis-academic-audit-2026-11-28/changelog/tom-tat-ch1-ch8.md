# Changelog – a1: Abstract, Tóm tắt, Chương 1, Chương 8

Tệp: `ops.json` (83 ops, sinh bằng `gen_ops.py` cùng thư mục), `check.xml`, `check.txt`. Không có `new_refs.json` (không thêm tài liệu tham khảo).

## (a) Thay đổi quan trọng

| ID | Trước → sau (tóm tắt) | Lý do / căn cứ |
|---|---|---|
| P67–P70, P71 (Abstract) | Viết lại theo khuôn vấn đề → mục tiêu/giải pháp → phương pháp AI → kết quả → giới hạn. Bỏ dồn tên công nghệ (Auth/Inventory/…, PostgreSQL, pgvector, Redis, RabbitMQ, Qwen/OpenRouter). Bỏ "stop-and-fix policy", mô tả đúng cơ chế: sao lưu trước mỗi lần triển khai; bản phát hành lỗi → dừng ứng dụng, giữ nguyên CSDL; quay lui thủ công, không quay lui lược đồ. "learned lead times" → "lead times estimated from data". Thêm số trích xuất (25 ISBN/96%, 18/18) và câu OCR theo Q3. Chỉnh "0.34 to 2.35 points" thành chênh lệch **trung bình theo kịch bản**, còn "24/24 lần chạy" là số lần cao hơn. | Audit 2, 17, 57; Q1, Q3. Cơ chế triển khai: P6341, P6345 (6.10). Số: Bảng 7.10, 7.12, 7.14, 7.15, 7.22, 7.25. |
| N_abs_lim (mới, sau P70) | Đoạn giới hạn của Abstract. | Khuôn ở audit 57. |
| P71 | Thêm từ khóa "optical character recognition". | Brief cho phép. |
| P74–P77, N_tt_lim, P78 (Tóm tắt) | Bản tiếng Việt tương đương Abstract, cùng nội dung; thêm "nhận dạng ký tự quang học" vào từ khóa. Bỏ "không còn chặn oan" → "giảm số lượt chặn oan … từ 2 xuống 0". | Như trên; quy tắc 4. |
| P780 | Mở chương theo khuôn: chức năng chương, trọng tâm, giới hạn diễn giải (số ở 1.6 chỉ tóm lược, điều kiện ở Ch7). | Quy tắc 6. |
| P786, P799 | Chỉnh văn, tách câu. P799: "được xây dựng theo kiến trúc nguyên khối" → "không được tổ chức thành các microservices độc lập". | Audit 30 (Evergreen dùng OpenSRF; nhận định "nguyên khối" có thể sai). |
| T1.r4 ô 2 (P828) | "Nguyên khối" → "Không theo microservices". | Như trên. |
| P877 | "trợ lý quản lý (Copilot)" → "Trợ lý AI". | Quy tắc 7, audit 23. |
| P885 | Viết lại giới hạn mô hình: (a) hồi quy logistic chỉ huấn luyện khi ≥ 200 mẫu có nhãn, được huấn luyện và đánh giá trên dữ liệu hành vi tổng hợp; (b) EWMA, tồn kho an toàn, phân bổ cận biên là công thức/quy tắc không huấn luyện, kiểm định trên dữ liệu tổng hợp và dữ liệu mượn thật của hai thư viện Indonesia; (c) trọng số bộ gợi ý chọn trên tập kiểm định của dữ liệu tổng hợp; khi triển khai: huấn luyện lại mô hình rủi ro, hiệu chỉnh và kiểm định lại phần còn lại. | Audit 3. Căn cứ: P6003 (≥ 200 mẫu), P5967 (α = 0,35), P7005, P6170 (tìm kiếm tọa độ trên tập kiểm định), P7315, P7458–P7461. |
| P887 | "hệ thống không còn truy vết phân tán…" → "chưa có truy vết phân tán và thu thập log tập trung". | Audit 13; quy tắc 4. |
| P889 + N_ch1_lim (mới) | Tách ba ý: OCR (một gạch, không ngày, không tỷ lệ) và thành phần AI thử nghiệm bật/tắt theo tiêu chí (gạch mới). Bỏ "(13/11/2026)". | Audit 18. |
| P898 | "mọi thay đổi thuật toán" → "các thay đổi thuật toán chính … theo tiêu chí ghi trước" (giảm mức khẳng định). | Ch7 không chứng minh "mọi". |
| P901–P906 (1.6.1) | Tóm lược, bỏ chi tiết lặp với Ch8 (cơ chế khi bản phát hành lỗi, video bằng chứng, "V2", "6 loại hành động", kiểm tra phạm vi kho ở từng service). "sao lưu hằng ngày" → "sao lưu định kỳ". | Audit 38. |
| P909 | Bỏ "Copilot 3.3", "không còn" → "giảm … từ 2 xuống 0". | Audit 23; quy tắc 4. |
| P910 | Bỏ ngày 26/10/2026 và 13/11/2026, giữ mọi số (0,855 → 0,957; 0,85/0,810; A1–A8). | Quy tắc 4. |
| P912 | Thay gạch "hợp nhất 18 tình huống" bằng gạch trích xuất thông tin sách: 25/25 ISBN, 96% trường chính; 18/18 (12/18 với quy tắc cũ – viết là "quy tắc chọn nguồn tin cậy nhất"); một câu OCR theo Q3. | Brief; Bảng 7.14, 7.15; Q3. |
| P913 | Bỏ "V2", "phiên bản hiện tại"; 0,34–2,35 ghi rõ là chênh lệch trung bình tùy kịch bản; thêm một câu kết quả trên dữ liệu thật (gợi ý vẫn hơn độ phổ biến; phân bổ cao hơn cách chi tốt nhất ở 12/12 cấu hình). | Bảng 7.22 (+0,59/+0,34/+2,35 là trung bình 8 hạt giống từng kịch bản), Bảng 7.24, P7315, P7460. |
| P916 + N_ch1_contrib (mới) | Tách câu; "đều được kiểm chứng" → "được đo bằng các đánh giá tái lập được ở Chương 7". Thêm đoạn đóng góp ngắn (bốn trục, dẫn sang mục 8.3) ở cuối 1.7.1. | Brief mục 2. |
| P918 | "Hệ thống giảm thời gian biên mục…" → "được thiết kế để giảm…; mức cải thiện thực tế chưa được đo trên vận hành của một thư viện". | Không có số đo cho nhận định này. |
| P920–P928 | Mỗi chương một mệnh đề động từ nêu chức năng lập luận; Ch8 phản ánh cấu trúc 8.1–8.6; Ch3 dùng "phân tích hiện trạng". | Brief; audit 46. |
| N_ch1_end (mới, sau P928) | Đoạn kết chương 2 câu: điều Ch1 xác lập + chỉ sang Ch2. | Quy tắc 6. |
| Chương 8 | Tái cấu trúc 8.1 Kết quả đạt được · 8.2 Đánh giá tổng thể và mức độ hoàn thành mục tiêu (mới, có Bảng 8.1) · 8.3 Đóng góp chính (mới, 4 đoạn theo 4 trục, mỗi đoạn có giới hạn) · 8.4 Hạn chế (P7816) · 8.5 Hướng phát triển (P7826) · 8.6 Kết luận chung (mới). Thêm đoạn mở chương N8_open. | Audit 37, 38; Q8. |
| P7810–P7815 + N8_b6, N8_b7 | 8.1 theo 7 mục tiêu cụ thể ở 1.3.2 (yêu cầu; lưu thông; kho vận; trích xuất; hỗ trợ ra quyết định; phi chức năng và triển khai; đánh giá). Bỏ ngày CI, "Copilot", "V2", ký hiệu phiên bản. | Quy tắc 4, 7. |
| N8_h2, N8_h2p, N8_cap, N8_tbl (like T101), N8_read1, N8_read2 | 8.2: tiêu chí "Hoàn thành / Hoàn thành một phần", Bảng 8.1 (3 cột: mục tiêu → bằng chứng → mức độ kèm phần còn thiếu), đoạn tổng hợp 41/56 FR và 13/21 NFR, đoạn giới hạn của kết luận. Chú thích "Bảng 8.1 Mức độ hoàn thành mục tiêu" chép định dạng P6354, đặt trên bảng. | Brief mục 3. Chọn T101 (lưới 2041/2835/3911) vì cột 3 rộng chứa được phần giải thích mức độ. |
| P7817–P7825 + N8_lim_ops | 8.4: giữ đủ mọi hạn chế cũ, thêm nhãn đậm đầu gạch (đồng bộ với 8.5), bỏ giọng nhật ký ("chuyển sang dùng chung" → "cấu hình dùng chung"; "Các số đo này thuộc phiên bản trước khi bổ sung…" → "Tập kiểm thử 44 lượt chưa bao gồm câu trả lời cân bằng tồn do hệ thống dựng…; phần này được kiểm tra bằng kiểm thử đơn vị và qua kịch bản 7 bước trên dữ liệu trình diễn"). Cân bằng tồn nói đúng theo 7.6.10: đã chạy đầu – cuối với mô hình thật trên dữ liệu trình diễn, không chạy trên CI. "khoảng 30% số lượt" → "13–17 trong 44 lượt" (17/44 ≈ 39%, nên "khoảng 30%" đánh giá thấp mức lỗi). Tách P7823 thành hai gạch: kiểm chứng chức năng / kiểm chứng vận hành. | P6938, P6967, P7002, Bảng 7.10, Bảng 7.19 lần 6. |
| P7827–P7832 | 8.5: mỗi hướng theo "nền hiện có → việc bổ sung → cách kiểm chứng"; giữ đủ các hướng cũ; "huấn luyện lại … chính sách nhập hàng" → "huấn luyện lại mô hình rủi ro, hiệu chỉnh tham số và kiểm định lại dự báo, gợi ý, thời gian chờ hàng và chính sách nhập hàng". Thêm "bổ sung truy vết phân tán và thu thập log tập trung" vào hướng Vận hành và "bộ đo riêng cho câu hỏi cân bằng tồn" vào hướng Trợ lý AI (tương ứng với hạn chế đã nêu). | Brief mục 3. |
| N8_h6, N8_concl (mới, sau P7833) | 8.6 Kết luận chung, một đoạn. **Xem (d)1 – cần người điều phối chuyển ngắt section.** | |

## (b) Nội dung đã lược bỏ

- Abstract/Tóm tắt: danh sách tên service và hạ tầng (Auth, Inventory, Borrow, Analytics, AI; PostgreSQL/pgvector, Redis, RabbitMQ, Caddy, Docker Compose, React, Expo; Qwen/OpenRouter), "renders validated charts", "writes rebalancing diagnoses…". Vẫn còn ở 1.4.2 (P871–P879), Ch5, Ch6.
- 1.6.1: chi tiết dừng ứng dụng/giữ CSDL khi phát hành lỗi (còn ở 8.1 gạch "Yêu cầu phi chức năng và triển khai", Tóm tắt, 6.10); "video bằng chứng", "phiếu giao hàng được quản lý duyệt", "phiếu nhập chỉ cộng tồn khi ghi sổ" (còn ở 8.1, Ch3–Ch6); "6 loại hành động", "bản tin hằng đêm" (còn ở 8.1, Ch5); kiểm tra phạm vi kho ở từng service (còn ở Ch4, 8.3).
- Ch8: ngày CI 26/11/2026, "phiên bản ngày 27/11/2026", "đợt 05/10/2026" (giữ ở Ch7 theo ngoại lệ quy tắc 4). Các số F1 88,5% OCR không nhắc lại trong 8.1 (vẫn ở 7.6.8; Bảng 8.1 nhắc ISBN/NXB 100%, tên sách 50,0%).
- Nhận định "biểu đồ do backend dựng và kiểm tra", "câu trả lời chẩn đoán và so sánh phương án cân bằng tồn dựng từ dữ liệu phương án" ở P7813 cũ được rút gọn trong 8.1 ("dựng biểu đồ từ dữ liệu công cụ"; cơ chế dựng câu trả lời cân bằng tồn nêu ở 8.4 gạch Trợ lý AI).

## (c) Nội dung bổ sung

- Abstract/Tóm tắt: đoạn giới hạn; số 25 ISBN/96% và 18/18; câu OCR theo Q3; từ khóa OCR.
- Ch1: gạch giới hạn về thành phần AI thử nghiệm (N_ch1_lim); đoạn đóng góp ngắn cuối 1.7.1; đoạn kết chương; một câu kết quả trên dữ liệu thật ở P913.
- Ch8: đoạn mở chương; mục 8.2 với Bảng 8.1; mục 8.3; mục 8.6; ở 8.4 bổ sung các hạn chế đã có trong Ch7 nhưng chưa có ở 8.2 cũ: thời gian chờ hàng chưa kiểm định (P7081), 3 FR chưa đánh giá (P7792), 3 kịch bản tích hợp lỗi thời (Bảng 7.4), giao diện 20 ca và tải chưa chạy lại, job E2E chưa ổn định (P6454, P7807), hoạt động khi AI Service lỗi và cơ chế vận hành production chưa kiểm chứng (Bảng 7.27), lớp lập kế hoạch ngữ nghĩa chưa có bộ đo cho cân bằng tồn (P6938).

### Số liệu dùng trong Chương 8 và nguồn

| Số liệu | Nguồn (số gốc trong ids.txt) |
|---|---|
| 56 FR, 65 UC, 21 NFR | Ch3; P7792 (21 NFR) |
| 3.317 ca đạt, 0 không đạt, 160 bỏ qua | Bảng 7.2, P6386 |
| 35/35 luồng tích hợp trên CI | P6521 (mục 7.3) |
| 93/110 ca đầu – cuối, 17 bỏ qua | P6454 (mục 7.2) |
| 16 ca kiểm thử đơn vị VNPay | P7463 (mục 7.8) |
| 97 kiểm tra phân quyền backend | Bảng 7.3 |
| 30 bạn đọc tranh chấp hai cuốn → không bán vượt (ý, không ghi số trong 8.x mới) | Bảng 7.6 |
| 23,5 ms trung bình | Bảng 7.6 |
| 25/25 ISBN, 96% trường chính | Bảng 7.14, Bảng 7.26 FR-34 |
| 18/18 vs 12/18 xung đột | Bảng 7.15 |
| OCR 50 cuốn (67 cuốn bộ đánh giá), ISBN và NXB 100%, tên sách 50,0%, tên có số tập sai ở 60 lượt | P6899–P6902 (mục 7.6.8) |
| Rủi ro 94–95% trần AUC | Bảng 7.19, P7044 |
| Dự báo tương đương mô hình cơ sở | Bảng 7.20, P7081 |
| Ngân sách 24/24 lần chạy kiểm định | Bảng 7.22, P7129 |
| 12/12 cấu hình dữ liệu thật | Bảng 7.24, P7315 |
| NDCG@10 0,428 | Bảng 7.25 |
| 13–17/44 lượt có lỗi | Bảng 7.10 |
| 1.002/1.002 ô biểu đồ | Bảng 7.12 |
| Kịch bản cân bằng tồn 7 bước đạt; không chạy trên CI | Bảng 7.18, P7001, P7002 |
| 7/12 câu ở lần kiểm tra đầu | Bảng 7.16, P6938 |
| 41/56 FR (27 + 14), 12 một phần, 3 chưa đánh giá | P7792, P7807 |
| 13/21 NFR đạt, 1 đơn vị, 4 một phần, 3 chưa đánh giá | P7792 |
| 25 ISBN, 44 lượt, 108 lượt, 130 truy vấn | P7819 cũ; Bảng 7.9, 7.11, 7.13 |
| 13 trong 113 đầu sách có mô tả | P6830 |
| 217 ca Jest di động | Bảng 7.2 |
| Ngưỡng độ trễ p95 6 giây | P6710, Bảng 7.11 |
| 200 mẫu có nhãn | P6003, P7005 |

## (d) Vấn đề chưa xử lý / cần quyết định

1. **Ngắt section ở P7833 (bắt buộc xử lý).** P7833 (gạch "Mở rộng nghiệp vụ") mang `sectPr` kết thúc section Chương 8. Mục 8.6 (N8_h6, N8_concl) được chèn **sau** P7833 để giữ đúng thứ tự 8.5 → 8.6, nên nếu không xử lý thêm, 8.6 sẽ rơi vào đầu section Tài liệu tham khảo (sang trang mới, dính liền "TÀI LIỆU THAM KHẢO"). Đề nghị người điều phối chuyển `sectPr` từ `pPr` của P7833 sang `pPr` của N8_concl (hoặc sang một đoạn trống mới sau N8_concl) – cũng là việc của audit 61 ("tách ngắt section ra đoạn riêng"). Phương án dự phòng nếu không chuyển được: bỏ hai op cuối (N8_h6, N8_concl) và chèn chúng trước P7833 – khi đó gạch "Mở rộng nghiệp vụ" sẽ nằm dưới 8.6, không khuyến nghị.
2. **Đề nghị nội dung mới cho P7833** (không sửa vì cờ SECTION), cho đồng bộ khuôn ở 8.5: "**Mở rộng nghiệp vụ:** nền hiện có là danh mục sách in, quy trình kho theo vị trí và tích hợp VNPay ở môi trường sandbox. Việc bổ sung là hỗ trợ chuẩn biên mục MARC21 và Z39.50, tài liệu số, RFID cho kho và thanh toán VNPay ở môi trường thật. Cách kiểm chứng là trao đổi bản ghi với một hệ thống thư viện dùng MARC21 và chạy lại các ca thanh toán trên cổng VNPay thật." Nếu áp dụng, cần `replace` có xử lý giữ `sectPr` (set_text giữ `pPr` nên về kỹ thuật an toàn; brief cấm nên để người điều phối quyết định).
3. Mức "Hoàn thành" cho mục tiêu lưu thông và kho vận dựa trên tiêu chí nêu ở đoạn N8_h2p (luồng chính có minh chứng mức hệ thống); phần còn thiếu ghi ngay trong ô. Nếu chủ đề tài muốn chấm chặt hơn (mọi FR thuộc mục tiêu phải "Đạt"), hai dòng này chuyển thành "Hoàn thành một phần".
4. P913, N8_c2, Bảng 8.1 viết "12 cấu hình" cho 12 dòng của Bảng 7.24 (2 thư viện × 2 cách đặt số bản ban đầu × 3 mức ngân sách). Nếu tác tử Ch7 đổi tên gọi, cần thống nhất.

## (e) Đề nghị cho phạm vi khác

- Ch7 (P6352/7.1): khi đặt tên mốc so sánh của bộ kiểm chứng (phiên bản 3.2), nên dùng một tên trung tính (ví dụ "mốc tham chiếu") để Tóm tắt/1.6.2 có thể dẫn "so với mốc so sánh" thống nhất. Ở Tóm tắt/1.6.2 hiện chỉ viết "giảm từ 2 xuống 0".
- Ch7 P7820/7.10: "khoảng 30%" lỗi của trợ lý nếu còn ở Ch7 nên ghi theo số đếm 13–17/44.
- Ch3 mục 3.1: đổi tên "Khảo sát hiện trạng" → "Phân tích hiện trạng" (audit 46); P923 đã dùng cụm này.
- Ch2 2.9.1 (P~891 bản audit): cùng nhận định "Koha, Evergreen … kiến trúc nguyên khối" cần sửa giống P799.
- Mọi dẫn chiếu mục/bảng Ch7 trong Bảng 8.1, 8.3, 8.4, 1.4.3, 1.6.2 dùng số gốc (Bảng 7.2–7.27; mục 7.3, 7.4, 7.5, 7.6.8, 7.6.9, 7.6.10, 7.8, 7.9) – cần đánh số lại theo bảng ánh xạ Ch7.

## (f) Kết quả kiểm tra

- `python -I tools\sbdoc.py apply work\base\word\document.xml out\a1-front-ch1-ch8\ops.json out\a1-front-ch1-ch8\check.xml` → **applied 83 ok, 0 failed**.
- `dump` → `check.txt` (4.673 dòng); đã đọc lại Abstract, Tóm tắt, Chương 1, Chương 8 trong `check.txt`; thứ tự heading Ch8: 8.1 Kết quả đạt được → 8.2 Đánh giá tổng thể… (Bảng 8.1, T131 trong dump) → 8.3 Đóng góp chính → 8.4 Hạn chế → 8.5 Hướng phát triển → (P7833 SECTION) → 8.6 Kết luận chung.
- Grep trên phạm vi (Abstract, Tóm tắt, Ch1, Ch8 trong check.txt) các cụm: "trước đây", "phiên bản cũ/trước/hiện tại", "đã thay đổi", "đã loại bỏ", "đã bị loại bỏ", "đã gỡ", "không còn", "từ ngày", "từ bản cập nhật", "sau khi cập nhật", "lần sửa", "đã được khắc phục", "commit", mẫu ngày dd/mm/yyyy, "Copilot", "V2", "WAREHOUSE_MANAGER", "biến thể", "trợ lý phân tích", "vượt trội", "tối ưu nhất", "hoàn hảo", "đột phá", "chúng em" → **0 kết quả** trong phạm vi (các "chúng em" tìm thấy nằm ở Lời cảm ơn, ngoài phạm vi).
- Không sửa đoạn có cờ MATH/IMG/FIELD/LINK; không xóa/replace P7833.
