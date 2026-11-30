# SmartBook synthetic behavioural dataset — validation report

> **Đây là dữ liệu tổng hợp mô phỏng hành vi người dùng, không phải dữ liệu thu thập từ người dùng thực tế.**  
> Synthetic data from a behavioural simulation. Not collected from real users.

- Generator: `services/borrow-service/prisma/simulation` v2.0.0
- Seed: `20260928` · customers: 900 · window: 2025-12-31 → 2026-11-30 (24 months)

## Row counts

| table | rows |
| --- | --- |
| customers | 900 |
| customer_memberships | 900 |
| loan_transactions | 9906 |
| loan_items | 12775 |
| loan_renewals | 1614 |
| loan_reservations | 2723 |
| fines | 2517 |
| fine_payments | 2231 |
| book_wishlists | 5004 |
| book_reviews | 2224 |
| availability_alerts | 685 |

## Sanity checks — ALL PASSED

| check | violations |
| --- | --- |
| reviews_of_books_not_borrowed_and_returned_before_review | 0 |
| loans_before_customer_created_at | 0 |
| reservations_before_customer_created_at | 0 |
| wishlists_before_customer_created_at | 0 |
| memberships_starting_before_customer_created_day | 0 |
| return_date_before_borrow_date | 0 |
| pickup_before_reservation | 0 |
| rating_outside_1_5 | 0 |
| impossible_due_dates | 0 |
| renewals_out_of_order | 0 |
| fines_paid_before_issued | 0 |
| fines_without_late_return | 0 |
| late_returns_without_fine | 0 |
| alert_notified_before_created | 0 |
| converted_reservation_loan_mismatch | 0 |
| events_after_simulation_end | 0 |
| invalid_foreign_keys | 0 |
| duplicate_review_customer_book | 0 |
| duplicate_wishlist_customer_book | 0 |
| duplicate_alert_customer_book | 0 |
| duplicate_natural_keys | 0 |
| rows_without_simulation_prefix | 0 |

## Persona → behaviour

| persona | customers | loans/year | items/loan | reservations/year | wishlists/year | reviews/year | late rate | WEB share |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| HEAVY_READER | 60 | 50.15 | 1.36 | 17.76 | 21.94 | 15.65 | 0.221 | 0.733 |
| TECH_FOCUSED_READER | 100 | 26.19 | 1.23 | 10.04 | 14.63 | 3.84 | 0.187 | 0.895 |
| LITERATURE_LOVER | 94 | 25.74 | 1.3 | 6 | 13.37 | 7.32 | 0.191 | 0.575 |
| EXPLORER | 104 | 24.47 | 1.33 | 6.81 | 14.12 | 5.94 | 0.244 | 0.698 |
| SELF_DEVELOPMENT_READER | 129 | 23.93 | 1.23 | 6.44 | 12.59 | 4.81 | 0.192 | 0.694 |
| PARENT_READER | 60 | 17.53 | 1.44 | 4.85 | 7.38 | 2.36 | 0.214 | 0.591 |
| CASUAL_READER | 200 | 8.32 | 1.18 | 1.03 | 3.78 | 0.56 | 0.247 | 0.606 |
| LOW_ENGAGEMENT | 153 | 1.47 | 1.12 | 0.03 | 0.98 | 0.03 | 0.353 | 0 |

Activity long tail: top 10% of customers hold **0.341** of loan items; Gini 0.553; 113 customers never borrowed.

## Punctuality → late return rate

| true punctuality | customers | returned items | late rate |
| --- | --- | --- | --- |
| 0.0-0.2 | 21 | 13 | 0.538 |
| 0.2-0.4 | 95 | 540 | 0.38 |
| 0.4-0.6 | 274 | 2806 | 0.306 |
| 0.6-0.8 | 324 | 4923 | 0.193 |
| 0.8-1.0 | 186 | 3566 | 0.139 |

## Digital affinity → WEB reservation share

| digital affinity | customers | reservations | WEB share |
| --- | --- | --- | --- |
| LOW (<0.4) | 170 | 148 | 0.405 |
| MEDIUM (0.4-0.7) | 401 | 1022 | 0.581 |
| HIGH (>=0.7) | 329 | 1553 | 0.833 |

## Exploration → reading diversity (customers with ≥ 10 items)

| exploration | customers | unique categories in first 10 items | unique categories / year | normalised category entropy | share outside top preference |
| --- | --- | --- | --- | --- | --- |
| LOW (<0.2) | 192 | 4.76 | 6.24 | 0.742 | 0.648 |
| MEDIUM (0.2-0.4) | 171 | 5.27 | 6.76 | 0.815 | 0.726 |
| HIGH (>=0.4) | 76 | 5.78 | 7.3 | 0.895 | 0.822 |

## True preference → borrowed categories

- Mean Spearman(true preference, borrowed share) per customer: **0.581** (n=439)
- Share of items in the top-preferred category: **0.292** (true preference mass of that category: 0.355)
- Most-borrowed category = top true preference for **0.538** of customers

## Taste match → rating

| taste match | reviews | avg rating |
| --- | --- | --- |
| LOW (<0.4) | 506 | 2.709 |
| MEDIUM (0.4-0.7) | 470 | 3.77 |
| HIGH (>=0.7) | 1248 | 4.408 |

Rating distribution: {"1":128,"2":183,"3":340,"4":735,"5":838}

## Other conditional effects

| page count | items | renewal rate |
| --- | --- | --- |
| <250 pages | 4075 | 0.095 |
| 250-400 pages | 6599 | 0.13 |
| >400 pages | 2101 | 0.164 |

| payment reliability | fines | paid share |
| --- | --- | --- |
| LOW (<0.5) | 147 | 0.653 |
| MEDIUM (0.5-0.8) | 1417 | 0.867 |
| HIGH (>=0.8) | 953 | 0.952 |

| latent activity | customers | GOLD/VIP share |
| --- | --- | --- |
| Q1 (<0.3) | 199 | 0.075 |
| Q2 (0.3-0.5) | 206 | 0.131 |
| Q3 (0.5-0.7) | 310 | 0.239 |
| Q4 (>=0.7) | 185 | 0.368 |

## Gender fairness check (gender is not an input to any behaviour)

| gender | customers | loans/year | late rate | literature share | GOLD/VIP share | mean true punctuality |
| --- | --- | --- | --- | --- | --- | --- |
| FEMALE | 438 | 18.5 | 0.204 | 0.406 | 0.208 | 0.626 |
| MALE | 402 | 18.08 | 0.217 | 0.401 | 0.194 | 0.619 |
| UNSPECIFIED | 38 | 19.06 | 0.258 | 0.447 | 0.289 | 0.628 |
| OTHER | 22 | 23.84 | 0.204 | 0.426 | 0.182 | 0.672 |

Differences between groups are sampling noise: test/simulation.test.js proves that changing the gender mix leaves every generated row identical.

## Temporal patterns by life stage

| life stage | loans | local hour 08-11/11-14/14-17/17-20 | month index Jan..Dec |
| --- | --- | --- | --- |
| WORKING | 5275 | 0.214 / 0.195 / 0.085 / 0.405 | 0.7 0.57 0.9 0.91 1.09 0.91 1.14 1.26 1.41 1.56 1.53 0 |
| STUDENT | 3352 | 0.184 / 0.115 / 0.277 / 0.311 | 0.67 0.44 0.9 0.97 1.22 1.01 0.75 0.97 1.73 1.69 1.65 0 |
| RETIRED | 410 | 0.524 / 0.141 / 0.234 / 0.015 | 0.56 0.88 0.82 1.02 0.94 1.14 1.14 1.11 1.17 1.7 1.52 0 |
| PARENT | 869 | 0.222 / 0.085 / 0.268 / 0.339 | 0.57 0.43 0.61 0.83 1.27 1.2 1.75 1.44 1.12 1.16 1.63 0 |

## Book popularity & turnover

Top-10 books hold 0.43 of items; Gini 0.634; items per book min/median/max = 1/40/760. Variant turnover tiers (last 90 days): {"HIGH (>=30)":38,"LOW (<8)":45,"MEDIUM (8-29)":59}.

Event chains: {"loans_created_from_reservation_pickup":1916,"alerts_notified":653,"wishlists_later_borrowed":1153}
