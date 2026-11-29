# Changelog – phạm vi a3: Chương 3 (P1173–P4651) và Chương 4 (P4652–P5959)

Tệp ops: `ops.json` (112 thao tác). Không có tài liệu tham khảo mới (không tạo `new_refs.json`).

## (a) Thay đổi quan trọng

### Mở chương, 3.1, 3.2 (vấn đề 27, 46, 49)
- P1174 (mở Ch3): viết lại theo khuôn “Chương này…”; thứ tự mục khớp cấu trúc thật (3.1 → 3.7); bỏ lời hứa trường “Quy tắc nghiệp vụ” (0/65 đặc tả có); nói rõ luồng thay thế/ngoại lệ chỉ có khi use case có nhánh tương ứng; thêm giới hạn diễn giải (hiện trạng khái quát, không phải khảo sát tại một đơn vị).
- P1175 heading 3.1: “Khảo sát hiện trạng” → “Phân tích hiện trạng” (được phép).
- P1193: thêm một câu “Nhân viên nội bộ” là cách gọi chung Thủ thư, Nhân viên kho, Quản lý, Quản trị hệ thống; số tác nhân người dùng giữ 6.
- Chèn bullet mới sau P1221 (like P1221): “Dịch vụ email (SMTP)…”. Căn cứ: `services/auth-service/src/lib/email-sender.js`, `services/borrow-service/src/lib/email-sender.js`, Monitoring gửi email (4.1.1).
- Bảng 3.1: P1203 (LIBRARIAN) thêm “xem các chỉ số lưu thông của chi nhánh được phân công trên bảng điều khiển” – căn cứ `services/auth-service/prisma/seed.js:292-308` (LIBRARIAN có `analytics.borrow.read`), `apps/web/src/components/pages/dashboard/index.tsx:201-202`. P1215 (SUPPLIER) “gửi hóa đơn giao hàng” → “đề xuất số lượng và đơn giá, …, lập hóa đơn và phiếu giao hàng”. P1209 “trợ lý AI” → “Trợ lý AI”.

### 3.3, 3.4 Yêu cầu (P0-4 một phần, Q5, vấn đề 26, 29, 55, 68)
- P1224: thêm câu giải thích mã FR cố định (FR-53…56 nằm trong bảng phân hệ tương ứng) và nghĩa của “Hệ thống” ở cột tác nhân.
- FR-06 (P1246): phạm vi nhật ký – ghi ở CSDL từng service, tra cứu trên giao diện chỉ là nhật ký lưu thông. Căn cứ `apps/web/src/components/pages/audit-trail.tsx:141-148` (chỉ gọi `/borrow/audit-logs`); `services/auth-service/src/controllers/iam.controller.js:130-143` (auth_audit_logs, không có màn hình).
- FR-53 (P1252): ba mức off (mặc định)/optional/required. Căn cứ `services/auth-service/src/controllers/auth.controller.js:37-55`; `.env.example:92`, `.env.production.example:33` (`STAFF_EMAIL_OTP_MODE=off`).
- FR-20 (P1306), FR-37 (P1363): “biến thể” → “ấn bản”.
- FR-41 tác nhân (P1385): thêm “Thủ thư (chỉ số lưu thông của chi nhánh được phân công)” – căn cứ như trên.
- FR-43 (P1390, Q5): mở đầu bằng “Thời gian chờ hàng, phân bổ ngân sách và cân bằng tồn giữa các kho:”, giữ toàn bộ mô tả cũ, bổ sung ý cân bằng tồn theo 5.2.6 (P6056: trong phạm vi được xem, điều chuyển từ kho dư trước, không kéo kho nguồn dưới mức bảo vệ, phần thiếu mới mua mới).
- FR-48 tác nhân (P1406): thêm Thủ thư, Nhân viên kho, Khách hàng (theo loại hành động) – căn cứ `services/ai-service/agent_actions.py:54-104` và Bảng 5.5.
- NFR bảo mật (P1430): thêm “phải chờ 60 giây giữa hai lần gửi” để 3.4.2 là nơi định nghĩa đầy đủ thông số OTP (vấn đề 55); các đoạn văn P4352, P4506 (Ch3) và P4768 (Ch4) chuyển sang dẫn chiếu mục 3.4.2.

### 3.5 Use case (P0-4, Q2, vấn đề 26, 28, 29, 47, 49)
- P1471: danh sách use case không cần đăng nhập thêm xác thực email và tra cứu trên website công khai (khớp UC05).
- P1475: bỏ nhận định “FR-40 không còn được sử dụng” và câu “Bốn use case UC63–UC66 được bổ sung theo phiên bản hiện tại”; câu UC36 theo Q2 (“Mã UC36 không được sử dụng; các mã còn lại được giữ nguyên để bảo đảm truy vết”). FR-40 giữ nguyên ở Bảng 3.5, UC27.
- Bảng 3.8: UC43 tên → “Quản lý danh mục sách và ấn bản” (P1646); UC49 FR → “FR-43, FR-46, FR-47, FR-56” (P1672; vấn đề 26 + cân bằng tồn chỉ có trong Trợ lý AI – `apps/web/src/components/pages/ai-assistant.tsx` là trang duy nhất dùng rebalancing); UC50 actor → “Quản lý, Quản trị hệ thống, Thủ thư, Nhân viên kho, Khách hàng” (P1675), FR → “FR-43, FR-48” (P1676; UC50 thực thi bản nháp cân bằng tồn CREATE_REBALANCE_DRAFT). UC47 đã có FR-43, giữ nguyên.
- UC02 (vấn đề 28, 49): bước 6–8 rút gọn thành «include» UC63 (P1805–P1807); xóa hàng luồng thay thế 7.1 (gửi lại mã) và 8.1 (nhập sai mã) – nội dung vẫn còn ở UC63 luồng 3.1, 4.1, 4.2. Bước 8 sửa “chuyển đến trang đăng nhập” → “đưa bạn đọc vào cổng bạn đọc như UC63” theo mã (xem UC63).
- UC63 vs UC02/Hình 3.12 (vấn đề 28) – thống nhất theo mã: Auth Service **không** cấp phiên ở bước xác thực email (`services/auth-service/src/controllers/auth.controller.js:765-779`, chú thích “No session is issued: the client logs in next”); giao diện web và di động tự gọi đăng nhập bằng thông tin vừa nhập, thất bại thì yêu cầu đăng nhập lại (`apps/web/src/components/pages/customer/register.tsx:96-112`, `apps/web/src/components/auth/use-login-form.ts:178-187`, `apps/mobile/app/login.tsx:78-93`). Đã sửa UC63 hậu điều kiện (P4141), bước 5 (P4151) và mô tả Hình 3.12 (P4400).
- UC05 (P1916): tiền điều kiện → không yêu cầu đăng nhập, tra cứu ẩn danh chỉ đọc; đặt giữ/yêu thích cần đăng nhập. Căn cứ `apps/api-gateway/src/index.js:453-484` (`/public` chỉ GET/HEAD, không token), `services/inventory-service/src/routes/public-catalog.routes.js`.
- UC11 (P2141, P2149): thêm quy tắc chỉ bạn đọc đã mượn và trả (không tính cuốn báo mất) mới được đánh giá. Căn cứ `services/borrow-service/src/controllers/review.controller.js:4-20, 132-142`. Bảng không có hàng ngoại lệ nên quy tắc được ghi ở tiền điều kiện và bước 2.
- Mã kỹ thuật: P2494 (RETURN_LOCATION_REQUIRED giữ trong ngoặc, diễn đạt nghiệp vụ trước), P2722 (bỏ READY_TO_SHIP/READY_FOR_OUTBOUND, thay bằng “sẵn sàng xuất kho”/“sẵn sàng gửi hàng”), P3324, P3334 (bỏ “HTTP 409”, giữ INSUFFICIENT_STOCK trong ngoặc).
- UC43 (vấn đề 29, L2851): đặc tả “Thêm đầu sách” nhập đầy đủ thông tin không khớp mã. Mã chỉ có thêm nhanh đầu sách chưa hoàn chỉnh từ ISBN-13 + nhan đề (`apps/web/src/components/pages/catalog.tsx:171-203` → `POST /api/books/incomplete`, `services/inventory-service/src/routes/book.routes.js:28`; trùng mã thì trả ấn bản sẵn có, `book.controller.js:473-525`); không có `POST /api/books` đầy đủ; cập nhật (`PATCH /api/books/:id`, `book.controller.js:708-760`) sửa sách và ấn bản đầu tiên, không thêm ấn bản. Đã sửa P3381/P3382 (tên), P3384, P3408–P3410, P3412, P3418, P3419, P3425–P3426 và mô tả Hình 3.53 (P4629). Câu “sách mới đầy đủ thông tin được tạo qua UC44” nay khớp với đặc tả.
- UC44 (vấn đề 29): bước thu thập (P3464) đổi thành tra cứu hai vòng (mặc định), luồng theo trường là tùy chọn tắt mặc định; ngoại lệ 2.1 (P3491–P3492) theo hành vi vòng 1 không thấy bản ghi đúng mã thì dừng, không đoán nhan đề. Căn cứ `services/ai-service/main.py:224` (`ENABLE_FIELD_LEVEL_ISBN_RETRIEVAL` mặc định false), `main.py:2345-2352`, `2456-2475`.
- UC50 (vấn đề 29): mô tả (P3663) và actor chính (P3665) phản ánh đủ vai trò theo chính sách: ADMIN/MANAGER (cảnh báo tồn, công việc kho, cân bằng tồn), LIBRARIAN (bản nháp báo cáo, đặt giữ cho bạn đọc), WAREHOUSE_STAFF (yêu cầu mua qua quyền `inventory.purchase.request`), CUSTOMER (đặt giữ cho chính mình). Căn cứ `services/ai-service/agent_actions.py:36-104`, `ai_core/capabilities.py:85-114`, chatbot `/chat` tạo hành động chờ xác nhận `main.py:3863-3880`. Mức rủi ro (P3678): “thấp, trung bình, cao” → “thấp hoặc trung bình” (`agent_actions.py:31-33` khai báo RISK_HIGH nhưng ACTION_CONFIG chỉ dùng LOW/MEDIUM). Bước 4 (P3680): kiểm tra vai trò **và quyền hiện tại** theo chính sách (`agent_actions.py:42-43`).
- UC53 (P3769), UC54 (P3818, P3840), Hình 3.31 (P4517) – quyền có hiệu lực khi nào (vấn đề 29): thay đổi vai trò người dùng hoặc tập quyền vai trò thu hồi phiên ngay (`iam.controller.js:557-566`, `744-749` gọi `revokeUserTokensIssuedBefore`), tập quyền mới áp dụng khi đăng nhập lại. Hai câu cũ (“ở lần đăng nhập kế tiếp” vs “có hiệu lực ngay”) đều đúng một nửa; nay viết thống nhất. P3840 bỏ “ghi nhật ký” vì `updateRolePermissions` (`iam.controller.js:710-760`) không ghi nhật ký kiểm toán; P4517 chỉ nêu các thao tác có ghi (`iam.controller.js:332, 339, 353, 547, 550`; `warehouse-assignment.controller.js:175`).
- UC56 (P3873): phạm vi nhật ký – tra cứu nhật ký lưu thông theo loại đối tượng và tên thao tác (`audit-trail.tsx:144-148`); nhật ký service khác chưa có màn hình.
- UC64 (P4183): tiền điều kiện theo ba chế độ (căn cứ như FR-53). UC65 actor phụ (P4227): dùng tên tác nhân ở 3.2.2 (OpenRouter, mô hình thị giác – `services/ai-service/book_ocr/config.py:61`).

### Vấn đề 47 – bỏ nhóm “xác thực OTP, nhập sách bằng OCR và phân công kho”
- `move` P4130–T75 (UC63, UC64: chú thích + bảng) về sau P1905 (cuối Nhóm use case chung); `move` P4220–T76 (UC65) về sau P3521 (cuối nhóm AI, sau UC45); `move` P4272–T77 (UC66) về sau P3937 (cuối nhóm Quản trị, sau UC57). Chèn đoạn trống sau T74, T75, T76, T77 để giữ khoảng cách như các bảng khác. Xóa heading P4129 (nhóm không có đoạn dẫn riêng). Mã UC và chữ “Bảng 3.x” trong chú thích giữ nguyên.
- **Thứ tự bảng mới để người điều phối đánh số lại** (cũ → mới):
  - 3.9–3.12 (UC01–UC04): giữ nguyên.
  - 3.70 (UC63) → 3.13; 3.71 (UC64) → 3.14.
  - 3.13–3.52 (UC05–UC45) → 3.15–3.54 (+2).
  - 3.72 (UC65) → 3.55.
  - 3.53–3.64 (UC46–UC57) → 3.56–3.67 (+3).
  - 3.73 (UC66) → 3.68.
  - 3.65–3.69 (UC58–UC62) → 3.69–3.73 (+4).
  - Mọi dẫn chiếu “Bảng 3.13” trở đi ở chương khác cần đổi theo bảng này. Thứ tự sơ đồ tuần tự (3.7) không đổi.

### 3.6, 3.7 (vấn đề 14, 55; quy tắc 7)
- P4352, P4506: thay lặp thông số OTP bằng dẫn chiếu mục 3.4.2.
- P4474 (3.7.13, vấn đề 14): bỏ “trước đây luôn thấy ‘Hết sách’”, chỉ mô tả cơ chế lấy tình trạng có sách theo chi nhánh nhận sách.
- Heading P4484 “Trợ lý phân tích gọi công cụ” → “Trợ lý AI gọi công cụ phân tích” (thuật ngữ, theo yêu cầu người điều phối; chỉ đổi chữ heading, không thêm/xóa).
- P4485: bỏ “(Copilot)”; giải thích lần đầu “bộ lập kế hoạch ngữ nghĩa, Semantic Planner”; bước trích nhận định là “tùy chọn cấu hình, tắt mặc định”.

### Kết luận Ch3 (P0-4)
- P4649–P4650: bỏ “(mã FR-40 không còn sử dụng)”; thêm dịch vụ email vào tác nhân hệ thống; nêu 65 use case, hai nguyên tắc xuyên suốt, giới hạn còn giữ (hiện trạng khái quát) và chỉ sang Ch4, Ch7.

### Chương 4 (P0-6, P0-7, vấn đề 15, 32, 50, 51, 67)
- P4653 (mở Ch4): sáu góc nhìn liệt kê đúng; bỏ “phiên bản hiện tại”; thêm giới hạn (chỉ cấu trúc, thuật toán AI ở Ch5).
- P4656: bỏ “(Copilot)”.
- P4762: “được ghim theo commit SHA” → “gắn nhãn theo phiên bản mã nguồn tương ứng”; bỏ “Mô tả này theo cấu hình của phiên bản phát hành ngày 26/11/2026”.
- P4768: “Phiên bản hiện tại bổ sung…” → “Bên cạnh mật khẩu, Auth Service có ba cơ chế…”; thông số OTP dẫn chiếu 3.4.2.
- P4769 (vấn đề 29, OTP hai lớp): ba mức của `STAFF_EMAIL_OTP_MODE`, điều kiện “nội bộ” = vai trò khác CUSTOMER/SUPPLIER (`auth.controller.js:46-48`); bỏ “hiện mặc định là off… chưa được bật khi vận hành”, diễn đạt là lựa chọn cấu hình (giá trị mặc định off vẫn được nêu). Khớp với cột email_otp_2fa_enabled ở Bảng 4.5.
- P4772 (vấn đề 15): bỏ tên migration và câu WAREHOUSE_MANAGER/ánh xạ token; giữ nguyên tắc cấp quyền bổ sung bằng migration dữ liệu.
- P4796: “tạo phiếu nhập từ hóa đơn giao hàng” → “từ phiếu giao hàng” (L2939). Căn cứ `services/inventory-service/prisma/schema.prisma:916-930` (bảng supplier_delivery_invoices là đợt giao, hóa đơn chính thức ở procurement_documents).
- P4798: “Trợ lý phân tích” → “Trợ lý AI”; thêm: thủ thư có quyền phân tích lưu thông nhưng không dùng Trợ lý AI (`apps/web/src/lib/rbac.ts:23,55`, `services/ai-service/routes_conversations.py:70`); kiểm tra khi tạo theo chính sách vai trò và quyền (Bảng 5.5); thay đổi quyền có hiệu lực ngay với hành động đang chờ (`agent_actions.py:42-43`).
- Sau P4839 (4.4): thêm đoạn ba quyết định thiết kế ở mức lớp (middleware kiểm tra quyền – `book.routes.js:20-31`; mô-đun tích hợp liên service – `services/borrow-service/src/services/inventory-integration.service`; mô-đun dùng chung – `receipt-putaway-reversal.service.js`, `overdue-accrual.service.js`).
- Bảng 4.4 (P4851): bỏ “(bảng cũ, không còn được dùng từ khi…)”, diễn đạt trung tính. Căn cứ `services/auth-service/prisma/schema.prisma:128` (PasswordResetToken), không có tham chiếu trong `services/auth-service/src`.
- Bảng 4.8 (P5202, P0-7): bỏ “(có thể rỗng nếu chưa xếp kệ)” → “bắt buộc; hàng chưa xếp kệ nằm ở vị trí khu nhận hàng”. Căn cứ `inventory-service/prisma/schema.prisma:772-797` (`location_id String @db.Uuid`, `@@unique([variant_id, location_id])`), `putaway.controller.js:88-114`, `warehouse.controller.js` (vị trí RECEIVING-01 tạo kèm kho).
- Bảng 4.10 (P5378, L3195): LEGACY/INVOICE_FIRST giải thích theo nghiệp vụ (`schema.prisma:667-668`, `924-930`).
- Bảng 4.11 (P5440, L3213): “Hóa đơn giao hàng” → “Phiếu giao hàng (đợt giao)…”.
- Bảng 4.16 (P5762, P0-6): “năm loại” → “sáu loại, Bảng 5.5”. P5850: bổ sung bản tin hằng đêm 24 giờ (`services/ai-service/agent_store.py:25`, `nightly_briefing.py:131`, P6101).
- Vấn đề 50: chèn 1–2 câu lý do thiết kế sau mỗi Bảng 4.5–4.16 (12 đoạn, like P4946), chỉ dựa trên schema/mã: bảng nối vai trò, xóa mềm; đầu sách/ấn bản, JSONB; UNIQUE mã quét, tham chiếu logic sang borrow_db; location bắt buộc + unique; idempotency, reverted (`receipt-putaway-reversal.service.js:5-20`); tách status/supplier_response_status; DRAFT/POSTED + idempotency; outbox cùng giao dịch + inbox unique (`schema.prisma:224-255`); tham chiếu logic + bù trừ; theo từng cuốn; waived_amount + accrual (`borrow-service/src/services/overdue-accrual.service.js:7-30`); bản chụp chính sách + cột thời điểm.
- P5874: bỏ “thiết kế lại trong tháng 10/2026”, “chụp lại ngày 26/11/2026 từ phiên bản P1”, “06/11/2026”; còn “ảnh chụp từ hệ thống chạy với dữ liệu mẫu”.
- Vấn đề 67: câu dẫn Hình 4.24 (P5882), Hình 4.32 (P5904), Hình 4.45, 4.46 và mục Giao diện quản trị (đoạn mới sau heading P5939, like P5944).
- P5932: bỏ “ngày 27/11/2026”; “mức đáp ứng” → “mức đáp ứng số thiếu” (quy tắc 7).
- Kết luận Ch4 (P5958–P5959, vấn đề 32): “năm góc nhìn” → “sáu”; thêm ba nguyên tắc thiết kế CSDL, giới hạn còn giữ, chỉ sang Ch5/Ch6.

## (b) Nội dung đã lược bỏ
- UC02 luồng thay thế 7.1, 8.1 (T14.r15, T14.r16): nội dung còn đầy đủ ở UC63 (luồng 3.1, 4.1, 4.2).
- Lịch sử “trước đây luôn thấy Hết sách” (P4474), tên migration và đổi tên WAREHOUSE_MANAGER (P4772), mốc ngày/“phiên bản hiện tại”/commit SHA/“chụp lại ngày … từ P1” (P4653, P4762, P4768, P5874, P5932), “(bảng cũ…)” (P4851): thông tin truy xuất phiên bản thuộc Ch7 (Bảng 7.1).
- “HTTP 409” (P3324, P3334), READY_TO_SHIP/READY_FOR_OUTBOUND (P2722): mã lỗi nghiệp vụ vẫn giữ trong ngoặc ở P2494, P3324, P3334.
- Lặp thông số OTP ở P4352, P4506, P4768: định nghĩa tập trung ở P1430 (3.4.2); các bảng UC63/UC64/UC03 vẫn giữ thông số trong bước (không bắt buộc sửa).
- P3840 bỏ “ghi nhật ký” (không đúng mã).

## (c) Nội dung bổ sung
- Bullet tác nhân Dịch vụ email (SMTP); câu “Nhân viên nội bộ”; câu về mã FR và “Hệ thống” (P1224).
- 12 đoạn lý do thiết kế Bảng 4.5–4.16; đoạn quyết định thiết kế 4.4; câu dẫn Hình 4.24, 4.32, 4.45, 4.46.
- Quy tắc đánh giá UC11, tra cứu ẩn danh UC05, ba chế độ OTP, vai trò xác nhận hành động AI, thời hạn 24 giờ của bản tin.

## (d) Cần chủ đề tài quyết định / chưa xử lý
1. **Hình 3.1 và sơ đồ use case liên quan UC50**: Bảng 3.8 nay ghi UC50 có 5 actor theo mã; nếu hình vẽ chỉ nối UC50 với Quản lý, Quản trị hệ thống thì cần vẽ lại (tôi không sửa được hình). Tương tự, quan hệ «include» UC02 → UC63 nên có trên hình nếu muốn khớp đặc tả.
2. **Thủ thư và UC46**: Thủ thư xem chỉ số lưu thông trên bảng điều khiển (mã), đã ghi ở Bảng 3.1 và FR-41; actor UC46 ở Bảng 3.8 vẫn chỉ “Quản lý” – cần quyết định có thêm Thủ thư vào UC46 hay không.
3. **Nhật ký thay đổi tập quyền vai trò**: mã không ghi nhật ký kiểm toán khi tạo vai trò/đổi tập quyền (`iam.controller.js:635-760`). Đặc tả đã sửa theo mã; nếu muốn đây là yêu cầu (FR-06) thì là thiếu sót cần nêu ở hạn chế hoặc bổ sung mã.
4. **Bảng không dùng trong auth_db**: ngoài password_reset_tokens, `refresh_tokens` và `email_verification_tokens` cũng không được `services/auth-service/src` sử dụng (refresh token lưu ở Redis). Bảng 4.4 vẫn ghi “token làm mới” trong nhóm dữ liệu; cần quyết định có ghi chú thêm hay không.
5. Bảng UC không có hàng luồng thay thế/ngoại lệ (UC04, UC08, UC10–UC15, UC18, UC20–UC23, UC30–UC34, UC37, UC38, UC40, UC42, UC45–UC48, UC50–UC56, UC60–UC62): theo giao việc, không thêm hàng; không bảng nào có hàng tương ứng để trống. Câu mở chương đã sửa để không hứa luồng cho mọi use case.
6. Đổi chữ heading P4484 (thuật ngữ) – theo yêu cầu người điều phối; mục lục sẽ sinh lại.

## (e) Đề nghị cho phạm vi khác
- Mọi dẫn chiếu “Bảng 3.13”–“Bảng 3.73” ngoài Ch3 (Ch7, Phụ lục) cần đánh số lại theo bảng ánh xạ ở trên.
- Tên UC43 đổi thành “Quản lý danh mục sách và ấn bản”: kiểm tra Ch7 (Bảng 7.26), Phụ lục B nếu có tên cũ “… và biến thể”.
- Ch5 P6059: “được bật mặc định từ ngày 13/11/2026” và P6065, P6066 “Từ bản cập nhật ngày 26/11/2026” là giọng nhật ký (thuộc phạm vi Ch5).
- Bảng 5.5 giữ nguyên danh sách vai trò; CREATE_REBALANCE_DRAFT trong mã có chính sách thay thế theo quyền `inventory.purchase.request` (`agent_actions.py:87-89`) – không đổi ý nghĩa vì chỉ Trợ lý AI (ADMIN/MANAGER) tạo loại này.
- Ch7/Bảng 7.26: nếu UC50 hoặc FR-48 được chấm theo vai trò, cập nhật cho khớp 5 vai trò.

## (f) Kết quả kiểm tra
- `python -I tools\sbdoc.py apply work\base\word\document.xml out\a3-ch3-ch4\ops.json out\a3-ch3-ch4\check.xml` → **applied 112 ok, 0 failed**.
- `dump` → `check.txt`; đã kiểm vị trí sau move: UC63, UC64 nằm sau UC04 trước heading Nhóm Khách hàng; UC65 sau UC45; UC66 sau UC57; heading nhóm OTP đã xóa.
- Grep trên phần Ch3–Ch4 của `check.txt` các cụm: “trước đây”, “phiên bản hiện tại”, “không còn được”, “đã được đổi”, “đã loại bỏ”, “đã gỡ”, “commit”, “từ ngày”, “bản cập nhật”, “/2026”, “Copilot”, “trợ lý phân tích”, “biến thể”, “WAREHOUSE_MANAGER”, “năm góc nhìn”, “năm loại”, “có thể rỗng”, “FR-40 không”, “chúng em” → **0 kết quả**.
- Mọi ID trong ops nằm trong P1173–P5959 (kiểm bằng assert trong script sinh ops).
