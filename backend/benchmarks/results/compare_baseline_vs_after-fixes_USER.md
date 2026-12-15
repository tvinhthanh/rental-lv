# Benchmark comparison

- Before: **baseline** — 2026-12-15T13:16:51.357Z (git a293f65)
- After: **after-fixes** — 2026-12-15T14:22:04.588Z (git a293f65)
- Threshold: ±10% on p95 latency / RPS
- Summary: 5 regression(s), 17 improvement(s), 20 unchanged/other

| Endpoint | p50 ms (before→after) | Δp50 | p95 ms (before→after) | Δp95 | RPS (before→after) | ΔRPS | Errors | Verdict |
|---|---|---:|---|---:|---|---:|---|---|
| auth.login | 361.89→315.91 | -12.7% | 491.59→455.17 | -7.4% | 11.4→12.2 | +7.0% |  | ≈ |
| auth.me | 20.39→19.2 | -5.8% | 28.03→25.2 | -10.1% | 197.2→201.8 | +2.3% |  | faster |
| vehicles.list | 6.07→5.42 | -10.7% | 11.24→10.12 | -10.0% | 628→666.5 | +6.1% |  | ≈ |
| vehicles.byId | 132.55→21.58 | -83.7% | 174.57→26.72 | -84.7% | 30.6→183.4 | +499.3% |  | faster |
| vehicles.bySlug | 16.41→2.47 | -84.9% | 23.72→6.15 | -74.1% | 237.8→1288.6 | +441.9% |  | faster |
| vehicles.byBranch | 2183.16→17.15 | -99.2% | 2410.27→26.05 | -98.9% | 1.7→220 | +12841.2% |  | faster |
| branches.list | 20.96→7.84 | -62.6% | 81.49→11.63 | -85.7% | 95.4→484.6 | +408.0% |  | faster |
| branches.byId | 14.09→13.02 | -7.6% | 22.04→18.25 | -17.2% | 276.1→295.5 | +7.0% |  | faster |
| brands.list | 6.79→7.62 | +12.2% | 14.41→12.88 | -10.6% | 502.2→487 | -3.0% |  | faster |
| brands.byId | 7.53→6.22 | -17.4% | 15.05→9.15 | -39.2% | 477.4→608.3 | +27.4% |  | faster |
| vehicleCategories.list | 18.28→17.96 | -1.8% | 25.7→26.03 | +1.3% | 214.6→214.3 | -0.1% |  | ≈ |
| vehicleCategories.byId | 7.96→8.72 | +9.5% | 14.95→12.25 | -18.1% | 458.4→443.6 | -3.2% |  | faster |
| priceLists.list | 14.67→13.22 | -9.9% | 24.4→16.37 | -32.9% | 258.5→297.3 | +15.0% |  | faster |
| priceLists.byId | 7.48→8.91 | +19.1% | 10.59→13.31 | +25.7% | 514.2→417.6 | -18.8% |  | REGRESSION |
| promotions.list | 13.95→19.2 | +37.6% | 21.82→29.35 | +34.5% | 272.7→195.4 | -28.3% |  | REGRESSION |
| reviews.list | 11.65→13.87 | +19.1% | 16.21→18.94 | +16.8% | 328→278.1 | -15.2% |  | REGRESSION |
| pages.list | 13.83→13.28 | -4.0% | 21.62→21.59 | -0.1% | 272.8→277.7 | +1.8% |  | ≈ |
| blog.posts | 10→9.41 | -5.9% | 15.54→16.14 | +3.9% | 379.6→394.2 | +3.8% |  | ≈ |
| blog.categories | 9.36→7.65 | -18.3% | 19.24→12.36 | -35.8% | 389.7→492 | +26.3% |  | faster |
| settings.public | 2.36→5.87 | +148.7% | 4.97→9.09 | +82.9% | 1432.7→644.1 | -55.0% | 4300→0 | REGRESSION |
| vehicleDocuments.list | 27.74→17.36 | -37.4% | 38.8→21.86 | -43.7% | 142.5→226 | +58.6% |  | faster |
| maintenance.list | | | | | | | | removed |
| maintenance.byBranch | | | | | | | | removed |
| depositDetails.list | | | | | | | | removed |
| deposit.byBranch | | | | | | | | removed |
| handover.byBranch | | | | | | | | removed |
| returnReport.byBranch | | | | | | | | removed |
| auditLogs.list | | | | | | | | removed |
| customers.list | | | | | | | | removed |
| employees.list | | | | | | | | removed |
| bookings.list | 34.83→52.3 | +50.2% | 51.95→58.89 | +13.4% | 110.6→75.3 | -31.9% |  | REGRESSION |
| bookings.byBranch | | | | | | | | removed |
| contracts.byBranch | | | | | | | | removed |
| billing.invoices | 30.56→29.08 | -4.8% | 45.31→40.74 | -10.1% | 126.7→132.6 | +4.7% |  | faster |
| billing.invoicesByBranch | | | | | | | | removed |
| billing.surcharges | | | | | | | | removed |
| tenants.list | | | | | | | | removed |
| subscriptionPlans.list | 28.55→20.76 | -27.3% | 38.45→26.4 | -31.3% | 143.2→188 | +31.3% |  | faster |
| notifications.list | 31.56→28.08 | -11.0% | 46.39→33.86 | -27.0% | 121.6→140.7 | +15.7% |  | faster |
| notifications.unreadCount | 31.39→17.19 | -45.2% | 38.18→26.4 | -30.9% | 128.8→223 | +73.1% |  | faster |
| chat.conversations | | | | | | | | removed |
| chat.history | 30.5→17.73 | -41.9% | 37.66→24.11 | -36.0% | 142.2→215.8 | +51.8% |  | faster |
