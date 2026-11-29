# Vòng 5 – changelog (91 ops, áp dụng trên demo35)

## (a) Thay đổi chính
- **7.10 (T112):** tiêu đề cột 3 → "Mức đáp ứng theo mã nguồn"; 56 hàng quy đổi giữ thứ hạng: Đạt → "Đã hiện thực; đã kiểm chứng" (27), Đạt (đơn vị) → "Đã hiện thực; kiểm chứng một phần" (14, ô căn cứ viết lại "Mới có kiểm thử đơn vị …"), Một phần → "Đã hiện thực; kiểm chứng chưa đầy đủ" (12, giữ ô căn cứ), Chưa đánh giá → "Đã hiện thực" (3, ô căn cứ "Có trong mã nguồn; chưa có kiểm thử tự động"). Script khẳng định đúng số 27/14/12/3.
- **Định nghĩa và câu tổng hợp:** P6264 (định nghĩa bốn mức mới), P6838 (41/56 = 27 + 14; 12; 3, gọi theo tên mới), P6935 (NFR 13/1/4/3, tên mới; mức cuối giữ "chưa được đánh giá" vì NFR không nhất thiết đã hiện thực), P6939, P6941 ("không được tính là đã kiểm chứng"), Ch8 P6975, P6986.
- **7.11:** xóa chú thích P6842 và bảng T113; viết lại P6840, P6841; chèn 3 đoạn (Trợ lý AI; các mô hình hỗ trợ quyết định; trích xuất thông tin sách); P6891 thành đoạn giới hạn. Số giữ lại: 44 lượt, 2→0, 13–17/44, 1.002/1.002, 25/25 và 96%, 18/18, NDCG@10 0,428 so với 0,352, 24 lần chạy. Còn lại viết bằng lời.
- **Chương 8:** bỏ các số chi tiết (3.317/160/35/93/110/17, 65 use case, sáu loại hành động, tối đa ba ảnh, tám cách chi, 12 cấu hình, 12/18, 25 sách, 50 cuốn, 50,0%, 108, 130, 67, 60 lượt, 13/113, 13–17/44, 7/12, 6 giây, 20 ca, 217 ca Jest). Giữ 21 công cụ, 24 lần chạy, 18/18 (có ở Tóm tắt) và các số 56/41/27/14/12/3, 21/13/1/4/3 của câu tổng hợp mức đáp ứng. Bảng 8.1: ô bằng chứng viết ngắn và dẫn tới mục 7.4, 7.6, 7.7, 7.9, 7.10, 7.11, 7.12; cột mức độ giữ Hoàn thành / Hoàn thành một phần, chỉ đổi tên mức FR (r2) và bỏ số (r5).
- **Dẫn chiếu:** P5975 (Ch6) "(Bảng 7.10)" bỏ, giữ "mục 7.11"; Ch8 dẫn "mục 7.12" thay cho "Bảng 7.11".

## (b) Lược bỏ
Các số chi tiết của bảng AI (Recall@5 0,896, 90%, AUC 94–95% trần, ngưỡng 200 mẫu, p95 6 giây, 108/130/67/50/60, 12/18, 7/12, 13/113, Croston/SBA/TSB) chỉ còn dạng lời ở 7.11. Ở Chương 5/6, nếu có, các số này vẫn còn.

## (d) Cần chủ đề tài xử lý
- Sau khi mở Word: Ctrl+A, F9 để cập nhật trường. Chú thích "Bảng 7.11 Đánh giá yêu cầu phi chức năng" sẽ thành Bảng 7.10, và mục lục bảng bỏ dòng bảng AI đã xóa. Văn bản không còn dẫn chiếu số bảng 7.10/7.11.
- Các ô "Mục 7.11: …" ở T112 (FR-42, FR-45, FR-50, FR-51, FR-56) vẫn khớp nội dung đoạn văn mới.

## (f) Kiểm tra
- `sbdoc apply` → 91 ok, 0 failed. Đã dump (`check.txt`) và đọc lại 7.2, 7.10, 7.11 và toàn Chương 8.
- `numcheck.py` (Tóm tắt/Abstract/Ch1/Ch8 → Ch7): Ch1 và Ch8 không thiếu số nào. Abstract chỉ báo 0.352, 0.428, 1,002 vì đó là cách viết số tiếng Anh; các số tương ứng 0,352, 0,428, 1.002 có trong 7.11.
- grep "Bảng 7.10", "Bảng 7.11" trong thân văn bản: chỉ còn chú thích (trường) và mục lục. grep "Đạt (đơn vị)", "Chưa đánh giá": không còn.
