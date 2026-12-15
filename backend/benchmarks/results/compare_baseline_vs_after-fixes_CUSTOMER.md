# Benchmark comparison

- Before: **baseline** — 2026-12-15T13:19:23.990Z (git a293f65)
- After: **after-fixes** — 2026-12-15T14:23:40.867Z (git a293f65)
- Threshold: ±10% on p95 latency / RPS
- Summary: 11 regression(s), 14 improvement(s), 17 unchanged/other

| Endpoint | p50 ms (before→after) | Δp50 | p95 ms (before→after) | Δp95 | RPS (before→after) | ΔRPS | Errors | Verdict |
|---|---|---:|---|---:|---|---:|---|---|
| auth.login | 362.76→314.62 | -13.3% | 669.64→519.78 | -22.4% | 10.8→12.1 | +12.0% |  | faster |
| auth.me | 25.11→17.76 | -29.3% | 32.78→24.12 | -26.4% | 156.5→213.9 | +36.7% |  | faster |
| vehicles.list | 9.74→4.49 | -53.9% | 17.54→7.08 | -59.6% | 385.7→819.5 | +112.5% |  | faster |
| vehicles.byId | 82.43→20.91 | -74.6% | 185.23→31.27 | -83.1% | 43.1→182.5 | +323.4% |  | faster |
| vehicles.bySlug | 36.13→3.03 | -91.6% | 61.26→8.35 | -86.4% | 106.2→1053.2 | +891.7% |  | faster |
| vehicles.byBranch | 1795.45→16.52 | -99.1% | 2733.91→23.55 | -99.1% | 1.8→232.9 | +12838.9% |  | faster |
| branches.list | 27.02→7.69 | -71.5% | 87.19→12.51 | -85.7% | 117→487.5 | +316.7% |  | faster |
| branches.byId | 21.19→11.72 | -44.7% | 92.76→13.99 | -84.9% | 123.1→338.9 | +175.3% |  | faster |
| brands.list | 12.92→7.67 | -40.6% | 23.51→10.51 | -55.3% | 287.8→511 | +77.6% |  | faster |
| brands.byId | 11.71→5.96 | -49.1% | 20.12→9.99 | -50.3% | 301→628.8 | +108.9% |  | faster |
| vehicleCategories.list | 20.59→12.68 | -38.4% | 30.59→16.25 | -46.9% | 186.6→308.8 | +65.5% |  | faster |
| vehicleCategories.byId | 16.25→8.47 | -47.9% | 24.47→19.5 | -20.3% | 235.3→386.8 | +64.4% |  | faster |
| priceLists.list | 14.49→22.16 | +52.9% | 19.39→39.27 | +102.5% | 269.6→162.5 | -39.7% |  | REGRESSION |
| priceLists.byId | 7.36→14.33 | +94.7% | 12.26→18.93 | +54.4% | 500→276.2 | -44.8% |  | REGRESSION |
| promotions.list | 16.84→18.44 | +9.5% | 29.78→23.4 | -21.4% | 220→211.2 | -4.0% |  | faster |
| reviews.list | 13.56→20.19 | +48.9% | 18.36→28.66 | +56.1% | 284.7→187.6 | -34.1% |  | REGRESSION |
| pages.list | 13.45→18.25 | +35.7% | 18.97→23.43 | +23.5% | 284.6→213.8 | -24.9% |  | REGRESSION |
| blog.posts | 8.02→10.17 | +26.8% | 12.8→16.23 | +26.8% | 469.7→366.1 | -22.1% |  | REGRESSION |
| blog.categories | 7.92→10.42 | +31.6% | 11.75→15.01 | +27.7% | 483.6→371.8 | -23.1% |  | REGRESSION |
| settings.public | 1.5→9.19 | +512.7% | 3.65→12.25 | +235.6% | 2254.3→428.4 | -81.0% | 6765→0 | REGRESSION |
| vehicleDocuments.list | 24.87→23.61 | -5.1% | 30.73→35.52 | +15.6% | 159.5→158 | -0.9% |  | REGRESSION |
| maintenance.list | | | | | | | | removed |
| maintenance.byBranch | | | | | | | | removed |
| depositDetails.list | | | | | | | | removed |
| deposit.byBranch | | | | | | | | removed |
| handover.byBranch | | | | | | | | removed |
| returnReport.byBranch | | | | | | | | removed |
| auditLogs.list | | | | | | | | removed |
| customers.list | | | | | | | | removed |
| employees.list | | | | | | | | removed |
| bookings.list | 25.05→68.09 | +171.8% | 33.7→108.34 | +221.5% | 153.6→54.7 | -64.4% |  | REGRESSION |
| bookings.byBranch | | | | | | | | removed |
| contracts.byBranch | | | | | | | | removed |
| billing.invoices | 25.61→62.66 | +144.7% | 35.42→72.37 | +104.3% | 149.4→62.9 | -57.9% |  | REGRESSION |
| billing.invoicesByBranch | | | | | | | | removed |
| billing.surcharges | | | | | | | | removed |
| tenants.list | | | | | | | | removed |
| subscriptionPlans.list | 23.75→22.92 | -3.5% | 36.85→38.82 | +5.3% | 159.1→157.4 | -1.1% |  | ≈ |
| notifications.list | 23.4→42 | +79.5% | 29.95→66.89 | +123.3% | 165.3→89.1 | -46.1% |  | REGRESSION |
| notifications.unreadCount | 18.42→19.25 | +4.5% | 29.35→27.44 | -6.5% | 207.2→202.1 | -2.5% |  | ≈ |
| chat.conversations | | | | | | | | removed |
| chat.history | 21.88→24.44 | +11.7% | 44.43→38.33 | -13.7% | 157.6→160.4 | +1.8% |  | faster |
