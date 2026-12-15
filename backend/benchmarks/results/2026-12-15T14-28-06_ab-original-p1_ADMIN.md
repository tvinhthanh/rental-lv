# API benchmark — ab-original-p1 (ADMIN)

- Time: 2026-12-15T14:28:06.883Z
- Target: http://localhost:3002/api
- Git: a293f65 (backend has uncommitted changes)
- Load: 4 concurrent connections, 2s per endpoint (+0.5s warmup)
- Machine: 12th Gen Intel(R) Core(TM) i7-1255U (12 threads, 39.7 GB), Node v22.14.0, win32 10.0.26300

| Endpoint | Method | Path | RPS | p50 ms | p95 ms | p99 ms | max ms | Errors | Avg bytes |
|---|---|---|---:|---:|---:|---:|---:|---:|---:|
| auth.login | POST | `/auth/login` | 14.2 | 275.67 | 413.69 | 414.54 | 414.54 | 0 | 357 |
| auth.me | GET | `/auth/me` | 306.7 | 12.87 | 16.12 | 19.19 | 22.23 | 0 | 310 |
| vehicles.list | GET | `/vehicles` | 646.3 | 5.52 | 11.53 | 15.37 | 19.89 | 0 | 35975 |
| vehicles.byId | GET | `/vehicles/6b2113918e144d2213e7f244` | 38 | 101.45 | 139.81 | 143.82 | 143.82 | 0 | 5852 |
| vehicles.bySlug | GET | `/vehicles/slug/ford-ranger-xls-20l` | 207.7 | 18.56 | 31.95 | 35.13 | 44.55 | 0 | 3287 |
| vehicles.byBranch | GET | `/vehicles/branch/6b2113918e144d2213e7f229` | 2.8 | 1323.85 | 1530.36 | 1530.36 | 1530.36 | 0 | 5630 |
| branches.list | GET | `/branches` | 189.1 | 19.76 | 32.86 | 36.82 | 52.19 | 0 | 1459 |
| branches.byId | GET | `/branches/6b2113918e144d2213e7f229` | 101 | 37.42 | 52.75 | 86.29 | 90.74 | 0 | 6410 |
| brands.list | GET | `/brands` | 21.9 | 41.73 | 994.09 | 1002.01 | 1002.01 | 0 | 2340 |
| brands.byId | GET | `/brands/6b2113918e144d2213e7f234` | 639.8 | 5.72 | 9.7 | 15.51 | 39.92 | 0 | 313 |
| vehicleCategories.list | GET | `/vehicle-categories` | 296 | 12.62 | 21.02 | 25.31 | 30.44 | 0 | 1737 |
| vehicleCategories.byId | GET | `/vehicle-categories/6b2113918e144d2213e7f22a` | 435.7 | 8.7 | 12.95 | 15.03 | 16.29 | 0 | 3603 |
| priceLists.list | GET | `/price-lists` | 223.2 | 17.41 | 25.92 | 31.35 | 36.8 | 0 | 1470 |
| priceLists.byId | GET | `/price-lists/6b2113918e144d2213e7f239` | 444.1 | 8.39 | 13.33 | 17.58 | 21.1 | 0 | 1925 |
| promotions.list | GET | `/promotions` | 327.3 | 12.03 | 15.08 | 16.07 | 18.16 | 0 | 57 |
| reviews.list | GET | `/reviews` | 312.1 | 12.54 | 15.45 | 17.84 | 18.92 | 0 | 57 |
| pages.list | GET | `/pages` | 326.9 | 11.92 | 15.55 | 17.21 | 20.55 | 0 | 57 |
| blog.posts | GET | `/blog/posts?limit=3&status=PUBLISHED` | 451.9 | 8.25 | 13.75 | 17.54 | 34.97 | 0 | 56 |
| blog.categories | GET | `/blog/categories` | 656.7 | 5.93 | 8.04 | 9.14 | 11.34 | 0 | 57 |
| settings.public | GET | `/settings/public` | 3649.9 | 0.88 | 2.22 | 3.66 | 5.77 | 7304 (404×7304) | 82 |
| vehicleDocuments.list | GET | `/vehicle-documents` | 237.9 | 16.7 | 20.42 | 21.67 | 23.37 | 0 | 11223 |
| maintenance.list | GET | `/maintenance` | 282.8 | 13.49 | 19.26 | 22.45 | 27.09 | 0 | 57 |
| maintenance.byBranch | GET | `/maintenance/branch/6b2113918e144d2213e7f229` | 580.6 | 6.7 | 8.94 | 10.51 | 14.81 | 0 | 2 |
| depositDetails.list | GET | `/deposit-details` | 236.2 | 16.69 | 20.29 | 22.34 | 24.38 | 0 | 2573 |
| deposit.byBranch | GET | `/deposit/branch/6b2113918e144d2213e7f229` | 133.8 | 29.43 | 33.31 | 37.68 | 39.72 | 0 | 14661 |
| handover.byBranch | GET | `/handover/branch/6b2113918e144d2213e7f229` | 91.2 | 40.7 | 66.34 | 81.25 | 83.13 | 0 | 11133 |
| returnReport.byBranch | GET | `/return-report/branch/6b2113918e144d2213e7f229` | 75 | 46.54 | 86.48 | 117.7 | 128.52 | 0 | 10965 |
| auditLogs.list | GET | `/audit-logs` | 33.2 | 116.63 | 143.91 | 147.49 | 147.49 | 0 | 3943 |
| customers.list | GET | `/customers` | 134.8 | 29.15 | 40.39 | 49.31 | 49.82 | 0 | 1242 |
| employees.list | GET | `/employees` | 118.2 | 31.68 | 52.01 | 58.98 | 60.89 | 0 | 1290 |
| bookings.list | GET | `/bookings` | 53.5 | 74.21 | 96.56 | 104.72 | 116.64 | 0 | 23133 |
| bookings.byBranch | GET | `/bookings/branch/6b2113918e144d2213e7f229` | 66.7 | 57.67 | 84.02 | 87.69 | 92.34 | 0 | 29307 |
| contracts.byBranch | GET | `/contracts/branch/6b2113918e144d2213e7f229` | 91.8 | 38.66 | 72.41 | 86.84 | 88.05 | 0 | 8502 |
| billing.invoices | GET | `/billing/invoices` | 65.4 | 60.5 | 76.18 | 79.85 | 83.05 | 0 | 14252 |
| billing.invoicesByBranch | GET | `/billing/invoices/branch/6b2113918e144d2213e7f229` | 79.1 | 46.43 | 76.38 | 94.45 | 94.7 | 0 | 16971 |
| billing.surcharges | GET | `/billing/surcharges` | 56.2 | 71.61 | 92.94 | 114.97 | 126.13 | 0 | 28427 |
| tenants.list | GET | `/tenants` | 152.5 | 26.56 | 35.64 | 41.16 | 50.35 | 0 | 37 |
| subscriptionPlans.list | GET | `/subscription-plans` | 147.4 | 26.69 | 35.34 | 40.64 | 45.69 | 0 | 37 |
| notifications.list | GET | `/notifications` | 169.3 | 22.88 | 34.81 | 47.63 | 48.91 | 0 | 57 |
| notifications.unreadCount | GET | `/notifications/unread-count` | 186.6 | 21.79 | 32.06 | 37.57 | 40.27 | 0 | 1 |
| chat.conversations | GET | `/chat/conversations` | 182.2 | 21.96 | 32.29 | 39.07 | 41.07 | 0 | 2 |
| chat.history | GET | `/chat/history` | 175.6 | 22.49 | 33.59 | 39.27 | 54.76 | 0 | 2 |
| customerSegments.list | GET | `/customer-segments` | 147.8 | 28.3 | 38.82 | 55.54 | 62.73 | 0 | 57 |
| loyaltyPrograms.list | GET | `/loyalty-programs` | 160.5 | 23.67 | 38.53 | 43.79 | 46.56 | 0 | 57 |
| loyaltyTransactions.list | GET | `/loyalty-transactions` | 127.4 | 30.56 | 45.67 | 53.92 | 63.53 | 0 | 57 |
| marketingCampaigns.list | GET | `/marketing-campaigns` | 181.6 | 20.99 | 37.45 | 49.22 | 56.34 | 0 | 57 |
| notificationTemplates.list | GET | `/notification-templates` | 155.1 | 24.45 | 35.18 | 50.3 | 112.45 | 0 | 57 |
| partners.list | GET | `/partners` | 138.1 | 28.21 | 39.2 | 41.54 | 42.18 | 0 | 57 |
| pricingRules.list | GET | `/pricing-rules` | 115 | 31.09 | 64.88 | 80.8 | 100.68 | 0 | 57 |
| users.list | GET | `/users` | 135.7 | 27.37 | 43.38 | 50.17 | 62.32 | 0 | 1306 |
| users.byId | GET | `/users/6b213b8b087767956985babe` | 166.1 | 24.36 | 31.86 | 34.92 | 36.57 | 0 | 312 |
| settings.list | GET | `/settings` | 1231.9 | 3.39 | 5.4 | 7.71 | 11.18 | 2469 (404×2469) | 75 |
