# API benchmark — ab-original-p2 (ADMIN)

- Time: 2026-12-15T14:32:35.165Z
- Target: http://localhost:3002/api
- Git: a293f65 (backend has uncommitted changes)
- Load: 4 concurrent connections, 2s per endpoint (+0.5s warmup)
- Machine: 12th Gen Intel(R) Core(TM) i7-1255U (12 threads, 39.7 GB), Node v22.14.0, win32 10.0.26300

| Endpoint | Method | Path | RPS | p50 ms | p95 ms | p99 ms | max ms | Errors | Avg bytes |
|---|---|---|---:|---:|---:|---:|---:|---:|---:|
| auth.login | POST | `/auth/login` | 7.4 | 524.79 | 777.44 | 777.44 | 777.44 | 0 | 357 |
| auth.me | GET | `/auth/me` | 142.5 | 27.53 | 34.17 | 42.82 | 52.26 | 0 | 310 |
| vehicles.list | GET | `/vehicles` | 331.1 | 12.52 | 18.83 | 25.63 | 30.55 | 0 | 35975 |
| vehicles.byId | GET | `/vehicles/6b2113918e144d2213e7f244` | 81.5 | 47.94 | 79.71 | 89.02 | 91.54 | 0 | 5852 |
| vehicles.bySlug | GET | `/vehicles/slug/ford-ranger-xls-20l` | 165.1 | 21.91 | 46.8 | 57 | 59.93 | 0 | 3287 |
| vehicles.byBranch | GET | `/vehicles/branch/6b2113918e144d2213e7f229` | 3.3 | 1196.1 | 1225.98 | 1225.98 | 1225.98 | 0 | 5630 |
| branches.list | GET | `/branches` | 90.2 | 41.25 | 72.52 | 91.74 | 106.19 | 0 | 1459 |
| branches.byId | GET | `/branches/6b2113918e144d2213e7f229` | 62.7 | 55.96 | 107.47 | 155.11 | 174.88 | 0 | 6410 |
| brands.list | GET | `/brands` | 11.8 | 94.14 | 1730.4 | 1740.74 | 1740.74 | 0 | 2340 |
| brands.byId | GET | `/brands/6b2113918e144d2213e7f234` | 327.7 | 12.44 | 16.66 | 20.26 | 31.47 | 0 | 313 |
| vehicleCategories.list | GET | `/vehicle-categories` | 202.3 | 19.97 | 28.69 | 33.07 | 40.74 | 0 | 1737 |
| vehicleCategories.byId | GET | `/vehicle-categories/6b2113918e144d2213e7f22a` | 245.1 | 17.14 | 24.24 | 28.01 | 28.97 | 0 | 3603 |
| priceLists.list | GET | `/price-lists` | 207.7 | 19.32 | 28.7 | 33.79 | 35.01 | 0 | 1470 |
| priceLists.byId | GET | `/price-lists/6b2113918e144d2213e7f239` | 223.3 | 17.8 | 21.53 | 23.78 | 28.09 | 0 | 1925 |
| promotions.list | GET | `/promotions` | 269.8 | 14.32 | 20.97 | 23.55 | 27.99 | 0 | 57 |
| reviews.list | GET | `/reviews` | 230.2 | 17.01 | 25.73 | 27.07 | 28.15 | 0 | 57 |
| pages.list | GET | `/pages` | 243.5 | 15.9 | 24.53 | 26.73 | 28.99 | 0 | 57 |
| blog.posts | GET | `/blog/posts?limit=3&status=PUBLISHED` | 266.5 | 15 | 18.77 | 22.15 | 26.32 | 0 | 56 |
| blog.categories | GET | `/blog/categories` | 296.5 | 13.83 | 17.34 | 19.07 | 25.91 | 0 | 57 |
| settings.public | GET | `/settings/public` | 1431.3 | 2.32 | 5.66 | 7.75 | 12.34 | 2865 (404×2865) | 82 |
| vehicleDocuments.list | GET | `/vehicle-documents` | 120.1 | 33.32 | 43.85 | 50.35 | 50.78 | 0 | 11223 |
| maintenance.list | GET | `/maintenance` | 223.1 | 17.57 | 24.74 | 27.73 | 33.85 | 0 | 57 |
| maintenance.byBranch | GET | `/maintenance/branch/6b2113918e144d2213e7f229` | 325.4 | 12.63 | 17.29 | 20.63 | 22.85 | 0 | 2 |
| depositDetails.list | GET | `/deposit-details` | 160.7 | 25.43 | 34.44 | 38.54 | 43.4 | 0 | 2573 |
| deposit.byBranch | GET | `/deposit/branch/6b2113918e144d2213e7f229` | 84.8 | 49.78 | 61.19 | 64.75 | 64.84 | 0 | 14661 |
| handover.byBranch | GET | `/handover/branch/6b2113918e144d2213e7f229` | 91.7 | 45.42 | 54.67 | 56.9 | 58.83 | 0 | 11133 |
| returnReport.byBranch | GET | `/return-report/branch/6b2113918e144d2213e7f229` | 112.6 | 36.58 | 52.79 | 56.09 | 57.24 | 0 | 10965 |
| auditLogs.list | GET | `/audit-logs` | 58.3 | 66.62 | 84.31 | 89.03 | 94.18 | 0 | 3943 |
| customers.list | GET | `/customers` | 124.7 | 32.19 | 40.5 | 42.46 | 43.5 | 0 | 1242 |
| employees.list | GET | `/employees` | 127.2 | 29.22 | 48.98 | 56.85 | 60.12 | 0 | 1290 |
| bookings.list | GET | `/bookings` | 47.3 | 84.93 | 100.22 | 104.77 | 104.77 | 0 | 23133 |
| bookings.byBranch | GET | `/bookings/branch/6b2113918e144d2213e7f229` | 58.5 | 67.2 | 92.95 | 98.42 | 99.09 | 0 | 29307 |
| contracts.byBranch | GET | `/contracts/branch/6b2113918e144d2213e7f229` | 96.8 | 37.17 | 66.31 | 71.13 | 73.75 | 0 | 8502 |
| billing.invoices | GET | `/billing/invoices` | 60.9 | 68.56 | 82.03 | 83.75 | 86.04 | 0 | 14252 |
| billing.invoicesByBranch | GET | `/billing/invoices/branch/6b2113918e144d2213e7f229` | 62.8 | 65.8 | 82.92 | 87.07 | 87.87 | 0 | 16971 |
| billing.surcharges | GET | `/billing/surcharges` | 53.9 | 75.98 | 91.72 | 97.2 | 103.58 | 0 | 28427 |
| tenants.list | GET | `/tenants` | 148.1 | 27.06 | 37.41 | 46.57 | 58.31 | 0 | 37 |
| subscriptionPlans.list | GET | `/subscription-plans` | 165.1 | 25.43 | 32.59 | 38.16 | 40.35 | 0 | 37 |
| notifications.list | GET | `/notifications` | 149.1 | 26 | 37.53 | 42.7 | 43.67 | 0 | 57 |
| notifications.unreadCount | GET | `/notifications/unread-count` | 216 | 17.59 | 29.08 | 39.55 | 41.77 | 0 | 1 |
| chat.conversations | GET | `/chat/conversations` | 173.2 | 23.26 | 29.54 | 32.27 | 35.28 | 0 | 2 |
| chat.history | GET | `/chat/history` | 183.9 | 22.55 | 29.64 | 33.83 | 36.92 | 0 | 2 |
| customerSegments.list | GET | `/customer-segments` | 147.9 | 26.83 | 36.14 | 40.4 | 41.3 | 0 | 57 |
| loyaltyPrograms.list | GET | `/loyalty-programs` | 139.1 | 28.17 | 39.84 | 43.64 | 47.77 | 0 | 57 |
| loyaltyTransactions.list | GET | `/loyalty-transactions` | 135.6 | 29.98 | 37.96 | 39.05 | 42.42 | 0 | 57 |
| marketingCampaigns.list | GET | `/marketing-campaigns` | 166.5 | 25.57 | 32.67 | 38.67 | 50.94 | 0 | 57 |
| notificationTemplates.list | GET | `/notification-templates` | 168.4 | 24.09 | 32.92 | 36.48 | 44.51 | 0 | 57 |
| partners.list | GET | `/partners` | 150.6 | 23.61 | 44.51 | 71.08 | 112.22 | 0 | 57 |
| pricingRules.list | GET | `/pricing-rules` | 126.6 | 29.03 | 48.21 | 65.56 | 78.76 | 0 | 57 |
| users.list | GET | `/users` | 116 | 33.69 | 49.97 | 60.02 | 64.7 | 0 | 1306 |
| users.byId | GET | `/users/6b213b8b087767956985babe` | 148.1 | 27 | 35.6 | 39.87 | 40.92 | 0 | 312 |
| settings.list | GET | `/settings` | 1016.1 | 3.81 | 7.19 | 9.84 | 21.63 | 2035 (404×2035) | 75 |
