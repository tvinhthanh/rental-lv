# A/B: original code (git HEAD) vs current working tree

Same machine, same database, runs interleaved (original → current, twice per role), concurrency 4.
"noise" = how much the two passes of the *original* differ from each other; changes smaller than that are not meaningful.

## ADMIN  (14 faster, 5 slower, 33 within noise)

| Endpoint | p50 ms | Δp50 | p95 ms | RPS | noise | errors | verdict |
|---|---|---:|---|---|---:|---|---|
| auth.login | 400.2 → 528.9 | +32% | 595.6 → 849.6 | 11 → 8 | 90% |  | ≈ |
| auth.me | 20.2 → 23.0 | +14% | 25.1 → 38.5 | 225 → 163 | 114% |  | ≈ |
| vehicles.list | 9.0 → 14.3 | +58% | 15.2 → 22.5 | 489 → 283 | 127% |  | ≈ |
| vehicles.byId | 74.7 → 37.4 | -50% | 109.8 → 52.5 | 60 → 107 | 112% |  | ≈ |
| vehicles.bySlug | 20.2 → 8.4 | -59% | 39.4 → 14.7 | 186 → 474 | 18% |  | faster |
| vehicles.byBranch | 1260.0 → 22.0 | -98% | 1378.2 → 37.9 | 3 → 166 | 11% |  | faster |
| branches.list | 30.5 → 14.8 | -51% | 52.7 → 19.8 | 140 → 278 | 109% |  | ≈ |
| branches.byId | 46.7 → 25.2 | -46% | 80.1 → 33.7 | 82 → 158 | 50% |  | ≈ |
| brands.list | 67.9 → 13.2 | -81% | 1362.2 → 21.3 | 17 → 292 | 126% |  | ≈ |
| brands.byId | 9.1 → 12.8 | +40% | 13.2 → 17.5 | 484 → 314 | 117% |  | ≈ |
| vehicleCategories.list | 16.3 → 16.4 | +1% | 24.9 → 28.1 | 249 → 224 | 58% |  | ≈ |
| vehicleCategories.byId | 12.9 → 19.2 | +49% | 18.6 → 25.4 | 340 → 213 | 97% |  | ≈ |
| priceLists.list | 18.4 → 19.1 | +4% | 27.3 → 29.2 | 215 → 202 | 11% |  | ≈ |
| priceLists.byId | 13.1 → 18.2 | +39% | 17.4 → 24.1 | 334 → 220 | 112% |  | ≈ |
| promotions.list | 13.2 → 18.1 | +38% | 18.0 → 26.0 | 299 → 219 | 19% |  | SLOWER |
| reviews.list | 14.8 → 16.6 | +12% | 20.6 → 31.2 | 271 → 218 | 36% |  | ≈ |
| pages.list | 13.9 → 16.5 | +18% | 20.0 → 25.8 | 285 → 233 | 33% |  | ≈ |
| blog.posts | 11.6 → 12.1 | +4% | 16.3 → 19.1 | 359 → 321 | 82% |  | ≈ |
| blog.categories | 9.9 → 10.3 | +5% | 12.7 → 18.6 | 477 → 373 | 133% |  | ≈ |
| settings.public | 1.6 → 11.8 | +639% | 3.9 → 16.9 | 2541 → 326 | 164% | 5085 → 0 | SLOWER |
| vehicleDocuments.list | 25.0 → 28.0 | +12% | 32.1 → 38.4 | 179 → 145 | 100% |  | ≈ |
| maintenance.list | 15.5 → 30.9 | +99% | 22.0 → 40.5 | 253 → 131 | 30% |  | SLOWER |
| maintenance.byBranch | 9.7 → 16.6 | +71% | 13.1 → 24.4 | 453 → 250 | 89% |  | ≈ |
| depositDetails.list | 21.1 → 25.2 | +20% | 27.4 → 34.3 | 198 → 160 | 52% |  | ≈ |
| deposit.byBranch | 39.6 → 37.8 | -5% | 47.3 → 55.4 | 109 → 101 | 69% |  | ≈ |
| handover.byBranch | 43.1 → 45.0 | +5% | 60.5 → 52.7 | 91 → 101 | 12% |  | ≈ |
| returnReport.byBranch | 41.6 → 42.0 | +1% | 69.6 → 49.9 | 94 → 107 | 27% |  | ≈ |
| auditLogs.list | 91.6 → 96.6 | +5% | 114.1 → 115.9 | 46 → 42 | 75% |  | ≈ |
| customers.list | 30.7 → 25.7 | -16% | 40.4 → 36.3 | 130 → 154 | 10% |  | faster |
| employees.list | 30.4 → 26.0 | -15% | 50.5 → 36.7 | 123 → 152 | 8% |  | ≈ |
| bookings.list | 79.6 → 65.1 | -18% | 98.4 → 74.5 | 50 → 68 | 14% |  | faster |
| bookings.byBranch | 62.4 → 58.2 | -7% | 88.5 → 77.6 | 63 → 74 | 17% |  | ≈ |
| contracts.byBranch | 37.9 → 49.6 | +31% | 69.4 → 65.9 | 94 → 82 | 4% |  | SLOWER |
| billing.invoices | 64.5 → 58.2 | -10% | 79.1 → 70.8 | 63 → 71 | 13% |  | ≈ |
| billing.invoicesByBranch | 56.1 → 51.8 | -8% | 79.7 → 61.0 | 71 → 87 | 42% |  | ≈ |
| billing.surcharges | 73.8 → 61.4 | -17% | 92.3 → 71.2 | 55 → 72 | 6% |  | faster |
| tenants.list | 26.8 → 15.3 | -43% | 36.5 → 26.7 | 150 → 249 | 2% |  | faster |
| subscriptionPlans.list | 26.1 → 19.7 | -24% | 34.0 → 25.6 | 156 → 238 | 5% |  | faster |
| notifications.list | 24.4 → 22.1 | -9% | 36.2 → 30.0 | 159 → 186 | 14% |  | ≈ |
| notifications.unreadCount | 19.7 → 16.5 | -16% | 30.6 → 21.7 | 201 → 290 | 24% |  | ≈ |
| chat.conversations | 22.6 → 18.2 | -19% | 30.9 → 28.5 | 178 → 249 | 6% |  | faster |
| chat.history | 22.5 → 17.5 | -22% | 31.6 → 22.9 | 180 → 274 | 0% |  | faster |
| customerSegments.list | 27.6 → 21.0 | -24% | 37.5 → 25.4 | 148 → 225 | 5% |  | faster |
| loyaltyPrograms.list | 25.9 → 22.6 | -13% | 39.2 → 29.4 | 150 → 178 | 19% |  | ≈ |
| loyaltyTransactions.list | 30.3 → 24.6 | -19% | 41.8 → 37.0 | 132 → 156 | 2% |  | faster |
| marketingCampaigns.list | 23.3 → 20.2 | -13% | 35.1 → 24.4 | 174 → 224 | 22% |  | ≈ |
| notificationTemplates.list | 24.3 → 20.0 | -18% | 34.0 → 24.9 | 162 → 228 | 1% |  | faster |
| partners.list | 25.9 → 23.5 | -9% | 41.9 → 32.0 | 144 → 167 | 19% |  | ≈ |
| pricingRules.list | 30.1 → 22.9 | -24% | 56.5 → 32.6 | 121 → 172 | 7% |  | faster |
| users.list | 30.5 → 24.6 | -20% | 46.7 → 32.6 | 126 → 166 | 23% |  | ≈ |
| users.byId | 25.7 → 17.2 | -33% | 33.7 → 26.3 | 157 → 250 | 11% |  | faster |
| settings.list | 3.6 → 18.5 | +413% | 6.3 → 25.1 | 1124 → 240 | 12% | 2252 → 0 | SLOWER |

## CUSTOMER  (5 faster, 4 slower, 18 within noise)

| Endpoint | p50 ms | Δp50 | p95 ms | RPS | noise | errors | verdict |
|---|---|---:|---|---|---:|---|---|
| auth.login | 311.1 → 304.2 | -2% | 553.7 → 478.0 | 12 → 13 | 3% |  | ≈ |
| auth.me | 18.6 → 18.2 | -2% | 24.3 → 23.2 | 211 → 214 | 1% |  | ≈ |
| vehicles.list | 4.3 → 4.5 | +6% | 7.0 → 7.8 | 872 → 816 | 1% |  | ≈ |
| vehicles.byId | 103.3 → 21.1 | -80% | 179.6 → 27.9 | 35 → 188 | 41% |  | faster |
| vehicles.bySlug | 16.8 → 1.9 | -88% | 28.4 → 3.9 | 223 → 1810 | 2% |  | faster |
| vehicles.byBranch | 1570.4 → 13.4 | -99% | 1606.6 → 15.6 | 3 → 295 | 2% |  | faster |
| branches.list | 18.2 → 7.0 | -62% | 28.5 → 10.1 | 210 → 547 | 1% |  | faster |
| branches.byId | 38.8 → 10.7 | -72% | 70.0 → 14.4 | 95 → 361 | 1% |  | faster |
| brands.list | 6.4 → 7.0 | +10% | 8.8 → 11.6 | 397 → 533 | 0% |  | ≈ |
| brands.byId | 4.5 → 4.7 | +3% | 6.1 → 6.8 | 855 → 808 | 1% |  | ≈ |
| vehicleCategories.list | 11.9 → 12.7 | +6% | 16.2 → 17.1 | 322 → 305 | 2% |  | ≈ |
| vehicleCategories.byId | 7.0 → 8.4 | +20% | 9.1 → 12.1 | 554 → 465 | 1% |  | SLOWER |
| priceLists.list | 12.1 → 13.3 | +9% | 17.7 → 17.4 | 316 → 295 | 9% |  | ≈ |
| priceLists.byId | 7.6 → 6.7 | -11% | 9.6 → 8.7 | 529 → 579 | 36% |  | ≈ |
| promotions.list | 12.9 → 11.9 | -8% | 18.6 → 15.8 | 294 → 326 | 15% |  | ≈ |
| reviews.list | 12.0 → 12.4 | +4% | 15.1 → 16.4 | 327 → 312 | 7% |  | ≈ |
| pages.list | 11.6 → 12.6 | +8% | 14.7 → 16.1 | 336 → 316 | 2% |  | ≈ |
| blog.posts | 6.3 → 7.3 | +16% | 9.0 → 9.7 | 603 → 539 | 4% |  | SLOWER |
| blog.categories | 6.5 → 6.0 | -7% | 9.8 → 8.9 | 591 → 628 | 23% |  | ≈ |
| settings.public | 1.1 → 5.4 | +403% | 1.9 → 7.7 | 3438 → 705 | 53% | 6879 → 0 | SLOWER |
| vehicleDocuments.list | 16.4 → 16.5 | +1% | 19.7 → 20.4 | 242 → 238 | 2% |  | ≈ |
| bookings.list | 50.3 → 53.5 | +6% | 61.0 → 59.8 | 77 → 75 | 2% |  | ≈ |
| billing.invoices | 44.6 → 48.2 | +8% | 56.7 → 61.7 | 86 → 80 | 2% |  | ≈ |
| subscriptionPlans.list | 17.9 → 18.9 | +6% | 22.7 → 29.1 | 219 → 199 | 5% |  | ≈ |
| notifications.list | 25.6 → 26.3 | +3% | 29.9 → 30.5 | 154 → 151 | 1% |  | ≈ |
| notifications.unreadCount | 16.5 → 16.5 | +0% | 23.2 → 20.4 | 234 → 240 | 8% |  | ≈ |
| chat.history | 16.6 → 23.2 | +39% | 23.1 → 28.8 | 234 → 186 | 2% |  | SLOWER |
