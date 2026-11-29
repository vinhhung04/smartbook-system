# Changelog – a4: Chương 5 (P5960–P6173) và Chương 6 (P6174–P6350)

Tệp thao tác: `ops.json` (46 ops, sinh bởi `build_ops.py`). Không có tài liệu tham khảo mới (không tạo `new_refs.json`).

## (a) Thay đổi quan trọng

| ID | Trước → sau (tóm tắt) | Lý do | Căn cứ |
|---|---|---|---|
| P5961 | "…lấy từ mã nguồn của phiên bản hiện tại" → mở chương bằng câu hỏi "AI được tích hợp thế nào để hỗ trợ ra quyết định và trích xuất thông tin sách mà vẫn kiểm soát được"; nêu khuôn quyết định → lý do → đánh đổi; hằng số "lấy từ mã nguồn của hệ thống được đánh giá ở Chương 7" | Giao việc mục 1; quy tắc 4, 6 | Brief |
| P5969, P5971 | Thêm một câu quyết định/đánh đổi: công thức thống kê không cần huấn luyện, độ chính xác tương đương mô hình cơ sở mạnh (7.7.3); thời gian chờ học từ dữ liệu chưa kiểm định vì thiếu đơn đặt hàng (7.7.3) | Khuôn quyết định → lý do → đánh đổi | P7081 (7.7.3) |
| P5973 | "mức phục vụ 95%" → "mức phục vụ theo chu kỳ 95%" | Quy tắc 7 | — |
| P5986–P5990 + N_ch5_budget (vấn đề 11) | Bỏ "phiên bản trước phân bổ tham lam…", "Từ ngày 18/10/2026", "(phiên bản dùng từ 18/10 đến 26/11/2026…)", "(phiên bản trước chỉ tính thời gian chờ hàng)", "được áp dụng từ phiên bản phát hành ngày 26/11/2026". Chỉ còn thuật toán hiện hành: câu dẫn (phân bổ theo giá trị cận biên) + ba bước (vị thế tồn kho; trần số lượng; cấp từng bản Poisson trên thời gian chờ + chu kỳ xem xét 7 ngày). Đoạn mới N_ch5_budget: ngân sách dư theo đơn giá tăng dần, dòng không đơn giá / số liệu không khớp không được cấp, kho ưu tiên, lý do chọn (một câu dẫn sang 7.7.4 – tám cách chi thực tế), đánh đổi (chu kỳ 7 ngày là giả định; có thể dồn ngân sách vào ít đầu sách). P5990: các phương án ở chế độ không ngân sách "đã được đánh giá nhưng không đạt tiêu chí đăng ký trước (mục 7.7.4), nên không được áp dụng" | Vấn đề 11; quy tắc 4 | `services/analytics-service/src/utils/budget-allocation.js:74-80` (REVIEW_PERIOD_DAYS = 7, protectionDemand), `:108-112` (giá trị = P(D > vị thế + số bản đã cấp)/đơn giá), `:132-141` (phần dư cấp theo đơn giá tăng dần); `controllers/analytics.controller.js:1089-1100`; P7408 (dồn 67/68 bản), P7409 (chu kỳ 7 ngày là giả định) |
| P5989 | Diễn đạt chính xác hơn: "Khi một dòng đã được cấp k bản, bản tiếp theo có giá trị bằng xác suất nhu cầu vượt vị thế cộng k, chia cho đơn giá" (bản gốc "bản thứ k … vị thế cộng k" lệch một chỉ số so với mã) | Sửa sai lệch nhỏ theo mã | `budget-allocation.js:108-112` (`poissonTail(lambda, position + given)`) |
| P5986 | Câu dẫn mô tả tiêu chí cận biên là "lượng nhu cầu được đáp ứng kỳ vọng trên mỗi đồng" | P(D > s) là phần nhu cầu kỳ vọng tăng thêm khi thêm một bản | `budget-allocation.js:82-99` (chú thích hàm `allocateMarginal`) |
| P6004 (heading 5.2.6) | "Trợ lý phân tích gọi công cụ" → "Trợ lý AI gọi công cụ" | Quy tắc 7 (không dùng "trợ lý phân tích"). Chỉ đổi chữ, không thêm/xóa heading | — |
| P6005 | "Trợ lý AI (Copilot)" → "Trợ lý AI (tên nội bộ Copilot)"; thêm câu quyết định/đánh đổi: công cụ chỉ đọc đi qua API bằng quyền người hỏi; đổi lại chỉ trả lời được câu hỏi công cụ bao phủ | Quy tắc 7; khuôn Ch5 | 5.1 nguyên tắc thứ hai |
| P6006 | "Bảng 5.3 Các công cụ của trợ lý phân tích" → "Bảng 5.3 Các công cụ phân tích gốc của Trợ lý AI" | Giao việc mục 3 | — |
| P6056 | "riêng giá trị của mỗi bản vẫn tính theo nhu cầu trong thời gian chờ hàng, chưa cộng chu kỳ xem xét 7 ngày" → "được tính theo nhu cầu trong thời gian chờ hàng, cùng cơ sở với mức bảo vệ dùng để xác định dòng thiếu, và không cộng chu kỳ xem xét 7 ngày như ở chế độ ngân sách của đề xuất nhập hàng". Mã không ghi lý do tường minh, nên chỉ nêu như đặc điểm thiết kế, kèm quan hệ nhất quán với định nghĩa dòng thiếu (sự thật trong mã), không tuyên bố đó là lý do | Giao việc mục 3 | `services/analytics-service/src/controllers/rebalancing.controller.js:398` (`lambda: max(lead_time_demand, avg_daily_demand × lead_time_days)`); `utils/rebalancing.js:1-12` (dòng thiếu so với lead_time_demand + safety_stock), `:182-186` |
| P6057 | "mức đáp ứng" → "mức đáp ứng số thiếu"; thêm "khác mức đáp ứng nhu cầu dùng khi đánh giá phân bổ ngân sách" | Quy tắc 7 | — |
| P6059 | Bỏ "được bật mặc định từ ngày 13/11/2026, sau khi đạt các tiêu chí A1–A8 trên hai tập kiểm tra cố định" → "được bật mặc định vì đã đạt các tiêu chí A1–A8 (mục 7.6.4)"; thêm quyết định/đánh đổi của bộ lập kế hoạch luật (tái lập được, không tốn lượt gọi; đổi lại khó bao phủ cách nói mới → có lớp ngữ nghĩa); "mục kiểm chứng câu trả lời" → "mục 5.2.7" | Vấn đề 12; giao việc mục 3 | P6756 (7.6.4), P6938 (7.6.10: luật chỉ đúng 7/12 câu với cách nói mới) |
| P6063–P6066 + N_ch5_ver4b, N_ch5_ver5 (vấn đề 12) | Hợp nhất thành một quy trình kiểm chứng năm bước: (1) lớp tất định luôn bật; (2) lớp trích nhận định bằng mô hình tắt mặc định (giữ 7,0–8,3 giây, ngưỡng 6 giây, cờ); (3) số tiền rút gọn (giữ ví dụ 23,96 triệu, sai số một đơn vị chữ số cuối, lý do làm tròn/cắt bớt); (4) cân bằng tồn: câu chẩn đoán/so sánh do backend dựng; câu do mô hình viết được kiểm từng dòng điều chuyển, tổng theo kho nguồn, tiền lệch ≤ 1.000 đồng, viết lại một lần rồi thay/lược; "phạm vi một cuốn sách do bộ lập kế hoạch xác định; mô hình không chọn sách"; (5) `safe_to_act` + câu mức kiểm chứng: (1)(2) đo ở 7.6.3; (3) kiểm thử đơn vị; (4) kiểm thử đơn vị + kịch bản đầu – cuối 7.6.10; Bảng 7.9, 7.10 đo trước khi có (3)(4). Bỏ "Từ bản cập nhật ngày 26/11/2026", "Cũng từ bản cập nhật…", "(bổ sung trong cùng ngày…)", "mô hình không còn tham số chọn sách", "kết quả … thuộc phiên bản trước", "như trước" | Vấn đề 12; quy tắc 4 | P6661–P6710 (7.6.3), P6939, P6967–P7001 (7.6.10: 41 ca AI Service kiểm tra từng dòng điều chuyển, tổng theo kho nguồn; kịch bản 7 bước 27/11 tại P5) |
| P6165, P6169, xóa P6170 (vấn đề 52) | 5.5 chỉ trình bày bộ gợi ý đang dùng: P6165 mô tả hai bước (sinh ứng viên, xếp hạng tám đặc trưng, trọng số chọn bằng tìm kiếm tọa độ trên tập kiểm định theo thời gian), quyết định/đánh đổi, rồi dẫn công thức (5.5) là "điểm cơ sở, cũng là mô hình so sánh V1 ở Chương 7". P6169 gộp phần còn lại của P6170. Bỏ "Phiên bản đầu (V1)…", "từ ngày 30/09/2026 hệ thống chuyển sang…", biến RECOMMENDATION_MODEL | Vấn đề 52; quy tắc 4 | `services/ai-service/recommendation_v2.py:60-61` (40 ứng viên/nguồn, 60 ngày), `recommendation_v2_weights.json` (trọng số) |
| P6169 | Sửa sai lệch: ở V2, thành phần chất lượng co về μ = trung bình mọi đánh giá trong dữ liệu (3,0 khi chưa có đánh giá), không phải hằng 3,0; m = 5 giữ nguyên. Sách loại khỏi gợi ý bổ sung "đang đặt giữ" | Đối chiếu mã | `recommendation_v2.py:59` (quality_prior_count 5), `:309` (global_mean, mặc định 3.0), `:437-438`; `:350-376` (RESERVATION đang giữ vào tập `seen`) |
| P6165, P6167 (đợt sửa bổ sung theo yêu cầu người điều phối) | V2: "tương đồng ngữ nghĩa"/"ngữ nghĩa" → "tương đồng nội dung", định nghĩa là cosine giữa vector TF-IDF của sách (nhan đề, tác giả, thể loại, mô tả, tóm tắt tiếng Việt) và trọng tâm hồ sơ đọc (tổng có trọng số vector TF-IDF của các cuốn bạn đọc đã mượn, yêu thích hoặc đánh giá cao), áp dụng cho cả bước sinh ứng viên và đặc trưng xếp hạng; ghi rõ không dùng vector nhúng. V1 (P6167, sem trong (5.5)): xác nhận là vector nhúng – cosine giữa vector nhúng của sách trong pgvector và vector nhúng văn bản hồ sơ (cùng năm trường của các cuốn được thích), bằng 0 khi dịch vụ nhúng không khả dụng | Sửa sai lệch theo mã | V2: `services/ai-service/recommendation_v2.py:195-219` (book_text, tfidf_vectors), `:396-401` (centroid), `:444` (semantic = tích vô hướng TF-IDF chuẩn hóa), `:466-471` (nguồn SEMANTIC của bước sinh ứng viên dùng cùng đặc trưng). V1: `recommendation.py:109-137` (văn bản hồ sơ từ sách được thích), `:203-219` (điểm semantic từ book_index.semantic_scores, [] khi không có embedding), `book_index.py:44-69` (embed_text + search_semantic trên vector store) |
| P6173 + N_ch5_end | Kết chương 5 theo khuôn: thêm phân bổ cận biên, quy trình kiểm chứng năm bước, xác minh ảnh đóng gói; đoạn mới nêu giới hạn còn giữ (Semantic Claims tắt vì độ trễ; chi phí điều chuyển chưa biết; ngưỡng rủi ro chọn trên tập kiểm tra; chu kỳ 7 ngày/trọng số gợi ý chọn trên dữ liệu tổng hợp hoặc giả định; ảnh đóng gói chỉ cảnh báo) và chỉ sang Chương 6, 7 | Quy tắc 6 | Các mục 5.2.3, 5.2.5, 5.2.6, 5.2.7, 5.3.9, 5.5 |
| P6175 (vấn đề 19) | Mở chương 6 nêu hai môi trường (Docker Compose trên máy cá nhân; VPS production sau Caddy với HTTPS), CI/CD, sao lưu, xử lý khi phát hành lỗi, phát hành di động; giới hạn diễn giải (mức kiểm thử ở Ch7) | Vấn đề 19 | 6.8–6.10 |
| P6209 | "mã nguồn hiện tại" → "mã nguồn của hệ thống" | Quy tắc 4 | — |
| T101.r8 (Bảng 6.2, ô Ghi chú) | "không còn trace và log tập trung" → "áp dụng cho chỉ số (metric), chưa có truy vết phân tán và log tập trung" | Vấn đề 13 | — |
| P6249 | Bỏ "đếm ngày 27/11/2026" (giữ cách đếm và các con số) | Quy tắc 4 | — |
| P6260 (6.4.3) | "ở phiên bản hiện tại chưa có service nào ghi vào bảng này" → mô tả thiết kế: bảng inbox có ràng buộc duy nhất; phía nhận duy nhất là gateway chỉ đẩy thông báo nên chưa cần ghi; bảng dành cho service nghiệp vụ nhận sự kiện và thay đổi dữ liệu | Vấn đề 51 | — |
| P6312 (6.6, vấn đề 13) | Viết lại không lịch sử: OpenTelemetry chế độ chỉ số → Prometheus; Grafana 5 bảng điều khiển, 37 luật; cảnh báo qua webhook tới Monitoring Service; healthcheck container, /ready, kịch bản kiểm tra sức khỏe 5 phút; log JSON Docker xoay vòng; câu giới hạn "truy vết phân tán và thu thập log tập trung chưa được áp dụng vì cấu hình quan sát được giữ gọn cho việc vận hành trên một máy chủ; đây là một hạn chế được nêu ở Chương 8". Bỏ "Từ ngày 16/10/2026…", "không còn SDK truy vết", "Tempo, Loki và Promtail đã bị loại bỏ" | Vấn đề 13; quy tắc 4 | Lý do lấy từ câu gốc P6312 ("rút gọn cho phù hợp với việc vận hành trên một máy chủ") |
| P6316 | Bỏ "Ở phiên bản ngày 26/11/2026,"; "Kết quả chạy lại toàn bộ…" → "Kết quả chạy bộ kiểm thử…"; giữ bảy nhóm việc/10 job | Vấn đề 51 | — |
| P6317 | Bỏ "Từ ngày 29/10/2026, dự án có thêm…"; giữ deploy-production.yml và các job test/build/deploy; "deploy.sh" → "kịch bản triển khai (mục 6.10.2)"; "mobile-release.yml" → "quy trình phát hành ứng dụng di động (mục 6.10.4)"; "đúng commit phát hành/vừa triển khai" → "đúng phiên bản mã nguồn được phát hành / phiên bản vừa triển khai" | Vấn đề 51, 53 | — |
| T103.r5 (Bảng 6.4, vấn đề 20) | "Node.js 20 và Python 3.10 trong container (môi trường đánh giá ngày 05/10/2026)" → "trong container dùng phiên bản theo Bảng 6.2 (Node.js 24, Python 3.12), riêng đợt đánh giá ngày 05/10/2026 chạy trên image dùng Node.js 20 và Python 3.10" | Vấn đề 20 – giải thích hai mốc; không tách cột vì không có căn cứ đủ chi tiết cho đợt 26–28/11 | Bảng 6.2; P7882 (Phụ lục A: image dùng Node.js 24.16.0, Python 3.12.16) |
| P6339 (vấn đề 53) | Bỏ /opt/smartbook, deploy/scripts/dc, state/release.env → "thư mục riêng trên máy chủ", "kịch bản bao nạp bí mật từ tệp môi trường và phiên bản đang chạy từ tệp trạng thái phát hành". "hoạt động từ ngày 29/10/2026" → "được đưa vào vận hành ngày 29/10/2026" (giữ một lần như thông tin triển khai) | Vấn đề 53; quy tắc 4 | — |
| P6341 + N_ch6_fail (vấn đề 53) | Tách thành hai đoạn: (1) trình tự triển khai (kiểm tra image theo commit SHA/digest, dừng service ghi, sao lưu predeploy, migration bằng tài khoản sở hữu lược đồ, compose up --wait, kiểm tra /ready và trang web; Monitoring khởi động ngoài cổng phát hành); (2) xử lý khi lỗi (dừng ứng dụng, giữ CSDL, sửa xuôi; chạy lại image cũ chỉ khi có bằng chứng tương thích QA; rollback thủ công không quay lui lược đồ; expand – contract) + câu quyết định/đánh đổi. Bỏ tên tệp deploy.sh, backup.sh, rollback.sh, state/release.env, state/releases.log, tên biến MONITORING_DB_PASSWORD/MONITORING_INGEST_TOKEN (thay bằng mô tả) | Vấn đề 53 | — |
| P6345 | Bỏ tên tệp backup.sh, verify-backup.sh, restore.sh, healthcheck.sh → "kịch bản sao lưu/kiểm tra bản sao lưu/khôi phục/kiểm tra sức khỏe"; "SHA256SUMS" → "tệp tổng kiểm SHA256"; "trạng thái hiện tại" → "trạng thái hiện có"; tách câu | Vấn đề 53 | — |
| P6347 | "Đến ngày 29/10/2026, bản APK preview đầu tiên (phiên bản 1.0.0) đã được build…" → "Bản APK preview 1.0.0 đã được build và kiểm tra tĩnh…" (trạng thái, không ngày) | Giao việc mục 7 | — |
| P6350 | Kết chương 6: thêm giới hạn còn giữ (VPS đơn, sao lưu ngoài VPS chưa xác nhận, chưa có truy vết phân tán/log tập trung, di động chưa kiểm chứng trên điện thoại thật, VNPay sandbox) trước câu chỉ sang Chương 7 | Quy tắc 6 | P7824, P7825 |

## (b) Nội dung đã lược bỏ và nơi còn giữ

- Thuật toán phân bổ tham lam cũ (P5986): còn ở 7.7.4 dưới dạng tám cách chi ngân sách thực tế (cách tham lam không phải mốc so sánh của Bảng 7.21); nếu Ch2 (2.4.5) cần nhắc thì thuộc phạm vi khác.
- Các mốc ngày 18/10, 26/11, 13/11, 30/09, 16/10, 29/10 (trừ một lần ở 6.10.1): mốc đánh giá tương ứng còn ở Chương 7 (7.6.4 ngày 13/11; 7.7.4 ngày 26/11).
- "(phiên bản trước chỉ tính thời gian chờ hàng)", "phiên bản dùng từ 18/10 đến 26/11/2026 áp số lượng tối thiểu…": lịch sử phiên bản, không có kết quả nghiên cứu riêng.
- "Tempo, Loki và Promtail đã bị loại bỏ", "không còn SDK truy vết": thay bằng câu giới hạn hiện trạng.
- "(bổ sung trong cùng ngày, …)": giữ lý do kỹ thuật (mô hình khi làm tròn, khi cắt bớt) dưới dạng câu giải thích.
- "kết quả ở Bảng 7.9 và Bảng 7.10 thuộc phiên bản trước": thay bằng câu trung tính "được thực hiện trước khi có bước (3) và (4)".
- Biến RECOMMENDATION_MODEL=v2: bỏ (giao việc cho phép).
- Tên tệp/đường dẫn máy chủ ở 6.8, 6.10: chi tiết vận hành nên nằm ở Phụ lục A (xem mục e).

## (c) Nội dung bổ sung

- **Heading mới 5.3.9 "Xác minh ảnh đóng gói bằng mô hình thị giác"** (N_ch5_pack_h, like P6156) + ba đoạn (N_ch5_pack_1..3), chèn sau P6159, ngay trước heading 2 "Truy xuất lai…". Nội dung và căn cứ:
  - Mục tiêu, ảnh tùy chọn, video bắt buộc: FR-40 (P1372), UC27 (P2758, P2777, P2779), Hình 3.20.
  - Lưu PENDING và chạy nền: `services/inventory-service/src/controllers/packing.controller.js:397-403` (`setImmediate`), `:412-437` (`runPackingPhotoVerification`, đẩy sự kiện `packing:evidence_verified` tới phòng `warehouse:<id>`).
  - Prompt đếm sách/đọc nhan đề, JSON, Pydantic, mã 502, thời gian chờ 15 giây: `services/ai-service/main.py:516-566`; kiểm tra/chuẩn hóa ảnh dùng chung `main.py:482-485`.
  - Quy tắc đếm (≤ 3 khớp đúng, > 3 lệch tối đa 1, đếm 0 là không khớp): `services/inventory-service/src/services/packing-evidence-ai.service.js:3-7`.
  - Chuẩn hóa nhan đề (bỏ dấu, đ→d, chữ thường, chỉ chữ số), so theo quan hệ chứa nhau, bỏ nhan đề < 3 ký tự, chỉ phát hiện nhan đề lạ: `packing-evidence-ai.service.js:9-27`, `:79`.
  - UNAVAILABLE thay vì lỗi, 20 giây phía gọi: `packing-evidence-ai.service.js:51-55`, `:65`, `:69-72`, `:92-95`.
  - Hoàn tất đóng gói không xét kết quả AI: `packing.controller.js:551` ("AI content verification … is intentionally NOT checked here"), `:535-560`.
  - Lý do không chặn: suy từ chú thích mã `packing-evidence-ai.service.js:3-4` (đếm sách xếp chồng trong một ảnh "fuzzy") và `:52-54` ("a failed AI call must not block the packing flow").
  - Mức kiểm chứng: `services/ai-service/test_vision_endpoints.py`, `services/inventory-service/test/packing-evidence-ai.test.js`; Bảng 7.26 hàng FR-40 (P7641: "Đạt (đơn vị)").
  - Không có ngưỡng nào được bịa; không có số đo định lượng nên ghi rõ "chưa được đánh giá định lượng".
- Câu quyết định → lý do → đánh đổi ở 5.2.1, 5.2.2, 5.2.3, 5.2.6 (hai chỗ), 5.3.9, 5.5, 6.10.2 – đều dựa trên số liệu/nhận định đã có ở Chương 7 hoặc chú thích mã.
- Đoạn giới hạn ở kết Chương 5 và câu giới hạn ở kết Chương 6.

## (d) Vấn đề chưa xử lý được / cần chủ đề tài quyết định

Đã được người điều phối quyết định: giữ một lần "được đưa vào vận hành ngày 29/10/2026" (mục 1); giữ "commit SHA" với nghĩa nhãn image (mục 2); giữ cách nói gốc về 7,0–8,3 giây ở mỗi chương (mục 3).


1. **Ngày 29/10/2026** được giữ một lần ở 6.10.1 ("được đưa vào vận hành ngày 29/10/2026") như thông tin triển khai thực tế. Nếu muốn bỏ hẳn mốc ngày khỏi Ch6 thì xóa cụm này.
2. **"commit SHA"** còn 3 lần (Bảng 6.2 ô Triển khai – không sửa; 6.8 nhãn image; 6.10.2 kiểm tra image) với nghĩa kỹ thuật (nhãn image theo mã băm phiên bản), không phải giọng nhật ký. Nếu cần loại triệt để, có thể thay bằng "mã phiên bản mã nguồn (SHA)".
3. Độ trễ của Semantic Claims: 5.2.7 viết "làm tăng độ trễ p95 thêm 7,0–8,3 giây", còn 7.6.3 (P6710) viết "độ trễ trích nhận định p95 7,0–8,3 giây". Giữ nguyên câu gốc của Ch5; cần thống nhất một cách nói (đề nghị theo 7.6.3).
4. Đã xử lý (đặc trưng tương đồng nội dung của V2 là TF-IDF; sem của V1 là vector nhúng) – xem mục (a).
5. 6.10.1–6.10.2: tên biến MONITORING_DB_PASSWORD/MONITORING_INGEST_TOKEN được thay bằng mô tả; nếu hội đồng cần tra cứu vận hành, nên có ở Phụ lục A.
6. Ch6 vẫn còn tên tệp ngoài phạm vi giao việc rõ ràng: `reindex_embeddings.py` (6.3.3, P6251), `vnpay.service.js`, `vnpay-payment.controller.js`, `vnpay-webhook.controller.js` (6.7, P6314). Không sửa để giữ thay đổi tối thiểu; có thể rút gọn nếu muốn theo A.3 ("không đường dẫn tệp").
7. Bảng 5.5 (vai trò được phép của hành động AI có LIBRARIAN, CUSTOMER, WAREHOUSE_STAFF) so với UC50 – vấn đề 29 – không thuộc giao việc của đợt này, chưa đối chiếu.

## (e) Đề nghị cho phạm vi khác

- Ch7, heading 7.6.3 P6660 "Kiểm chứng câu trả lời của Copilot" → "Kiểm chứng câu trả lời của Trợ lý AI" (quy tắc 7).
- Ch3, heading P4484 "Trợ lý phân tích gọi công cụ" → "Trợ lý AI gọi công cụ"; P4485 "Trợ lý AI (Copilot)" → "Trợ lý AI". Ch4, P4798 "Trợ lý phân tích chỉ mở cho…" → "Trợ lý AI chỉ mở cho…".
- Ch7, Bảng 7.26 hàng FR-40 (P7641): có thể dẫn chiếu thêm "mục 5.3.9" (mục mới).
- Ch7, P7001: "từ ngày 26/11/2026 dựng trực tiếp câu chẩn đoán…(mục 5.2)" → dẫn chiếu "mục 5.2.7, bước (4)".
- Ch7, P6907/P6966: "mức đáp ứng ở đây là tỷ lệ số thiếu được bù (mục 5.2)" → dùng thuật ngữ "mức đáp ứng số thiếu" và dẫn "mục 5.2.6".
- Ch1 P887 ("hệ thống không còn truy vết phân tán…"), P913 ("phân bổ ngân sách cận biên phiên bản hiện tại") – còn giọng lịch sử, thuộc phạm vi Ch1.
- Phụ lục A: nơi phù hợp cho đường dẫn máy chủ (/opt/smartbook, deploy/scripts/dc, state/release.env) và tên các kịch bản deploy.sh, backup.sh, verify-backup.sh, restore.sh, rollback.sh, healthcheck.sh đã rút khỏi Ch6 (nếu Phụ lục A chưa có).
- Mục lục sẽ có thêm 5.3.9; Word sinh lại.

## (f) Kết quả kiểm tra

- `python -I tools\sbdoc.py apply work\base\word\document.xml out\a4-ch5-ch6\ops.json out\a4-ch5-ch6\check.xml` → **applied 46 ok, 0 failed** (chạy lại sau đợt sửa bổ sung 5.5).
- `dump` → `check.txt` (4650 dòng). Đọc lại Ch5 và Ch6 từ đầu đến cuối; thứ tự đoạn đúng (5.2.3 ba bước + đoạn ngân sách dư; 5.2.7 năm bước; 5.3.9 nằm sau 5.3.8 và trước heading 2 "Truy xuất lai…"; heading mới có style heading 3; ô bảng T101.r8, T103.r5 đã đổi).
- Grep trên phần Ch5–Ch6 của `check.txt` các cụm: "phiên bản hiện tại", "từ ngày", "loại bỏ", "trước đây", "phiên bản trước", "phiên bản cũ", "không còn", "từ bản cập nhật", "sau khi cập nhật", "lần sửa", "khắc phục", "đã gỡ", "đã thay đổi", "trợ lý phân tích", "Copilot", "commit", "/opt", "state/", "scripts/dc", ".sh", "như trước":
  - 0 lần: "phiên bản hiện tại", "từ ngày", "đã bị loại bỏ"/"đã loại bỏ", "trước đây", "phiên bản trước/cũ", "từ bản cập nhật", "khắc phục", "đã gỡ", "trợ lý phân tích", "/opt", "state/", "scripts/dc", ".sh", "như trước".
  - Còn lại với nghĩa nghiệp vụ, không phải lịch sử: "không còn bản nào làm tăng mức đáp ứng" (5.2.3), "Mức nhu cầu hiện tại" (5.2.1), "được loại bỏ ký tự phân cách" (5.3.1), "câu trả lời vẽ biểu đồ bằng ký tự bị loại bỏ" (5.2.8, không sửa).
  - "Copilot": 1 lần ở 5.2.6 ("tên nội bộ Copilot") + tên cờ COPILOT_SEMANTIC_* (tên biến cấu hình).
  - "commit SHA": 3 lần, nghĩa kỹ thuật (xem d.2).
- Không có số liệu mới ngoài các giá trị lấy từ mã (ghi căn cứ ở mục a, c): 15 giây/20 giây (thời gian chờ xác minh ảnh), ngưỡng 3 ký tự nhan đề, m = 5 và μ của V2.
