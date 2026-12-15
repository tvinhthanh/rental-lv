# API benchmark — baseline (EMPLOYEE)

- Time: 2026-12-15T13:14:16.047Z
- Target: http://localhost:3001/api
- Git: a293f65 (backend has uncommitted changes)
- Load: 4 concurrent connections, 3s per endpoint (+0.5s warmup)
- Machine: 12th Gen Intel(R) Core(TM) i7-1255U (12 threads, 39.7 GB), Node v22.14.0, win32 10.0.26300

| Endpoint | Method | Path | RPS | p50 ms | p95 ms | p99 ms | max ms | Errors | Avg bytes |
|---|---|---|---:|---:|---:|---:|---:|---:|---:|
| auth.login | POST | `/auth/login` | 11.6 | 324.34 | 459.94 | 488.19 | 488.19 | 0 | 380 |
| auth.me | GET | `/auth/me` | 217.9 | 17.85 | 24.3 | 27.49 | 37.25 | 0 | 324 |
| vehicles.list | GET | `/vehicles` | 547 | 7.51 | 10.28 | 12.22 | 24.09 | 0 | 35971 |
| vehicles.byId | GET | `/vehicles/6b2113918e144d2213e7f244` | 27.1 | 151.51 | 181.81 | 194.42 | 194.42 | 0 | 2385 |
| vehicles.bySlug | GET | `/vehicles/slug/ford-ranger-xls-20l` | 232.7 | 16.26 | 26.08 | 32.64 | 38 | 0 | 3283 |
| vehicles.byBranch | GET | `/vehicles/branch/6b2113918e144d2213e7f229` | 1.7 | 2293.95 | 2327.68 | 2327.68 | 2327.68 | 0 | 5628 |
| branches.list | GET | `/branches` | 65.7 | 22.84 | 198.74 | 1602.1 | 1620.24 | 0 | 1459 |
| branches.byId | GET | `/branches/6b2113918e144d2213e7f229` | 268.8 | 14.12 | 21.01 | 25.94 | 27.31 | 0 | 2943 |
| brands.list | GET | `/brands` | 362.4 | 10.96 | 15.12 | 17 | 21.06 | 0 | 2340 |
| brands.byId | GET | `/brands/6b2113918e144d2213e7f234` | 568 | 6.95 | 9.19 | 10.64 | 12.37 | 0 | 313 |
| vehicleCategories.list | GET | `/vehicle-categories` | 240.5 | 15.93 | 23.31 | 27.79 | 32.43 | 0 | 1737 |
| vehicleCategories.byId | GET | `/vehicle-categories/6b2113918e144d2213e7f22a` | 394.3 | 9.63 | 14.43 | 17.36 | 19.88 | 0 | 3603 |
| priceLists.list | GET | `/price-lists` | 232.9 | 16.88 | 21.55 | 24.52 | 29.17 | 0 | 1470 |
| priceLists.byId | GET | `/price-lists/6b2113918e144d2213e7f239` | 377.6 | 10.31 | 13.8 | 16.42 | 20.54 | 0 | 1923 |
| promotions.list | GET | `/promotions` | 249.5 | 15.69 | 21.14 | 23.09 | 28.73 | 0 | 57 |
| reviews.list | GET | `/reviews` | 259.6 | 14.96 | 21.21 | 23.88 | 25.47 | 0 | 57 |
| pages.list | GET | `/pages` | 235.7 | 16.56 | 23.26 | 31.58 | 53.83 | 0 | 57 |
| blog.posts | GET | `/blog/posts?limit=3&status=PUBLISHED` | 340.3 | 11.38 | 15.85 | 19.73 | 29.84 | 0 | 56 |
| blog.categories | GET | `/blog/categories` | 394.6 | 10.06 | 14.66 | 17.52 | 23.04 | 0 | 57 |
| settings.public | GET | `/settings/public` | 1601.1 | 2.49 | 3.47 | 5.05 | 6.08 | 4806 (404×4806) | 82 |
| vehicleDocuments.list | GET | `/vehicle-documents` | 167.8 | 23.79 | 31.78 | 37.54 | 44.69 | 0 | 11223 |
| maintenance.list | GET | `/maintenance` | 256.5 | 15.06 | 20.95 | 23.07 | 24.94 | 0 | 57 |
| maintenance.byBranch | GET | `/maintenance/branch/6b2113918e144d2213e7f229` | 538.1 | 7.06 | 10.4 | 12.14 | 19.68 | 0 | 2 |
| depositDetails.list | GET | `/deposit-details` | 254.3 | 15.32 | 21.75 | 25.52 | 28.98 | 0 | 57 |
| deposit.byBranch | GET | `/deposit/branch/6b2113918e144d2213e7f229` | 366 | 10.38 | 14.87 | 16.87 | 21.03 | 0 | 22 |
| handover.byBranch | GET | `/handover/branch/6b2113918e144d2213e7f229` | 372 | 10.63 | 14.08 | 15.86 | 19.75 | 0 | 22 |
| returnReport.byBranch | GET | `/return-report/branch/6b2113918e144d2213e7f229` | 358 | 10.86 | 14.85 | 16.3 | 20.19 | 0 | 22 |
| auditLogs.list | GET | `/audit-logs` | 204.5 | 18.61 | 28.1 | 34.08 | 39.05 | 0 | 5879 |
| customers.list | GET | `/customers` | 126.1 | 30.97 | 42.47 | 52.34 | 53.92 | 0 | 1182 |
| employees.list | GET | `/employees` | 87.6 | 45.95 | 54.89 | 58.31 | 62.33 | 0 | 1290 |
| bookings.list | GET | `/bookings` | 130.7 | 31.12 | 41.34 | 45.16 | 48.42 | 0 | 57 |
| bookings.byBranch | GET | `/bookings/branch/6b2113918e144d2213e7f229` | 140.8 | 27.96 | 36.97 | 41.23 | 47.57 | 0 | 22 |
| contracts.byBranch | GET | `/contracts/branch/6b2113918e144d2213e7f229` | 126.8 | 30.86 | 43.37 | 47.59 | 47.89 | 0 | 22 |
| billing.invoices | GET | `/billing/invoices` | 112.1 | 36.34 | 45.22 | 47.4 | 50.11 | 0 | 57 |
| billing.invoicesByBranch | GET | `/billing/invoices/branch/6b2113918e144d2213e7f229` | 137.9 | 28.86 | 37.6 | 43.73 | 62.94 | 0 | 22 |
| billing.surcharges | GET | `/billing/surcharges` | 128.3 | 30.95 | 41.45 | 45.35 | 49.21 | 0 | 57 |
| tenants.list | GET | `/tenants` | 155.5 | 25.62 | 32.96 | 38.7 | 47.23 | 0 | 37 |
| subscriptionPlans.list | GET | `/subscription-plans` | 151.8 | 25.96 | 34.69 | 43.85 | 48.27 | 0 | 37 |
| notifications.list | GET | `/notifications` | 119.5 | 33.71 | 44.22 | 47.61 | 52.72 | 0 | 57 |
| notifications.unreadCount | GET | `/notifications/unread-count` | 158.2 | 25.2 | 32.97 | 38 | 44.94 | 0 | 1 |
| chat.conversations | GET | `/chat/conversations` | 150.6 | 26.5 | 33.81 | 36.56 | 39.33 | 0 | 2 |
| chat.history | GET | `/chat/history` | 151.8 | 26.26 | 36.33 | 40.29 | 49.77 | 0 | 2 |
| customerSegments.list | GET | `/customer-segments` | 155.7 | 25.77 | 31.69 | 34.64 | 38.25 | 0 | 57 |
| loyaltyPrograms.list | GET | `/loyalty-programs` | 113.4 | 34.84 | 44.54 | 49.75 | 62 | 0 | 57 |
| loyaltyTransactions.list | GET | `/loyalty-transactions` | 128.3 | 30.6 | 44.31 | 50.46 | 55.98 | 0 | 57 |
| marketingCampaigns.list | GET | `/marketing-campaigns` | 158.3 | 25.25 | 32.15 | 35.25 | 39.84 | 0 | 57 |
| notificationTemplates.list | GET | `/notification-templates` | 146.4 | 27.07 | 35.13 | 40.83 | 45.24 | 0 | 57 |
| partners.list | GET | `/partners` | 126.2 | 31.12 | 43.35 | 48.63 | 56.36 | 0 | 57 |
| pricingRules.list | GET | `/pricing-rules` | 112.4 | 35.78 | 43.65 | 46.18 | 49.03 | 0 | 57 |
