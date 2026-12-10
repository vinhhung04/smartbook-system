# Phân bổ ngân sách khi bổ sung nhu cầu bị mất

Câu hỏi: kết luận "phân bổ ngân sách tốt hơn cách chi tốt nhất trên dữ liệu thật" có còn đúng khi tính cả
lượt bạn đọc muốn mượn nhưng sách đã hết (bộ dữ liệu Mendeley không ghi lại) hay không.

Đọc kết quả (ghi tay, 2026-12-03):
- So với r = 0 (`thesis/data/budget_improvement_results.json`), chênh lệch fill rate gần như không đổi:
  public 1,32 → 1,32–1,38 và 2,96 → 2,92–2,98 điểm %; univ 0,28 → 0,28–0,41 và 0,39 → 0,36–0,53 điểm %.
- **Giới hạn quan trọng:** theo mô hình này, lượng nhu cầu bị mất chỉ bằng 0,2–1,1% số lượt thật, vì với số bản
  thật, kệ hiếm khi hết (khoảng 1% ngày-đầu-sách ở thư viện công cộng, 2% ở thư viện đại học).
  Vì vậy phép thử chỉ cho thấy kết luận không nhạy với giới hạn này *dưới mô hình đã chọn*. Nó chưa kiểm tra
  trường hợp nhu cầu thật cao hơn nhiều so với lượt mượn ghi nhận.

<!-- AUTO:budget-lost-demand:start -->
> Sinh bởi `services/analytics-service/eval/budget-lost-demand.js` — không sửa tay phần này. Giao thức cố định ở đầu script trước khi chạy.
> Dữ liệu **bán tổng hợp**: lượt mượn THẬT (Mendeley 10.17632/6rd45bvxjy.1) giữ nguyên, cộng thêm lượt "muốn mượn nhưng hết sách"
> do mô phỏng sinh ra theo giả định ở đầu script. Tỷ lệ r là giả định, không đo được từ dữ liệu.

**Kết luận chính (ngân sách × 1):** SB_NOFLOOR_PROTECT có fill rate cao hơn mốc tốt nhất ở **12/12** cấu hình
(2 thư viện × 2 kịch bản × 3 mức r) → giả thuyết **ĐƯỢC XÁC NHẬN**.

| Dữ liệu | Kịch bản | r | Lượt bị mất thêm / lượt thật | Ngân sách (× mốc) | SB_NOFLOOR_PROTECT | Mốc tốt nhất | Mốc tốt nhất: fill | Δ fill (điểm %) | Giảm lượt không phục vụ (%) | Thắng |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| public | Một nửa số bản thật | 0.25 | 0.2% | 0.5 | 97.56% | MA30_FIXED_LT/ONE_EACH | 94.73% | 2.83 | 53.8 | 1/1 |
| public | Một nửa số bản thật | 0.25 | 0.2% | 1 | 98.41% | MA30_FIXED_LT/ONE_EACH | 97.09% | 1.32 | 45.4 | 1/1 |
| public | Một nửa số bản thật | 0.25 | 0.2% | 1.5 | 98.70% | MA30_FIXED_LT/ONE_EACH | 98.12% | 0.58 | 30.9 | 1/1 |
| public | Một nửa số bản thật | 0.5 | 0.5% | 0.5 | 97.46% | MA30_FIXED_LT/ONE_EACH | 94.65% | 2.81 | 52.5 | 1/1 |
| public | Một nửa số bản thật | 0.5 | 0.5% | 1 | 98.34% | MA30_FIXED_LT/ONE_EACH | 97.03% | 1.31 | 44.2 | 1/1 |
| public | Một nửa số bản thật | 0.5 | 0.5% | 1.5 | 98.64% | MA30_FIXED_LT/ONE_EACH | 98.05% | 0.58 | 30.0 | 1/1 |
| public | Một nửa số bản thật | 1 | 1.0% | 0.5 | 97.30% | MA30_FIXED_LT/ONE_EACH | 94.41% | 2.88 | 51.6 | 1/1 |
| public | Một nửa số bản thật | 1 | 1.0% | 1 | 98.21% | MA30_FIXED_LT/ONE_EACH | 96.83% | 1.38 | 43.5 | 1/1 |
| public | Một nửa số bản thật | 1 | 1.0% | 1.5 | 98.51% | MA30_FIXED_LT/ONE_EACH | 97.91% | 0.61 | 29.0 | 1/1 |
| public | 1 bản mỗi đầu sách | 0.25 | 0.2% | 0.5 | 91.73% | MA30_FIXED_LT/ONE_EACH | 86.01% | 5.72 | 40.9 | 1/1 |
| public | 1 bản mỗi đầu sách | 0.25 | 0.2% | 1 | 95.25% | MA30_FIXED_LT/ONE_EACH | 92.32% | 2.93 | 38.2 | 1/1 |
| public | 1 bản mỗi đầu sách | 0.25 | 0.2% | 1.5 | 96.30% | MA30_FIXED_LT/ONE_EACH | 94.87% | 1.43 | 27.9 | 1/1 |
| public | 1 bản mỗi đầu sách | 0.5 | 0.5% | 0.5 | 91.61% | MA30_FIXED_LT/ONE_EACH | 85.95% | 5.66 | 40.3 | 1/1 |
| public | 1 bản mỗi đầu sách | 0.5 | 0.5% | 1 | 95.18% | MA30_FIXED_LT/ONE_EACH | 92.26% | 2.92 | 37.7 | 1/1 |
| public | 1 bản mỗi đầu sách | 0.5 | 0.5% | 1.5 | 96.23% | MA30_FIXED_LT/ONE_EACH | 94.80% | 1.43 | 27.4 | 1/1 |
| public | 1 bản mỗi đầu sách | 1 | 1.0% | 0.5 | 91.47% | MA30_FIXED_LT/ONE_EACH | 85.79% | 5.67 | 39.9 | 1/1 |
| public | 1 bản mỗi đầu sách | 1 | 1.0% | 1 | 95.10% | MA30_FIXED_LT/ONE_EACH | 92.12% | 2.98 | 37.8 | 1/1 |
| public | 1 bản mỗi đầu sách | 1 | 1.0% | 1.5 | 96.13% | MA30_FIXED_LT/ONE_EACH | 94.68% | 1.45 | 27.3 | 1/1 |
| univ | Một nửa số bản thật | 0.25 | 0.3% | 0.5 | 88.73% | MA30_FIXED_LT/ONE_EACH | 88.39% | 0.34 | 2.9 | 1/1 |
| univ | Một nửa số bản thật | 0.25 | 0.3% | 1 | 91.63% | MA30_FIXED_LT/ONE_EACH | 91.35% | 0.28 | 3.2 | 1/1 |
| univ | Một nửa số bản thật | 0.25 | 0.3% | 1.5 | 93.07% | MA30_FIXED_LT/ONE_EACH | 92.70% | 0.37 | 5.1 | 1/1 |
| univ | Một nửa số bản thật | 0.5 | 0.6% | 0.5 | 88.61% | MA30_FIXED_LT/ONE_EACH | 88.37% | 0.23 | 2.0 | 1/1 |
| univ | Một nửa số bản thật | 0.5 | 0.6% | 1 | 91.63% | MA30_FIXED_LT/ONE_EACH | 91.30% | 0.33 | 3.7 | 1/1 |
| univ | Một nửa số bản thật | 0.5 | 0.6% | 1.5 | 93.01% | MA30_FIXED_LT/ONE_EACH | 92.64% | 0.37 | 5.0 | 1/1 |
| univ | Một nửa số bản thật | 1 | 1.1% | 0.5 | 88.68% | MA30_FIXED_LT/ONE_EACH | 88.40% | 0.28 | 2.4 | 1/1 |
| univ | Một nửa số bản thật | 1 | 1.1% | 1 | 91.66% | MA30_FIXED_LT/ONE_EACH | 91.25% | 0.41 | 4.7 | 1/1 |
| univ | Một nửa số bản thật | 1 | 1.1% | 1.5 | 92.97% | MA30_FIXED_LT/ONE_EACH | 92.59% | 0.38 | 5.1 | 1/1 |
| univ | 1 bản mỗi đầu sách | 0.25 | 0.3% | 0.5 | 87.78% | MA30_FIXED_LT/ONE_EACH | 87.28% | 0.50 | 3.9 | 1/1 |
| univ | 1 bản mỗi đầu sách | 0.25 | 0.3% | 1 | 90.92% | MA30_FIXED_LT/ONE_EACH | 90.56% | 0.36 | 3.8 | 1/1 |
| univ | 1 bản mỗi đầu sách | 0.25 | 0.3% | 1.5 | 92.51% | MA30_FIXED_LT/ONE_EACH | 92.02% | 0.49 | 6.1 | 1/1 |
| univ | 1 bản mỗi đầu sách | 0.5 | 0.6% | 0.5 | 87.68% | MA30_FIXED_LT/ONE_EACH | 87.15% | 0.54 | 4.2 | 1/1 |
| univ | 1 bản mỗi đầu sách | 0.5 | 0.6% | 1 | 90.87% | MA30_FIXED_LT/ONE_EACH | 90.35% | 0.53 | 5.5 | 1/1 |
| univ | 1 bản mỗi đầu sách | 0.5 | 0.6% | 1.5 | 92.45% | MA30_FIXED_LT/ONE_EACH | 91.98% | 0.47 | 5.9 | 1/1 |
| univ | 1 bản mỗi đầu sách | 1 | 1.1% | 0.5 | 87.74% | MA30_FIXED_LT/ONE_EACH | 87.12% | 0.62 | 4.8 | 1/1 |
| univ | 1 bản mỗi đầu sách | 1 | 1.1% | 1 | 90.87% | MA30_FIXED_LT/ONE_EACH | 90.41% | 0.46 | 4.8 | 1/1 |
| univ | 1 bản mỗi đầu sách | 1 | 1.1% | 1.5 | 92.41% | MA30_FIXED_LT/ONE_EACH | 91.88% | 0.53 | 6.5 | 1/1 |
<!-- AUTO:budget-lost-demand:end -->

<!-- AUTO:budget-extra-demand:start -->
> Sinh bởi `services/analytics-service/eval/budget-lost-demand.js --merge --explore` — không sửa tay phần này.
> **KHÁM PHÁ, không đăng ký trước:** thiết kế sau khi đã thấy kết quả ở trên. Nhu cầu của mọi đầu sách được nhân lên ở mọi ngày
> (lượt thật giữ nguyên, phần tăng thêm do mô phỏng sinh ra); hệ số là giả định.

Ở ngân sách × 1, SB_NOFLOOR_PROTECT có fill rate cao hơn mốc tốt nhất ở **12/12** cấu hình (2 thư viện × 2 kịch bản × 3 hệ số).

| Dữ liệu | Kịch bản | Nhu cầu | Lượt thêm / lượt thật | Ngân sách (× mốc) | SB_NOFLOOR_PROTECT | Mốc tốt nhất | Mốc tốt nhất: fill | Δ fill (điểm %) | Giảm lượt không phục vụ (%) | Thắng |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| public | Một nửa số bản thật | × 1.5 | +50% | 0.5 | 96.25% | MA30_FIXED_LT/ONE_EACH | 91.71% | 4.55 | 54.8 | 1/1 |
| public | Một nửa số bản thật | × 1.5 | +50% | 1 | 97.84% | MA30_FIXED_LT/ONE_EACH | 95.66% | 2.18 | 50.3 | 1/1 |
| public | Một nửa số bản thật | × 1.5 | +50% | 1.5 | 98.33% | MA30_FIXED_LT/ONE_EACH | 97.37% | 0.96 | 36.4 | 1/1 |
| public | Một nửa số bản thật | × 2 | +100% | 0.5 | 94.97% | MA30_FIXED_LT/ONE_EACH | 89.25% | 5.72 | 53.2 | 1/1 |
| public | Một nửa số bản thật | × 2 | +100% | 1 | 97.19% | MA30_FIXED_LT/ONE_EACH | 94.36% | 2.82 | 50.1 | 1/1 |
| public | Một nửa số bản thật | × 2 | +100% | 1.5 | 97.89% | MA30_FIXED_LT/ONE_EACH | 96.61% | 1.27 | 37.6 | 1/1 |
| public | Một nửa số bản thật | × 3 | +200% | 0.5 | 92.82% | REORDER_POINT/ONE_EACH | 84.45% | 8.37 | 53.9 | 1/1 |
| public | Một nửa số bản thật | × 3 | +200% | 1 | 95.96% | MA30_FIXED_LT/ONE_EACH | 92.04% | 3.92 | 49.3 | 1/1 |
| public | Một nửa số bản thật | × 3 | +200% | 1.5 | 97.02% | MA30_FIXED_LT/ONE_EACH | 95.23% | 1.80 | 37.7 | 1/1 |
| public | 1 bản mỗi đầu sách | × 1.5 | +50% | 0.5 | 89.90% | MA30_FIXED_LT/ONE_EACH | 81.84% | 8.06 | 44.4 | 1/1 |
| public | 1 bản mỗi đầu sách | × 1.5 | +50% | 1 | 94.51% | MA30_FIXED_LT/ONE_EACH | 90.67% | 3.84 | 41.2 | 1/1 |
| public | 1 bản mỗi đầu sách | × 1.5 | +50% | 1.5 | 95.91% | MA30_FIXED_LT/ONE_EACH | 94.24% | 1.67 | 29.0 | 1/1 |
| public | 1 bản mỗi đầu sách | × 2 | +100% | 0.5 | 88.25% | MA30_FIXED_LT/ONE_EACH | 78.65% | 9.60 | 45.0 | 1/1 |
| public | 1 bản mỗi đầu sách | × 2 | +100% | 1 | 93.64% | MA30_FIXED_LT/ONE_EACH | 89.06% | 4.58 | 41.9 | 1/1 |
| public | 1 bản mỗi đầu sách | × 2 | +100% | 1.5 | 95.40% | MA30_FIXED_LT/ONE_EACH | 93.41% | 1.98 | 30.1 | 1/1 |
| public | 1 bản mỗi đầu sách | × 3 | +200% | 0.5 | 85.89% | MA30_FIXED_LT/ONE_EACH | 74.12% | 11.77 | 45.5 | 1/1 |
| public | 1 bản mỗi đầu sách | × 3 | +200% | 1 | 92.24% | MA30_FIXED_LT/ONE_EACH | 86.36% | 5.88 | 43.1 | 1/1 |
| public | 1 bản mỗi đầu sách | × 3 | +200% | 1.5 | 94.44% | MA30_FIXED_LT/ONE_EACH | 91.93% | 2.51 | 31.1 | 1/1 |
| univ | Một nửa số bản thật | × 1.5 | +50% | 0.5 | 92.34% | MA30_FIXED_LT/ONE_EACH | 91.64% | 0.71 | 8.4 | 1/1 |
| univ | Một nửa số bản thật | × 1.5 | +50% | 1 | 94.41% | MA30_FIXED_LT/ONE_EACH | 94.16% | 0.25 | 4.2 | 1/1 |
| univ | Một nửa số bản thật | × 1.5 | +50% | 1.5 | 95.36% | MA30_FIXED_LT/ONE_EACH | 94.98% | 0.38 | 7.5 | 1/1 |
| univ | Một nửa số bản thật | × 2 | +100% | 0.5 | 93.57% | MA30_FIXED_LT/ONE_EACH | 92.53% | 1.04 | 13.9 | 1/1 |
| univ | Một nửa số bản thật | × 2 | +100% | 1 | 95.28% | MA30_FIXED_LT/ONE_EACH | 94.95% | 0.33 | 6.4 | 1/1 |
| univ | Một nửa số bản thật | × 2 | +100% | 1.5 | 96.13% | MA30_FIXED_LT/ONE_EACH | 95.71% | 0.42 | 9.8 | 1/1 |
| univ | Một nửa số bản thật | × 3 | +200% | 0.5 | 93.98% | MA30_FIXED_LT/ONE_EACH | 92.08% | 1.90 | 24.0 | 1/1 |
| univ | Một nửa số bản thật | × 3 | +200% | 1 | 95.67% | MA30_FIXED_LT/ONE_EACH | 94.92% | 0.74 | 14.7 | 1/1 |
| univ | Một nửa số bản thật | × 3 | +200% | 1.5 | 96.46% | MA30_FIXED_LT/ONE_EACH | 95.98% | 0.48 | 12.0 | 1/1 |
| univ | 1 bản mỗi đầu sách | × 1.5 | +50% | 0.5 | 91.62% | MA30_FIXED_LT/ONE_EACH | 90.90% | 0.72 | 7.9 | 1/1 |
| univ | 1 bản mỗi đầu sách | × 1.5 | +50% | 1 | 93.95% | MA30_FIXED_LT/ONE_EACH | 93.59% | 0.36 | 5.6 | 1/1 |
| univ | 1 bản mỗi đầu sách | × 1.5 | +50% | 1.5 | 94.99% | MA30_FIXED_LT/ONE_EACH | 94.49% | 0.50 | 9.1 | 1/1 |
| univ | 1 bản mỗi đầu sách | × 2 | +100% | 0.5 | 93.20% | MA30_FIXED_LT/ONE_EACH | 91.85% | 1.36 | 16.6 | 1/1 |
| univ | 1 bản mỗi đầu sách | × 2 | +100% | 1 | 94.97% | MA30_FIXED_LT/ONE_EACH | 94.59% | 0.38 | 7.1 | 1/1 |
| univ | 1 bản mỗi đầu sách | × 2 | +100% | 1.5 | 95.90% | MA30_FIXED_LT/ONE_EACH | 95.37% | 0.53 | 11.5 | 1/1 |
| univ | 1 bản mỗi đầu sách | × 3 | +200% | 0.5 | 93.20% | MA30_FIXED_LT/ONE_EACH | 91.29% | 1.92 | 22.0 | 1/1 |
| univ | 1 bản mỗi đầu sách | × 3 | +200% | 1 | 94.97% | MA30_FIXED_LT/ONE_EACH | 94.16% | 0.81 | 13.8 | 1/1 |
| univ | 1 bản mỗi đầu sách | × 3 | +200% | 1.5 | 95.77% | MA30_FIXED_LT/ONE_EACH | 95.23% | 0.54 | 11.4 | 1/1 |
<!-- AUTO:budget-extra-demand:end -->
