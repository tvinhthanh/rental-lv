# API benchmark — ab-current-p2 (ADMIN)

- Time: 2026-12-15T14:34:47.681Z
- Target: http://localhost:3001/api
- Git: a293f65 (backend has uncommitted changes)
- Load: 4 concurrent connections, 2s per endpoint (+0.5s warmup)
- Machine: 12th Gen Intel(R) Core(TM) i7-1255U (12 threads, 39.7 GB), Node v22.14.0, win32 10.0.26300

| Endpoint | Method | Path | RPS | p50 ms | p95 ms | p99 ms | max ms | Errors | Avg bytes |
|---|---|---|---:|---:|---:|---:|---:|---:|---:|
| auth.login | POST | `/auth/login` | 7.7 | 516.85 | 878.81 | 878.81 | 878.81 | 0 | 357 |
| auth.me | GET | `/auth/me` | 150.5 | 24.48 | 40.36 | 49.98 | 53.63 | 0 | 236 |
| vehicles.list | GET | `/vehicles` | 335.5 | 11.79 | 21.86 | 26.68 | 31.02 | 0 | 35975 |
| vehicles.byId | GET | `/vehicles/6b2113918e144d2213e7f244` | 106.3 | 37.28 | 52.29 | 74.13 | 93.53 | 0 | 5852 |
| vehicles.bySlug | GET | `/vehicles/slug/ford-ranger-xls-20l` | 480.9 | 8.21 | 14.19 | 16.56 | 20.23 | 0 | 3287 |
| vehicles.byBranch | GET | `/vehicles/branch/6b2113918e144d2213e7f229` | 162 | 24.13 | 36.19 | 40.67 | 42.77 | 0 | 5630 |
| branches.list | GET | `/branches` | 265 | 15.51 | 20.39 | 24.42 | 27.65 | 0 | 1459 |
| branches.byId | GET | `/branches/6b2113918e144d2213e7f229` | 149.4 | 27.22 | 32.93 | 39.76 | 41.22 | 0 | 6410 |
| brands.list | GET | `/brands` | 312.5 | 11.7 | 21.39 | 26.48 | 31.89 | 0 | 2340 |
| brands.byId | GET | `/brands/6b2113918e144d2213e7f234` | 315.5 | 12.5 | 18.2 | 22.01 | 58.34 | 0 | 313 |
| vehicleCategories.list | GET | `/vehicle-categories` | 219.5 | 16.72 | 28.05 | 32.11 | 36.43 | 0 | 1737 |
| vehicleCategories.byId | GET | `/vehicle-categories/6b2113918e144d2213e7f22a` | 188.7 | 21.22 | 27.31 | 30.59 | 30.83 | 0 | 3603 |
| priceLists.list | GET | `/price-lists` | 198.3 | 19.47 | 29.86 | 34.66 | 37.6 | 0 | 1470 |
| priceLists.byId | GET | `/price-lists/6b2113918e144d2213e7f239` | 221.3 | 18.12 | 24.61 | 29.91 | 32.81 | 0 | 1925 |
| promotions.list | GET | `/promotions` | 220.4 | 18.07 | 25.91 | 29.97 | 34.32 | 0 | 57 |
| reviews.list | GET | `/reviews` | 250.4 | 14.68 | 26.03 | 29.43 | 32.82 | 0 | 57 |
| pages.list | GET | `/pages` | 248.2 | 15.41 | 24.05 | 31.56 | 36.29 | 0 | 57 |
| blog.posts | GET | `/blog/posts?limit=3&status=PUBLISHED` | 368.1 | 9.55 | 17.63 | 37.85 | 54.06 | 0 | 56 |
| blog.categories | GET | `/blog/categories` | 439.9 | 7.58 | 18.17 | 25.25 | 34.27 | 0 | 57 |
| settings.public | GET | `/settings/public` | 354.6 | 10.13 | 16.29 | 19.57 | 129.18 | 0 | 204 |
| vehicleDocuments.list | GET | `/vehicle-documents` | 156 | 24.41 | 35.28 | 69.7 | 79.46 | 0 | 11223 |
| maintenance.list | GET | `/maintenance` | 127.5 | 31.17 | 40.82 | 47.13 | 55.43 | 0 | 57 |
| maintenance.byBranch | GET | `/maintenance/branch/6b2113918e144d2213e7f229` | 312.2 | 12.67 | 16.27 | 18.07 | 20.57 | 0 | 2 |
| depositDetails.list | GET | `/deposit-details` | 183.8 | 21.57 | 25.51 | 27.31 | 30.89 | 0 | 2573 |
| deposit.byBranch | GET | `/deposit/branch/6b2113918e144d2213e7f229` | 107.7 | 34.84 | 47.92 | 74.64 | 82.08 | 0 | 14661 |
| handover.byBranch | GET | `/handover/branch/6b2113918e144d2213e7f229` | 131.5 | 29.82 | 34.78 | 37.23 | 39.2 | 0 | 11133 |
| returnReport.byBranch | GET | `/return-report/branch/6b2113918e144d2213e7f229` | 141.6 | 27.86 | 32.45 | 38.52 | 42.17 | 0 | 10965 |
| auditLogs.list | GET | `/audit-logs` | 40.2 | 98.49 | 112.19 | 123.87 | 123.87 | 0 | 3943 |
| customers.list | GET | `/customers` | 171.8 | 21.62 | 32.76 | 36.73 | 41.07 | 0 | 1242 |
| employees.list | GET | `/employees` | 171.2 | 23.11 | 26.94 | 28.57 | 32.83 | 0 | 1216 |
| bookings.list | GET | `/bookings` | 88.9 | 44.51 | 49.19 | 51.59 | 52.09 | 0 | 23133 |
| bookings.byBranch | GET | `/bookings/branch/6b2113918e144d2213e7f229` | 92.8 | 40.31 | 64.26 | 93.06 | 101.97 | 0 | 29307 |
| contracts.byBranch | GET | `/contracts/branch/6b2113918e144d2213e7f229` | 87 | 44.2 | 61.21 | 80.8 | 90.15 | 0 | 8502 |
| billing.invoices | GET | `/billing/invoices` | 82.1 | 47.02 | 58.33 | 64.06 | 66.69 | 0 | 14252 |
| billing.invoicesByBranch | GET | `/billing/invoices/branch/6b2113918e144d2213e7f229` | 113.6 | 34.85 | 38.9 | 40.58 | 42.99 | 0 | 16971 |
| billing.surcharges | GET | `/billing/surcharges` | 94 | 41.7 | 46.52 | 53.46 | 56.59 | 0 | 28427 |
| tenants.list | GET | `/tenants` | 295.9 | 12.8 | 19.72 | 23.78 | 35.44 | 0 | 37 |
| subscriptionPlans.list | GET | `/subscription-plans` | 332.4 | 11.87 | 14.9 | 17.93 | 24.31 | 0 | 37 |
| notifications.list | GET | `/notifications` | 221.3 | 17.9 | 21.16 | 22.53 | 26.63 | 0 | 57 |
| notifications.unreadCount | GET | `/notifications/unread-count` | 398.5 | 9.98 | 12.36 | 13.77 | 17.15 | 0 | 1 |
| chat.conversations | GET | `/chat/conversations` | 343.2 | 11.14 | 16.5 | 21.25 | 26.7 | 0 | 2 |
| chat.history | GET | `/chat/history` | 382.2 | 10.32 | 12.81 | 13.8 | 15.6 | 0 | 2 |
| customerSegments.list | GET | `/customer-segments` | 308.8 | 12.93 | 15.58 | 18.16 | 19.65 | 0 | 57 |
| loyaltyPrograms.list | GET | `/loyalty-programs` | 201.4 | 19.65 | 23.09 | 25.31 | 26.46 | 0 | 57 |
| loyaltyTransactions.list | GET | `/loyalty-transactions` | 163 | 22.9 | 34.84 | 69.64 | 78.81 | 0 | 57 |
| marketingCampaigns.list | GET | `/marketing-campaigns` | 300.1 | 13.21 | 16.57 | 19.59 | 25.42 | 0 | 57 |
| notificationTemplates.list | GET | `/notification-templates` | 307 | 12.97 | 16.36 | 17.7 | 20.19 | 0 | 57 |
| partners.list | GET | `/partners` | 188.2 | 21 | 24.83 | 26.82 | 30.78 | 0 | 57 |
| pricingRules.list | GET | `/pricing-rules` | 200.1 | 19.09 | 26.7 | 30.56 | 51.2 | 0 | 57 |
| users.list | GET | `/users` | 194 | 20.22 | 25.23 | 27.71 | 30.11 | 0 | 1010 |
| users.byId | GET | `/users/6b213b8b087767956985babe` | 316.4 | 11.85 | 20.43 | 24.73 | 30.48 | 0 | 238 |
| settings.list | GET | `/settings` | 309.5 | 12.14 | 18.55 | 21.62 | 23.7 | 0 | 383 |
