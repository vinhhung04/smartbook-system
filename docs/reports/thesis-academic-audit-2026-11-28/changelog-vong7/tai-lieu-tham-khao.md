# Tài liệu tham khảo và trích dẫn – changelog (d37, P7223–P7276, thân bài P0–P7222)

Kiểm tra: `python -I tools\sbdoc.py apply work\d37\word\document.xml out7\refs\ops.json out7\refs\check.xml` → applied 3 ok, 0 failed.

## 1. Đối chiếu từng mục với mẫu của Khoa

In nghiêng hiện có (đọc từ XML): tên tạp chí / kỷ yếu / sách / báo cáo / tài liệu web đều đã in nghiêng; tên bài báo trong ngoặc kép, không nghiêng. Thụt dòng sau: mọi mục có `ind left=567 hanging=567` (= 1 cm). Nhóm Tiếng Việt → Tiếng Anh đúng thứ tự.

| Mục | Loại | Kết quả đối chiếu | Xử lý |
|---|---|---|---|
| [1] VNPAY | trang web | Đúng dấu câu, không chấm cuối. Thiếu tháng xuất bản (mẫu: tháng-năm) | Chưa sửa – thiếu thông tin |
| [2] Luật Thư viện | văn bản pháp luật (cơ quan ban hành) | Có cơ quan, năm, tên nghiêng, nơi ban hành. Không có nhà xuất bản (văn bản luật không có NXB) | Giữ nguyên, ghi nhận |
| [3], [7], [11], [15], [39], [43] | bài trong kỷ yếu | Đúng: “tên bài”, *tên kỷ yếu*, (PMLR/Paper), pp. a-b. | Không cần sửa |
| [4], [8], [19], [20], [22], [30], [32], [42], [47], [48], [49] | bài tạp chí | Đúng: *tên tạp chí* tập (số), pp. a-b. | Không cần sửa |
| [5], [29], [50] | kỷ yếu NeurIPS | Đúng mẫu. [5] dùng “et al.” sau 6 tác giả (mẫu yêu cầu liệt kê các tác giả) | Chưa sửa – không bổ sung tên tác giả ngoài báo cáo |
| [14], [44] | kỷ yếu NeurIPS | Thiếu số trang | Chưa sửa – thiếu thông tin |
| [23] | chương trong LNCS | Đúng mẫu | Không cần sửa |
| [38] | tiền ấn phẩm arXiv | Không có tập/số/trang (đặc thù arXiv) | Giữ nguyên |
| [51] | kỷ yếu ICLR 2023 | Không có số trang (ICLR không đánh trang) | Giữ nguyên, ghi nhận |
| [6], [16], [17], [24], [27], [33], [37], [40], [41], [45], [46] | sách | Đúng: *tên sách*, (lần xuất bản), NXB, nơi xuất bản. | Không cần sửa |
| [18] ISO 2108 | tiêu chuẩn/báo cáo | Đúng: cơ quan, *tên*, ISO, Geneva, Switzerland. | Không cần sửa |
| [12], [21], [26], [31] | RFC (báo cáo IETF) | Có *tên, số RFC*, đơn vị phát hành; thiếu nơi xuất bản | Chưa sửa – thiếu thông tin |
| [9], [10], [13], [25], [28], [34], [35], [36] | trang web | Đúng dấu câu, không chấm cuối; chỉ có năm, thiếu tháng | Chưa sửa – thiếu thông tin |

Không có lỗi dấu câu, ngoặc, in nghiêng, “pp.” hay dấu chấm kết thúc cần sửa ở danh mục → không có op nào cho P7224–P7276.

## 2. Thứ tự sắp xếp

- Tiếng Việt (không có tác giả, xếp theo từ đầu tên cơ quan): Công ty … (C) → Quốc hội … (Q): đúng.
- Tiếng Anh (theo họ; cơ quan theo từ đầu): Amershi, Brier, Brown, Cockburn, Cormack, Croston, Docker, Evergreen, Ferraiolo, Fette, FOLIO, Geifman, Guo, Hosmer, Hyndman, International…, Järvelin, Ji, Jones, Kaplan, Kim, Kleppmann, Koha, Krawczyk, Larson, Lewis J., Lewis P., Li, Lodderstedt, Malkov, Newman, OpenRouter, OpenTelemetry, pgvector, Power, Qwen, Radford, Richards, Richardson, Sandhu, Sarwar, Schick, Silver, Sommerville, Sprague, Syntetos, Teunter, Vaswani, Yao: đúng thứ tự chữ cái. **Không cần đánh số lại.**

## 3. Trích dẫn trong thân bài

- 85 lần trích dẫn (P766–P1105, T3.r10, P6493); mọi [n] (1–51) đều có mục tương ứng; mọi mục được trích ít nhất 1 lần.
- Hình thức: luôn `[n]`, nhiều nguồn viết `[a], [b]`; trích dẫn đứng trước dấu chấm/phẩy/hai chấm.
- Không nhất quán: thứ tự số trong nhóm trích dẫn lúc tăng (P1063 `[10], [13], [25]`, P1105 `[6], [46]`) lúc giảm. **Đã sửa** sang thứ tự tăng (chỉ đổi phần trích dẫn, đoạn không có định dạng trộn):
  - P775: `[25], [10]` → `[10], [25]`
  - P847: `[40], [27]` → `[27], [40]`; `[46], [6]` → `[6], [46]`
  - P1059: `[25], [10]` → `[10], [25]`

### Đã kiểm khớp nội dung (toàn bộ 85, không chỉ mẫu ngẫu nhiên)

P766 [2]; P768 [5],[38],[20]; P775 [25],[10],[13]; P777 [40]; P847 [40],[27],[46],[6]; P871 [40]; P876 [18]; P881 [28],[33]; P912 [41],[24],[41]; P914 [41]; P918 [12]; P919 [35]×2; P923 [21]; P925 [26]; P926 [31]; P928 [11],[42]; P931 [47],[37]; P935 [17]; P941 [17]; P942 [8],[48],[49]; P943 [17]; P946 [45]; P947 [45]; P954 [16]; P958 [4],[15]; P960 [27]; P961 [45]; P962 [45]; P963 [22]; P967 [50],[5],[38],[20]; P969 [34],[44],[51]; P973 [3]; P974 [3]; P979 [32],[36]; P981 [7]; P983 [29]; P987 [14]; P988 [43]; P989 [19]; P994 [30]; P1000 [23]; P1001 [20]; P1002 [39]; P1008 [36]; P1010 [9]; P1014 [34],[38],[39]; T3.r10 [1]; P1059 [25],[10],[13]; P1061 [29],[44],[51],[17],[45]; P1063 [10],[13],[25]; P1105 [6],[46]; P6493 [1].

Tất cả khớp chủ đề. Nghi vấn nhẹ (không sửa, để người điều phối cân nhắc):
- P974 [3]: định nghĩa XAI trích Amershi et al. (hướng dẫn tương tác người – AI), không phải tài liệu XAI chuyên biệt; chấp nhận được vì Amershi có nguyên tắc “giải thích vì sao hệ thống làm vậy”.
- P943 [17]: nhận định “WAPE hợp với chuỗi thưa” trích Hyndman – sách bàn về nhược điểm MAPE khi có giá trị 0, chưa chắc nêu WAPE đúng tên.
- P847 [27], [40]: “tài liệu chuyên ngành” về lưu thông thư viện, kho vận, mua hàng chỉ dẫn CREW (loại bỏ tài liệu) và quản lý kho; không có nguồn riêng cho lưu thông/mua hàng.

## Đề nghị cho phạm vi khác

Không có.
