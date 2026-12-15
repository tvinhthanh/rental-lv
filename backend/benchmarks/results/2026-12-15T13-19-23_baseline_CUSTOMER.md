# API benchmark — baseline (CUSTOMER)

- Time: 2026-12-15T13:19:23.990Z
- Target: http://localhost:3001/api
- Git: a293f65 (backend has uncommitted changes)
- Load: 4 concurrent connections, 3s per endpoint (+0.5s warmup)
- Machine: 12th Gen Intel(R) Core(TM) i7-1255U (12 threads, 39.7 GB), Node v22.14.0, win32 10.0.26300

| Endpoint | Method | Path | RPS | p50 ms | p95 ms | p99 ms | max ms | Errors | Avg bytes |
|---|---|---|---:|---:|---:|---:|---:|---:|---:|
| auth.login | POST | `/auth/login` | 10.8 | 362.76 | 669.64 | 671.4 | 671.4 | 0 | 368 |
| auth.me | GET | `/auth/me` | 156.5 | 25.11 | 32.78 | 34.66 | 36.41 | 0 | 312 |
| vehicles.list | GET | `/vehicles` | 385.7 | 9.74 | 17.54 | 23.05 | 29.03 | 0 | 35973 |
| vehicles.byId | GET | `/vehicles/6b2113918e144d2213e7f244` | 43.1 | 82.43 | 185.23 | 220.29 | 224.3 | 0 | 2385 |
| vehicles.bySlug | GET | `/vehicles/slug/ford-ranger-xls-20l` | 106.2 | 36.13 | 61.26 | 84.13 | 106.57 | 0 | 3285 |
| vehicles.byBranch | GET | `/vehicles/branch/6b2113918e144d2213e7f229` | 1.8 | 1795.45 | 2733.91 | 2733.91 | 2733.91 | 0 | 5628 |
| branches.list | GET | `/branches` | 117 | 27.02 | 87.19 | 118.84 | 154.32 | 0 | 1459 |
| branches.byId | GET | `/branches/6b2113918e144d2213e7f229` | 123.1 | 21.19 | 92.76 | 233.02 | 284.8 | 0 | 2943 |
| brands.list | GET | `/brands` | 287.8 | 12.92 | 23.51 | 31.59 | 45.7 | 0 | 2340 |
| brands.byId | GET | `/brands/6b2113918e144d2213e7f234` | 301 | 11.71 | 20.12 | 43.69 | 102.72 | 0 | 313 |
| vehicleCategories.list | GET | `/vehicle-categories` | 186.6 | 20.59 | 30.59 | 38.68 | 48.43 | 0 | 1737 |
| vehicleCategories.byId | GET | `/vehicle-categories/6b2113918e144d2213e7f22a` | 235.3 | 16.25 | 24.47 | 31.25 | 39.4 | 0 | 3603 |
| priceLists.list | GET | `/price-lists` | 269.6 | 14.49 | 19.39 | 23.05 | 30.43 | 0 | 1470 |
| priceLists.byId | GET | `/price-lists/6b2113918e144d2213e7f239` | 500 | 7.36 | 12.26 | 13.85 | 19.75 | 0 | 1923 |
| promotions.list | GET | `/promotions` | 220 | 16.84 | 29.78 | 35.89 | 39.74 | 0 | 57 |
| reviews.list | GET | `/reviews` | 284.7 | 13.56 | 18.36 | 22.3 | 26.79 | 0 | 57 |
| pages.list | GET | `/pages` | 284.6 | 13.45 | 18.97 | 22.29 | 31.4 | 0 | 57 |
| blog.posts | GET | `/blog/posts?limit=3&status=PUBLISHED` | 469.7 | 8.02 | 12.8 | 17.99 | 26.43 | 0 | 56 |
| blog.categories | GET | `/blog/categories` | 483.6 | 7.92 | 11.75 | 15.66 | 21.22 | 0 | 57 |
| settings.public | GET | `/settings/public` | 2254.3 | 1.5 | 3.65 | 5.87 | 12.81 | 6765 (404×6765) | 82 |
| vehicleDocuments.list | GET | `/vehicle-documents` | 159.5 | 24.87 | 30.73 | 34.04 | 36.8 | 0 | 11223 |
| maintenance.list | GET | `/maintenance` | 238.8 | 16.26 | 21.27 | 23.6 | 27.58 | 0 | 57 |
| maintenance.byBranch | GET | `/maintenance/branch/6b2113918e144d2213e7f229` | 675.8 | 5.59 | 8.52 | 10.89 | 15.03 | 0 | 2 |
| depositDetails.list | GET | `/deposit-details` | 303.2 | 12.86 | 16.75 | 18.83 | 22.6 | 0 | 57 |
| deposit.byBranch | GET | `/deposit/branch/6b2113918e144d2213e7f229` | 337.9 | 10.89 | 19.06 | 24.63 | 40.15 | 0 | 22 |
| handover.byBranch | GET | `/handover/branch/6b2113918e144d2213e7f229` | 360.1 | 10.42 | 15.98 | 23.57 | 33.7 | 0 | 22 |
| returnReport.byBranch | GET | `/return-report/branch/6b2113918e144d2213e7f229` | 335.2 | 10.95 | 17 | 33.24 | 59.26 | 0 | 22 |
| auditLogs.list | GET | `/audit-logs` | 76.6 | 51.37 | 66.29 | 80.3 | 93.84 | 0 | 5882 |
| customers.list | GET | `/customers` | 151.8 | 25.07 | 34.97 | 40.67 | 64.17 | 0 | 1182 |
| employees.list | GET | `/employees` | 132 | 29.59 | 38.08 | 45.57 | 51.21 | 0 | 1290 |
| bookings.list | GET | `/bookings` | 153.6 | 25.05 | 33.7 | 44.52 | 52.83 | 0 | 57 |
| bookings.byBranch | GET | `/bookings/branch/6b2113918e144d2213e7f229` | 181.4 | 20.81 | 30.69 | 46.45 | 63.6 | 0 | 22 |
| contracts.byBranch | GET | `/contracts/branch/6b2113918e144d2213e7f229` | 140.7 | 25.9 | 43.94 | 49.53 | 54.44 | 0 | 22 |
| billing.invoices | GET | `/billing/invoices` | 149.4 | 25.61 | 35.42 | 39.69 | 48.93 | 0 | 57 |
| billing.invoicesByBranch | GET | `/billing/invoices/branch/6b2113918e144d2213e7f229` | 182 | 21.31 | 29.5 | 34.56 | 38.9 | 0 | 22 |
| billing.surcharges | GET | `/billing/surcharges` | 120.3 | 31.68 | 46.9 | 53.71 | 63.35 | 0 | 57 |
| tenants.list | GET | `/tenants` | 107.8 | 32.93 | 64.99 | 86.01 | 100.59 | 0 | 37 |
| subscriptionPlans.list | GET | `/subscription-plans` | 159.1 | 23.75 | 36.85 | 41.31 | 45.09 | 0 | 37 |
| notifications.list | GET | `/notifications` | 165.3 | 23.4 | 29.95 | 35.11 | 38.02 | 0 | 57 |
| notifications.unreadCount | GET | `/notifications/unread-count` | 207.2 | 18.42 | 29.35 | 34.55 | 44.17 | 0 | 1 |
| chat.conversations | GET | `/chat/conversations` | 216.8 | 17.78 | 24.48 | 32.04 | 39.94 | 0 | 2 |
| chat.history | GET | `/chat/history` | 157.6 | 21.88 | 44.43 | 54.43 | 72.73 | 0 | 2 |
