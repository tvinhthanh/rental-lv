# Benchmark comparison

- Before: **baseline** — 2026-12-15T13:11:11.680Z (git a293f65)
- After: **after-fixes** — 2026-12-15T14:17:40.817Z (git a293f65)
- Threshold: ±10% on p95 latency / RPS
- Summary: 46 regression(s), 4 improvement(s), 2 unchanged/other

| Endpoint | p50 ms (before→after) | Δp50 | p95 ms (before→after) | Δp95 | RPS (before→after) | ΔRPS | Errors | Verdict |
|---|---|---:|---|---:|---|---:|---|---|
| auth.login | 262.73→666.07 | +153.5% | 348.72→896.37 | +157.0% | 15.2→6.1 | -59.9% |  | REGRESSION |
| auth.me | 8.56→25.01 | +192.2% | 11.79→38.91 | +230.0% | 452.7→157.3 | -65.3% |  | REGRESSION |
| vehicles.list | 3.2→18.14 | +466.9% | 5.35→28.66 | +435.7% | 1146.4→222 | -80.6% |  | REGRESSION |
| vehicles.byId | 95.16→31.07 | -67.3% | 188.45→52.39 | -72.2% | 33.5→118.9 | +254.9% |  | faster |
| vehicles.bySlug | 13.1→6.01 | -54.1% | 22.45→14.42 | -35.8% | 283.4→561.2 | +98.0% |  | faster |
| vehicles.byBranch | 2340.4→25.28 | -98.9% | 2473.98→45.13 | -98.2% | 1.7→147.7 | +8588.2% |  | faster |
| branches.list | 20.42→14.15 | -30.7% | 118.83→19.7 | -83.4% | 53.8→286.6 | +432.7% |  | faster |
| branches.byId | 9.62→27.27 | +183.5% | 14.29→38.99 | +172.8% | 391→153.1 | -60.8% |  | REGRESSION |
| brands.list | 5.4→10.55 | +95.4% | 6.89→19.35 | +180.8% | 722.1→338.7 | -53.1% |  | REGRESSION |
| brands.byId | 4.17→14.13 | +238.8% | 5.93→20.16 | +240.0% | 918.8→282.8 | -69.2% |  | REGRESSION |
| vehicleCategories.list | 10.89→17.76 | +63.1% | 15.32→32.89 | +114.7% | 351.5→199.7 | -43.2% |  | REGRESSION |
| vehicleCategories.byId | 6.04→15.22 | +152.0% | 8.09→27.36 | +238.2% | 639.9→242.2 | -62.2% |  | REGRESSION |
| priceLists.list | 10.99→17.22 | +56.7% | 15.13→26.87 | +77.6% | 350.7→218.7 | -37.6% |  | REGRESSION |
| priceLists.byId | 6.15→15.25 | +148.0% | 8.97→26.94 | +200.3% | 617.5→244.3 | -60.4% |  | REGRESSION |
| promotions.list | 10.35→16.79 | +62.2% | 13.97→27.92 | +99.9% | 372→222.4 | -40.2% |  | REGRESSION |
| reviews.list | 10.78→15.33 | +42.2% | 14.1→23.96 | +69.9% | 359.7→245.7 | -31.7% |  | REGRESSION |
| pages.list | 10.01→16.12 | +61.0% | 12.78→25.95 | +103.1% | 389.7→234.9 | -39.7% |  | REGRESSION |
| blog.posts | 5.77→14.07 | +143.8% | 7.68→21.13 | +175.1% | 671.5→287 | -57.3% |  | REGRESSION |
| blog.categories | 5.37→13.35 | +148.6% | 7.9→20.32 | +157.2% | 707.4→296.3 | -58.1% |  | REGRESSION |
| settings.public | 0.85→13.28 | +1462.4% | 2.14→20.2 | +843.9% | 3694→293.1 | -92.1% | 11085→0 | REGRESSION |
| vehicleDocuments.list | 16.98→32.93 | +93.9% | 28.36→44.79 | +57.9% | 220.1→123.4 | -43.9% |  | REGRESSION |
| maintenance.list | 14.1→25.65 | +81.9% | 21.25→45.15 | +112.5% | 266.2→144.2 | -45.8% |  | REGRESSION |
| maintenance.byBranch | 4.94→19.99 | +304.7% | 6.28→35.18 | +460.2% | 790.6→179.5 | -77.3% |  | REGRESSION |
| depositDetails.list | 11.55→28.88 | +150.0% | 16.17→42.14 | +160.6% | 330.4→132.5 | -59.9% |  | REGRESSION |
| deposit.byBranch | 7.85→66.67 | +749.3% | 11.68→88.56 | +658.2% | 481.7→62 | -87.1% |  | REGRESSION |
| handover.byBranch | 7.56→30.04 | +297.4% | 9.26→55.7 | +501.5% | 520.8→116.8 | -77.6% |  | REGRESSION |
| returnReport.byBranch | 8.01→40.57 | +406.5% | 10.04→75.23 | +649.3% | 490.5→86.6 | -82.3% |  | REGRESSION |
| auditLogs.list | 12.73→65.01 | +410.7% | 18.74→79.26 | +322.9% | 299.2→60 | -79.9% |  | REGRESSION |
| customers.list | 16.65→26.1 | +56.8% | 20.48→42.34 | +106.7% | 234.8→143.9 | -38.7% |  | REGRESSION |
| employees.list | 22.19→29.17 | +31.5% | 28.85→50.8 | +76.1% | 175.7→126.1 | -28.2% |  | REGRESSION |
| bookings.list | 21.74→72.33 | +232.7% | 32.3→97.54 | +202.0% | 173.7→55 | -68.3% |  | REGRESSION |
| bookings.byBranch | 13.8→63.68 | +361.4% | 17.38→91.37 | +425.7% | 285.4→62.4 | -78.1% |  | REGRESSION |
| contracts.byBranch | 23→55.97 | +143.3% | 32.28→66.89 | +107.2% | 169.3→74.5 | -56.0% |  | REGRESSION |
| billing.invoices | 24.13→43.98 | +82.3% | 42.46→70.35 | +65.7% | 147.6→86.9 | -41.1% |  | REGRESSION |
| billing.invoicesByBranch | 29.11→55.78 | +91.6% | 74.9→79.31 | +5.9% | 115.7→71.9 | -37.9% |  | REGRESSION |
| billing.surcharges | 27.97→53.21 | +90.2% | 38.81→70.15 | +80.8% | 138.5→73.2 | -47.1% |  | REGRESSION |
| tenants.list | 20.53→29.89 | +45.6% | 30.48→56.06 | +83.9% | 189.1→123.7 | -34.6% |  | REGRESSION |
| subscriptionPlans.list | 16.29→23.28 | +42.9% | 28.72→52.21 | +81.8% | 223.6→152.7 | -31.7% |  | REGRESSION |
| notifications.list | 25.89→28.47 | +10.0% | 34.95→38.05 | +8.9% | 152.1→139.5 | -8.3% |  | ≈ |
| notifications.unreadCount | 12.13→19.75 | +62.8% | 18.62→33.9 | +82.1% | 310.4→187.1 | -39.7% |  | REGRESSION |
| chat.conversations | 11→25.42 | +131.1% | 22.28→35.56 | +59.6% | 325.4→159.3 | -51.0% |  | REGRESSION |
| chat.history | 13.48→25.23 | +87.2% | 22.63→34.88 | +54.1% | 276→159.1 | -42.4% |  | REGRESSION |
| customerSegments.list | 18.74→19.16 | +2.2% | 29.08→30.8 | +5.9% | 213→197.2 | -7.4% |  | ≈ |
| loyaltyPrograms.list | 17.55→30.4 | +73.2% | 24→41.94 | +74.8% | 221→130.4 | -41.0% |  | REGRESSION |
| loyaltyTransactions.list | 19.96→31.79 | +59.3% | 30.99→44.83 | +44.7% | 188.9→125.5 | -33.6% |  | REGRESSION |
| marketingCampaigns.list | 16.82→28.55 | +69.7% | 27.11→36.93 | +36.2% | 225.3→149.4 | -33.7% |  | REGRESSION |
| notificationTemplates.list | 12.42→27.06 | +117.9% | 24.3→36.25 | +49.2% | 286.5→152.1 | -46.9% |  | REGRESSION |
| partners.list | 19.06→30.62 | +60.7% | 27.09→41.16 | +51.9% | 202.1→131.4 | -35.0% |  | REGRESSION |
| pricingRules.list | 18.7→25.78 | +37.9% | 25.91→45.86 | +77.0% | 205.2→144.8 | -29.4% |  | REGRESSION |
| users.list | 18.57→23.06 | +24.2% | 24.25→41.94 | +72.9% | 210.5→157.1 | -25.4% |  | REGRESSION |
| users.byId | 12.32→25.29 | +105.3% | 17.85→36.89 | +106.7% | 312→158.4 | -49.2% |  | REGRESSION |
| settings.list | 1.58→27.49 | +1639.9% | 2.59→37.76 | +1357.9% | 2524.4→149.9 | -94.1% | 7578→0 | REGRESSION |
