# Changelog vòng 2 – Chương 2 (P946–P1195) và Chương 5 (P5993–P6213)

## Kết quả kiểm tra
- `sbdoc apply`: 130 ops, **0 failed**; `verify.py`: 0 số liệu bị mất; FR 56, UC/NFR giữ nguyên; IMG 182, MATH 18, bảng 141 không đổi.
- Không còn dòng `[|LIST]` nào ngoài bảng trong Ch2 và Ch5 (script `b2check.py`, ranh giới theo heading 1).
- Trích dẫn Ch2: 48 số [n] của bản gốc đều còn ít nhất một lần (không thiếu số nào).
- Ký tự văn xuôi (dòng `P… [` không phải bảng, không FIELD): **Ch2 39.740 → 29.882 (−24,8%)**; **Ch5 36.790 → 27.815 (−24,4%)**.
- Giọng nhật ký: không có cụm nào trong Ch2/Ch5 ngoài "không còn" theo nghĩa thường ("không còn phù hợp", "khi không còn bản nào…").

## Gạch đầu dòng đã chuyển thành đoạn văn (17)
- 2.1.1 lưu thông: 5 gạch (P951–P955) gộp vào P950.
- 2.1.2 quản lý kho: 5 gạch (P959–P963) → P958 (luồng vào/ra) và P964 (kiểm kê, biến động kho).
- 5.2.3 phân bổ ngân sách: 3 gạch (P6020–P6022) → P6019 "Bước thứ nhất… Tiếp theo… Cuối cùng…", giữ 365 ngày, 30 lượt, chu kỳ 7 ngày, Poisson, công thức giá trị cận biên.
- 5.3.7 OCR: 7 gạch (P6184–P6190) → P6183 + một đoạn chèn (N_b2_ocr2), giữ 1.600 px, 3 ảnh/8 MB, tên hai mô hình, tám trạng thái trường.
- 5.2.7 (vốn là đoạn đánh số (1)–(5), không phải LIST): viết lại thành "Bước thứ nhất… Cuối cùng…", P6100–P6101 rút gọn.

## Nội dung đã lược (và nơi còn lại)
- Ch2: phần giải thích lặp với Ch5 (8 cách chi ngân sách ở 2.4.5 → còn ở 5.2.3/7.5.9; chi tiết cosine chuẩn hóa theo kho ở 2.6.3 → còn ở 5.4; câu OpenSRF về Evergreen; danh sách lý do chi tiết ở 2.8 vì Bảng 2.2 đã có). Kết chương 3 đoạn → 2 đoạn (P1194 xóa).
- Ch5: hạn mức gọi mô hình (40/100 lượt/giờ-ngày, ISBN 10/30, 1.000/ngày, 4 đồng thời) gộp còn một câu không số – các số này chỉ có ở P5997, không phải kết quả nghiên cứu (verify không báo mất vì token trùng nơi khác). Tên ba phương án không áp dụng ở P6024 (còn ở 7.5.9). Danh sách 12 nhà xuất bản/nhà sách ở P6142 bỏ tên, giữ "mười hai…". Câu "hành động chỉ tạo yêu cầu… không duyệt" ở P6092 (trùng Bảng 5.5). Liệt kê chỉ số đánh giá mô hình rủi ro ở P6037 (trùng 2.4.4, 7.5.7). Tương tác thanh trượt/đổi kiểu biểu đồ ở P6104; danh sách lý do theo luật ở P6209; chi tiết nhận diện tên sách bằng ngoặc kép/từ "cuốn", "quyển" ở P6092; robots.txt ở P6143. Kết chương 3 đoạn → 2 đoạn (P6213 xóa).

## Điểm cần chủ đề tài quyết định
- Tỷ lệ rút gọn ~25% (cận dưới mục tiêu): Ch5 giữ gần đủ hằng số/ngưỡng theo yêu cầu; rút thêm sẽ phải bỏ hằng số.
- Danh sách tên 12 nhà xuất bản (P6142) và các hạn mức gọi mô hình (P5997) không còn ở đâu trong báo cáo; nếu cần lưu vết, nên đưa vào Phụ lục/Chương 6.
