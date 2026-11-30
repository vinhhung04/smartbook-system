# Changelog vòng 2 – Chương 7 (P6392–P7992)

## Tóm tắt

- 101 ops: 84 replace, 4 insert_after, 13 delete. Apply: `101 ok, 0 failed`.
- Gạch đầu dòng: chuyển 10/10 đoạn `[|LIST]` ngoài bảng thành văn xuôi. Ở 7.3 Tiêu chí và chỉ số, P6561–P6566 (6 gạch) thành 4 đoạn: P6560 được thay và 3 đoạn chèn `like` P6560. Ở 7.8.3 Bài học, P7985–P7988 (4 gạch) thành 2 đoạn: P7984 được thay và 1 đoạn chèn, dùng "Thứ nhất…Thứ tư". Trong Chương 7 của check.txt không còn dòng `[|LIST]` hay `[List Paragraph|LIST]` nào.
- Văn xuôi (đoạn `[]` và `[|LIST]`, không tính bảng hay chú thích) giảm từ 52.741 xuống 39.348 ký tự, tức **−25,4%**.
- Mở chương P6393 còn 3 câu. Kết chương gồm 2 đoạn: P7991 khoảng 115 âm tiết, P7992 khoảng 85 âm tiết.

## Kiểm tra số liệu (bắt buộc)

Script là `numcheck.py`, cùng thư mục với changelog này. Script tách Chương 7 (từ heading "ĐÁNH GIÁ VÀ THẢO LUẬN" đến "KẾT LUẬN") của `work/rev-ids.txt` và của `check.txt`. Nó trích mọi token số: số nguyên và thập phân, số có dấu chấm nghìn, %, x/y, khoảng a–b. Nhãn Bảng/Hình/mục/FR được bỏ qua. Token có một chữ số và chú thích (FIELD) không được tính. Kết quả:

```
Chuong 7: token goc 537, token moi 537
Token goc khong con trong chuong moi: 0 []
Token chi co trong van ban (goc): 96; khong con trong van ban moi: 0 []
Van xuoi ([] va [|LIST]): goc 52741 ky tu, moi 39348 ky tu, giam 25.4%
```

Như vậy không mất số nào. Cả 96 token chỉ có trong văn bản (không có trong bảng nào) vẫn nằm trong văn bản Chương 7. Có hai số được dời chỗ:
- `3.317` nằm ở P6638, đoạn nhận xét sau Bảng 7.4.
- Ngoài số ở Bảng 7.3, chi tiết của dữ liệu tổng hợp (18.456, 4.059, 4.040, 6.514, 3.083) vẫn nằm ở P6558.

`tools/verify.py` (toàn văn) cũng báo 0 token mất. FR 56/56, NFR-AI 7/7, IMG 182, MATH 18, số bảng 141 đều không đổi.

## Nội dung đã lược và nơi vẫn còn

- **Câu lặp giữa 7.1, 7.2, 7.3 và các mục kết quả.** Đã bỏ danh sách tên báo cáo AI ở P6427 (vẫn còn trong Bảng 7.2). Đã bỏ câu "chênh lệch một hai lượt…" ở P6496 (vẫn còn ở 7.8.2). Đã bỏ câu "dữ liệu tổng hợp chỉ cho biết…" (vẫn còn ở P6393). Các số quy mô bộ dữ liệu bị nhắc lại trong văn bản (600 bạn đọc, 113 đầu sách, 33.866 tương tác; số liệu hai thư viện Indonesia; thành phần 30 câu, 130 truy vấn) được thay bằng dẫn chiếu Bảng 7.3.
- **Liệt kê dài đã có trong bảng hoặc không cần cho lập luận.** Gồm tên 10 nhóm câu hỏi ở 7.5.2 và 7.5.4, tên 14 ý định cân bằng tồn (giữ ví dụ), 7 câu hỏi của kịch bản cân bằng tồn (có ở Bảng 7.18), tên tệp kiểm thử VNPay, lệnh `pnpm demo:rebalancing:*`, đường dẫn `services/analytics-service/eval`, `thesis/tables`, `/internal/catalog/books`, `src/lib/prisma.js`, `procurement-…`. Danh sách 25 luồng CI mới chỉ giữ 5 ví dụ. Danh sách job CI được gộp.
- **Gộp đoạn.** P6781 gộp vào P6780. P7616 (thiết kế ISBN được đánh giá) gộp vào P7617. P7644 gộp vào P7643 (OCR). Lead của Bảng 7.13 và 7.15 gộp với câu mô tả giao thức.
- **Ưu điểm (7.8.1) và kết chương.** Không nhắc lại mọi số đã có ở các mục kết quả. Kết chương bỏ 3.317, 160, 14 kịch bản, 18/20 và bộ số NFR 13/1/4/3; các số này vẫn còn ở P6638, Bảng 7.4, P6640, Bảng 7.7 và P7977.

## Sửa nhỏ về độ chính xác (không thêm số)

- **P6822.** Bản gốc ghi "với tài khoản quản lý", trong khi P6846 và P6847 nói kết quả Bảng 7.10 là lần chạy với tài khoản quản trị. Đã bỏ cụm "với tài khoản quản lý" và nói rõ Bảng 7.10 là lần chạy với tài khoản quản trị.
- **P7081.** Định nghĩa mức đáp ứng số thiếu được dẫn sang mục 7.3 (thay cho mục 5.2), vì 7.3 đã định nghĩa đại lượng này.
- **P7617 / P7642.** Bỏ các cụm giọng nhật ký "phiên bản trước ngày 13/11/2026" và "commit". Câu mới là "Đánh giá được thực hiện trước ngày 13/11/2026…" và "phiên bản f97a13ea".

## Cần chủ đề tài hoặc người điều phối quyết định

1. Chú thích **Bảng 7.6** (FIELD, P6706) ghi "các kịch bản tích hợp **của Bảng 7.3**" là sai; đúng phải là Bảng 7.5. Tôi không sửa được FIELD.
2. Ô **T132.r15** (P7950) vẫn có cụm "phiên bản trước 3.x" (verify.py đếm 1 lần ở Chương 7). Có thể đổi bằng `row_set` thành "Trợ lý AI tháng 9/2026" nếu muốn.
3. Ô **T108.r13** "Đạt (sau khi sửa kịch bản)" và ô T109.r13 mang giọng nhật ký nhẹ. Tôi giữ nguyên vì đó là bảng truy xuất.
4. Tỷ lệ rút gọn 25,4% nằm ở cận dưới khoảng mục tiêu. Muốn rút sâu hơn thì phải bỏ chi tiết giao thức hoặc hạn chế, nên tôi dừng ở mức này.
