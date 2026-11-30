# Changelog – Chương 7 (P6351–P7807), tác tử a5-ch7

Ops: 118 thao tác, `applied 118 ok, 0 failed`. Bộ sinh ops: `$S\a5tmp\gen.py` (đọc nguyên văn từ ids.txt, thay cụm từ có assert). Kiểm tra số liệu: `$S\a5tmp\numcheck.py`.

## Cấu trúc mới (heading Word tự đánh số)

| Mới | Nội dung | Nguồn gốc |
|---|---|---|
| Mở chương | 4 câu hỏi đánh giá, "nhiều đợt đánh giá" | P6352 viết lại |
| 7.1 Phương pháp, môi trường và phiên bản tham chiếu | 5 mức đánh giá; môi trường (05/10 Node 20/Python 3.10; CI 26/11 Node 24/Python 3.12); Bảng 7.1 có nhánh; đoạn nguồn kết quả + **Bảng 7.N1**; quy ước ghi nhận + định nghĩa 4 mức | P6383, P6384, P6353–T104 (chuyển từ đầu chương), định nghĩa từ P7465 |
| 7.2 Bộ dữ liệu đánh giá (mới) | Đoạn dẫn + **Bảng 7.N2** + P7005 (chuyển từ 7.7.1) | heading P7003, P7004 bị xóa |
| 7.3 Tiêu chí và chỉ số (mới) | 1 đoạn + 6 gạch đầu dòng định nghĩa chỉ số | mới |
| 7.4 Kết quả kiểm thử chức năng (mới) | 7.4.1 đơn vị + CI; 7.4.2 tích hợp; 7.4.3 giao diện (thêm kết quả E2E 110 ca tại P4); 7.4.4 tải; 7.4.5 VNPay | 7.2, 7.3, 7.4, 7.5, 7.8 gốc (heading cấp 2 hạ cấp 3: chèn heading mới, xóa heading cũ) |
| 7.5 Kết quả đánh giá AI hỗ trợ ra quyết định | 7.5.1 Mốc tham chiếu của Trợ lý AI (gộp 7.6.1 + 7.6.2); 7.5.2 kiểm chứng; 7.5.3 bộ lập kế hoạch; 7.5.4 trực quan hóa; 7.5.5 truy xuất lai; 7.5.6 cân bằng tồn; 7.5.7–7.5.11 rủi ro, dự báo, ngân sách, gợi ý, dữ liệu thật | P6615 đổi tên; 7.6.x, 7.7.x |
| 7.6 Kết quả đánh giá AI trích xuất thông tin sách (mới) | 7.6.1 Tra cứu ISBN và hợp nhất bằng chứng; 7.6.2 OCR (giữ nguyên mọi số); 7.6.3 ảnh bìa | khối P6833–P6905 chuyển xuống sau P7461 |
| 7.7 Mức đáp ứng yêu cầu | Bảng 7.26, 7.27 | 7.9 gốc |
| 7.8 Thảo luận | Ưu điểm; Hạn chế; **Bài học từ quá trình đánh giá** | 7.10 gốc |
| 7.9 Kết luận chương | viết lại | 7.11 gốc |

Vị trí truy xuất lai: đặt **cuối nhóm Trợ lý AI trong 7.5 (7.5.5)**, không đặt ở 7.6, vì FR-50 thuộc Bảng 3.6 (phân hệ hỗ trợ ra quyết định) và truy xuất lai là lớp bằng chứng của chatbot/trợ lý, không trích xuất metadata sách. Đặt ngay sau trực quan hóa (thay vì cuối hẳn 7.5) để giữ nhóm hội thoại liền nhau.

## (a) Thay đổi quan trọng

- **P0-1 Bảng 7.1 (T104)**: cột "Commit" → "Commit (nhánh)": 5f6587a (nhánh khoa), b8f11636 (nhánh main, triển khai production), 2c88012/a798b7d/b81a75f (nhánh hungg), fbb720b4 (nhánh khoa). Căn cứ: brief Q1 + `git branch -a --contains` (5f6587a, fbb720b4 chỉ trên origin/khoa; b8f1163 trên origin/main, origin/production). Câu dẫn P6353 sửa tương ứng (bỏ "P1–P5 thuộc nhánh hungg"). Giữ nguyên SHA 8 ký tự `b8f11636` như bản gốc.
- **Bảng 7.1 nhận lịch sử CI (Q4)**: số ca của lượt P1 (3.274/3.434, 160 bỏ qua), P3 (lượt 45816630374: 3.311 đạt, 160 bỏ qua; E2E 93/110), P2 (main 9/10 job, production 10/10), P4 (lượt 45849116018) được chuyển vào cột Nội dung; văn xuôi P6386, P6454, P6521 không còn số lượt CI.
- **P6352** viết lại: 4 câu hỏi đánh giá, "nhiều đợt đánh giá", bỏ "ba đợt" và câu liệt kê thiếu dấu phẩy (audit 9).
- **P6384 + đoạn môi trường mới**: bỏ "đợt thứ nhất/thứ hai/thứ ba" (audit 10); nêu môi trường 05/10 (Bảng 6.4; Node.js 20, Python 3.10 – lấy từ Bảng 6.4) và CI 26/11 (GitHub Actions, ubuntu-latest, Node.js 24, Python 3.12 – căn cứ `git show a798b7d:.github/workflows/ci.yml`: `NODE_VERSION: 24.16.0`, `python-version: '3.12.16'`) (audit 20).
- **Bảng 7.N1 (mới, 4 cột, mẫu T104)**: 15 dòng đợt đánh giá, chỉ dùng ngày có trong ids.txt (tháng 9/2026, 30/09, 05/10, 15/10, 17–19/10, 23/10, 26/10, 06/11, 13/11, 15/11, 16/11, 20/11, 26/11, 27/11, 27–28/11).
- **Quy ước ghi nhận (2 đoạn mới ở 7.1)**: định nghĩa 4 mức Đạt / Đạt (đơn vị) / Một phần / Chưa đánh giá chuyển từ P7465 lên; P7465 dẫn chiếu "mục 7.1".
- **Bảng 7.N2 (mới, 4 cột, mẫu T106)**: 14 bộ dữ liệu, mọi số lấy nguyên từ các mục kết quả (113 đầu sách/13 có mô tả – P6830; 114 ấn bản – P7046; 33.866 tương tác – P7411; v.v.).
- **7.3 Tiêu chí và chỉ số**: định nghĩa HR@k, Recall@k, MRR, NDCG@k, Coverage@k, Cá nhân hóa@k đối chiếu với `services/ai-service/eval/recsys_protocol.py` (cá nhân hóa = 1 − Jaccard trung bình theo cặp; coverage = tỷ lệ đầu sách được gợi ý); WAPE đối chiếu `services/analytics-service/src/utils/forecast.js` (tổng sai số tuyệt đối / tổng nhu cầu thật). Dùng đúng thuật ngữ "mức đáp ứng nhu cầu" và "mức đáp ứng số thiếu" (quy tắc 7).
- **P6454 tách đôi**: phần job CI ở lại 7.4.1; phần E2E 110 ca (93 đạt, 17 bỏ qua, chi tiết 9/4/2/1/1, camera giả lập, 375 px) thành đoạn mới ở 7.4.3, kèm đoạn "job đầu – cuối chưa ổn định qua các lượt" (giữ hạn chế). Nhờ vậy dẫn chiếu "17 ca bỏ qua ở mục 7.4" ở P7002 trở nên đúng (trước đây trỏ sai mục).
- **P6518, P6595, P6873 ("Ghi chú phiên bản")**: viết lại không nhãn "Ghi chú phiên bản". P6518 gốc nói ba kịch bản Mua hàng, Cổng NCC, Phân tích "chưa được chạy lại", mâu thuẫn với Bảng 7.4 (cả ba Đạt trên CI tại P4) → sửa theo Bảng 7.4.
- **P6520** rút gọn nhưng giữ mọi số (10 lần/15 phút, 97/13/15, 42–65 ms, 1,7 giây, 401/403, 8 kiểm tra).
- **Caption P6522**: "…trên phiên bản hiện tại" → "…tại phiên bản P4 và P5". T107.r3, r6, r13, r14 bỏ giọng lịch sử ("không còn đúng", "sau khi bỏ", "nay", "kịch bản cũ"), giữ số 85/86, 21, 10, 0,998, 400.
- **P0-5 (P7463)**: "nằm trong 154 ca đạt của Borrow Service" → "nằm trong các ca đạt của Borrow Service ở Bảng 7.2"; thêm câu 4 ca VNPay sandbox nằm trong nhóm bỏ qua của E2E tại P4 (từ P6454).
- **Trợ lý AI thay Copilot**: P6617, P6634 (gộp thành "Mốc tham chiếu của Trợ lý AI", ghi rõ là mốc trước các phiên bản 3.x), heading P6660 "Kiểm chứng câu trả lời của Trợ lý AI" (khớp ghi chú điều phối), P6661 "Phiên bản 3.3 của Trợ lý AI". Không còn chữ "Copilot" trong Chương 7.
- **Giọng nhật ký**: P6710 ("đã được sửa sau đó"), P6787 ("danh mục hiện tại"), P6832 ("không còn"), P7001 ("Trước đó… Các lỗi được sửa… từ ngày 26/11") → "Cách xử lý là… (phiên bản P4 ngày 26/11/2026); kết quả Bảng 7.18 đo sau các thay đổi này", P7046 ("thay cho bảng của phiên bản trước"), P7081, P7411 ("V1 trước đây"), P7460 ("production đã được sửa"), P7461, P6875/P6896 ("quy tắc cũ" → "quy tắc chọn nguồn tin cậy nhất (mốc so sánh)").
- **Thuật ngữ đại lượng**: P6939, P6966 dùng "mức đáp ứng số thiếu"; P7126 dùng "mức đáp ứng nhu cầu".
- **Bảng 7.26 (T129)**: r7, r44, r60 và Bảng 7.27 r5, r12: "Chưa có kiểm thử tự động". FR-43 (r51) đổi tên theo Q5: "Thời gian chờ hàng, phân bổ ngân sách và cân bằng tồn giữa các kho"; minh chứng ghi rõ dữ liệu tổng hợp / dữ liệu mượn thật (12 dòng, Bảng 7.24) / dữ liệu trình diễn. FR-42 (r50): "hiện thực đúng; sai số tương đương các mô hình cơ sở trên dữ liệu tổng hợp" + kết quả dữ liệu thật (DDC, dư 29–32%) – **giữ mức Đạt**. FR-45 (r53): thêm "chưa kiểm định trên dữ liệu thật vì không có ngày đến hạn trả (mục 7.7.6)" – giữ Đạt. FR-40 (r46): thêm "giải pháp ở mục 5.3.9" theo ghi chú điều phối (mục mới của tác tử Ch5).
- **Sửa dẫn chiếu sai trong Bảng 7.26**: FR-46 gốc dẫn "Bảng 7.3, 7.5, 7.6, 7.8" (7.5 là giao diện, 7.6 là tải – không liên quan trợ lý) → "Bảng 7.3 (8 kiểm tra), Bảng 7.7, 7.8 (mốc), Bảng 7.10 (13–17/44)". FR-47 gốc "Bảng 7.9, 7.8: không chặn oan…" → "Bảng 7.9, 7.10" (số chặn oan nằm ở Bảng 7.10).
- **Bảng 7.27 (T130)**: NFR-AI-01 ghi rõ "đánh giá mốc, phiên bản trước 3.x" và thêm 1002/1002 ô biểu đồ khớp (Bảng 7.12) – giữ Một phần. r14 bỏ "hai đợt". r20 "Mục 7.6, 7.7" (mục 7.6 gốc bị tách đôi) → "Mục 7.6.3, 7.6.4; mục 7.7.1, 7.7.4".
- **P7792**: thêm câu đọc mức Đạt cùng loại dữ liệu (FR-45 chỉ dữ liệu tổng hợp; FR-42 sai số tương đương mô hình cơ sở). Các số 27/14/12/3 và 13/1/4/3 **không đổi** (không đổi mức của yêu cầu nào).
- **7.8.3 (P7798–P7804)**: "Các vấn đề phát hiện…" → "Bài học từ quá trình đánh giá": mỗi gạch đầu dòng = phát hiện (gắn đợt 05/10/2026) + cách xử lý + "chưa được đo lại" khi đúng; bỏ "đã được khắc phục ở phiên bản hiện tại"; đoạn kết nêu bài học chung (kiểm thử hệ thống thật bổ sung kiểm thử đơn vị). P7804 "dữ liệu khởi tạo hiện khai báo 68 quyền" → "dữ liệu khởi tạo mô tả ở Chương 4 khai báo 68 quyền".
- **P7806–P7807 (kết luận)**: viết lại không "ba đợt"; thêm 35/35 luồng tích hợp, kết quả trích xuất (25/25 ISBN, 18/18 tình huống, OCR 50 cuốn – kết quả ban đầu), số NFR 13/1/4/3; chỉ sang Chương 8.

## (b) Nội dung lược bỏ và nơi còn giữ

- Số lượt CI 45849116018 (3 lần) và 45816630374 (1 lần) trong văn xuôi → còn trong Bảng 7.1.
- "Lịch sử: …" ở P6454 (P3 93/110; P2 9/10 job) → Bảng 7.1 và đoạn E2E mới ở 7.4.3.
- Câu "các kịch bản mới chưa được chạy lại trong đợt kiểm chứng 06/11/2026" (P6569): bỏ vì các kịch bản đó đã chạy trên CI tại P4 (110 ca). Đây là lý do số lần xuất hiện "06/11" giảm 7 → 5.
- "Phase F" (tên nội bộ trong P6352) không đưa lại.
- Số 154 (P7463): bỏ có chủ đích (P0-5, số của lượt cũ, mâu thuẫn Bảng 7.2).
- Heading P6633 (gộp vào "Mốc tham chiếu"), P7003, P7004 (7.7, 7.7.1) bị xóa; heading cấp 2 P6385, P6455, P6568, P6598, P7462 được thay bằng heading cấp 3 mới cùng chữ.

## (c) Bổ sung

- Đoạn mở chương (4 câu hỏi), đoạn môi trường, đoạn nguồn kết quả + Bảng 7.N1, 2 đoạn quy ước, mục 7.2 + Bảng 7.N2, mục 7.3 (1 đoạn + 6 gạch đầu dòng), 3 đoạn dẫn đầu 7.4/7.5/7.6, 2 đoạn E2E ở 7.4.3.
- Số liệu mới so với Chương 7 gốc (kết quả numcheck "NEW tokens"): `3.10`, `3.12` (phiên bản Python – Bảng 6.4 và ci.yml), `35/35` (diễn đạt lại "cả 35 luồng đều đạt"), `50%` (định nghĩa p50 trong 7.3, không phải kết quả), các số mục `5.3.9`, `7.6.1`, `7.6.3`, `7.6.5`, `7.6.7`, `7.7.1`, `7.7.4`, `7.7.5`, `7.10.3` (dẫn chiếu). Không có kết quả đo mới.

## Kiểm tra số liệu (bắt buộc)

`python -I a5tmp\numcheck.py a5tmp\ch7_old.txt a5tmp\ch7_new.txt` (regex số, phần trăm, x/y; so sánh đa tập):

- MISSING: chỉ `154` (giải thích ở trên).
- Số lần xuất hiện giảm: `06/11` 7→5 (câu lỗi thời ở P6569 và câu "đợt thứ hai" ở P6384); `26/11` 28→27 (câu lịch sử gộp); `45849116018` 3→1 (giữ ở Bảng 7.1); `7.6` 6→4 và `7.8` 7→6 (dẫn chiếu "Mục 7.6, 7.7" và "Bảng 7.9, 7.8" đã sửa). Không số kết quả nào mất.

## Bảng ánh xạ đánh số (mapping.json)

Bảng: 7.1→7.1, 7.N1→7.2, 7.N2→7.3, 7.2…7.13→7.4…7.15, 7.16…7.25 giữ nguyên, 7.14→7.26, 7.15→7.27, 7.26→7.28, 7.27→7.29. Hình 7.1, 7.2 giữ nguyên. Đã tự kiểm tra: thứ tự chú thích bảng trong check.txt ánh xạ đúng thành 7.1…7.29 liên tiếp.

**Lưu ý khi áp dụng mapping**: (1) phải thay đồng thời (một lượt), vì có chuỗi 7.14→7.26 và 7.26→7.28, 7.2→7.4.1 và 7.4→7.4.3…; (2) khớp theo ranh giới số, ưu tiên khóa dài (7.6.10 trước 7.6.1, 7.10.3 trước 7.10); (3) mục 7.6.1 và 7.6.2 gốc cùng về 7.5.1, mục 7.7 gốc về 7.5, mục 7.7.1 gốc về 7.2; (4) cột "Mục" của Bảng 7.N1 chứa số mục trần (không có chữ "mục" đứng trước, ví dụ "7.3, 7.4, 7.5, 7.6.2", "7.2, 7.3, 7.4, 7.7.4", "7.6.8, 7.10.3") – cần được ánh xạ như dẫn chiếu mục; (5) không thay "3.10"/"3.12" (phiên bản Python), "3.0–3.3", "3.2/3.3" (phiên bản Trợ lý AI).

Dẫn chiếu tới Chương 7 nằm NGOÀI Chương 7 (grep ids.txt):
- P889 (Ch1): "mục 7.6.8" → 7.6.2.
- P1030 (Ch2): "mục 7.7.4" → 7.5.9.
- P6066 (Ch5): "Bảng 7.9 và Bảng 7.10" → Bảng 7.11, 7.12.
- P7815 (Ch8): "Bảng 7.2" → Bảng 7.4.
- P908, P927 (Ch1), P6170, P6173 (Ch5), P6350 (Ch6), P7879 (Phụ lục A): chỉ nhắc "Chương 7", không cần đổi.
- Mục lục/danh mục (P80–P778) do Word sinh lại. Các ops của tác tử khác có thể thêm dẫn chiếu mới (ví dụ Ch1 theo Q3 "mục 7.6.8") – cần áp mapping sau khi gộp.

## (d) Vấn đề chưa xử lý / cần chủ đề tài quyết định

- Mức FR-42 và FR-45 giữ "Đạt" (đã ghi rõ loại bằng chứng trong ô). Nếu hội đồng muốn chặt hơn, hạ FR-42 xuống "Một phần" sẽ làm tổng thành 26/14/13/3 – cần sửa P7792, P7807 và Chương 8.
- Bảng 7.N1: ngày chạy của bộ 34 câu chọn công cụ không có trong báo cáo (chỉ biết phiên bản tháng 9/2026) nên cột Ngày ghi "–"; ngày đánh giá ISBN, hợp nhất bằng chứng, mô hình rủi ro, dự báo không có trong báo cáo nên không có dòng riêng.
- "Thời gian chờ hàng" của FR-43 vẫn chưa kiểm định (giữ "Một phần").
- Câu trong bảng "82 câu biến thể" dùng "biến thể" theo nghĩa cách diễn đạt, không phải ấn bản – giữ nguyên.

## (e) Đề nghị cho phạm vi khác

- Ch6 (Bảng 6.4, T103.r5): bỏ cụm "Node.js 20 và Python 3.10 trong container (môi trường đánh giá ngày 05/10/2026)" vì môi trường đánh giá đã được ghi ở 7.1 (audit 20); hoặc giữ nhưng đổi tên bảng thành "Môi trường triển khai trên máy cá nhân".
- Ch8 (P7815): dẫn chiếu Bảng 7.2 → Bảng 7.4 theo mapping; nếu Ch8 nhắc "job E2E từng không ổn định" nên dẫn 7.4.3.
- Ch5 (P6066): nếu còn câu "kết quả ở Bảng 7.9 và Bảng 7.10 thuộc phiên bản trước", nên đổi thành dẫn chiếu mục 7.6.3 (→ 7.5.2) không kèm giọng lịch sử.

## (f) Kết quả kiểm tra

- `python -I tools\sbdoc.py apply work\base\word\document.xml out\a5-ch7\ops.json out\a5-ch7\check.xml` → `applied 118 ok, 0 failed`; dump → `out\a5-ch7\check.txt`.
- Grep giọng nhật ký trong Chương 7 mới ("trước đây", "phiên bản cũ/trước", "hiện tại", "không còn", "từ ngày", "đã được khắc phục", "Ghi chú phiên bản", "Lịch sử", "ba đợt", "hai đợt", "đợt thứ", "Copilot", "chúng em"): còn lại "phiên bản trước ngày 13/11/2026" (P6873, ghi phiên bản đánh giá ISBN – cần cho truy xuất), "phiên bản trước 3.x" (ô NFR-AI-01, chỉ mốc), "không còn là tập kiểm tra độc lập" (P6938, nghĩa phương pháp, không lịch sử).
- Đã đọc lại toàn bộ Chương 7 trong check.txt: thứ tự heading 7.1–7.9, thứ tự bảng/hình khớp mapping.
