# API benchmark — after-fixes (ADMIN)

- Time: 2026-12-15T14:17:40.817Z
- Target: http://localhost:3001/api
- Git: a293f65 (backend has uncommitted changes)
- Load: 4 concurrent connections, 3s per endpoint (+0.5s warmup)
- Machine: 12th Gen Intel(R) Core(TM) i7-1255U (12 threads, 39.7 GB), Node v22.14.0, win32 10.0.26300

| Endpoint | Method | Path | RPS | p50 ms | p95 ms | p99 ms | max ms | Errors | Avg bytes |
|---|---|---|---:|---:|---:|---:|---:|---:|---:|
| auth.login | POST | `/auth/login` | 6.1 | 666.07 | 896.37 | 1000.49 | 1000.49 | 0 | 357 |
| auth.me | GET | `/auth/me` | 157.3 | 25.01 | 38.91 | 45.13 | 58.63 | 0 | 236 |
| vehicles.list | GET | `/vehicles` | 222 | 18.14 | 28.66 | 34.23 | 57.53 | 0 | 35975 |
| vehicles.byId | GET | `/vehicles/6b2113918e144d2213e7f244` | 118.9 | 31.07 | 52.39 | 60.58 | 66.77 | 0 | 5852 |
| vehicles.bySlug | GET | `/vehicles/slug/ford-ranger-xls-20l` | 561.2 | 6.01 | 14.42 | 20.09 | 36.58 | 0 | 3287 |
| vehicles.byBranch | GET | `/vehicles/branch/6b2113918e144d2213e7f229` | 147.7 | 25.28 | 45.13 | 75.92 | 119.04 | 0 | 5630 |
| branches.list | GET | `/branches` | 286.6 | 14.15 | 19.7 | 25.2 | 45.95 | 0 | 1459 |
| branches.byId | GET | `/branches/6b2113918e144d2213e7f229` | 153.1 | 27.27 | 38.99 | 43.05 | 43.56 | 0 | 6410 |
| brands.list | GET | `/brands` | 338.7 | 10.55 | 19.35 | 28.3 | 36.18 | 0 | 2340 |
| brands.byId | GET | `/brands/6b2113918e144d2213e7f234` | 282.8 | 14.13 | 20.16 | 30.9 | 38.33 | 0 | 313 |
| vehicleCategories.list | GET | `/vehicle-categories` | 199.7 | 17.76 | 32.89 | 38.57 | 44.28 | 0 | 1737 |
| vehicleCategories.byId | GET | `/vehicle-categories/6b2113918e144d2213e7f22a` | 242.2 | 15.22 | 27.36 | 29.35 | 39.63 | 0 | 3603 |
| priceLists.list | GET | `/price-lists` | 218.7 | 17.22 | 26.87 | 30.75 | 35.25 | 0 | 1470 |
| priceLists.byId | GET | `/price-lists/6b2113918e144d2213e7f239` | 244.3 | 15.25 | 26.94 | 32.88 | 53.84 | 0 | 1925 |
| promotions.list | GET | `/promotions` | 222.4 | 16.79 | 27.92 | 35.8 | 53.59 | 0 | 57 |
| reviews.list | GET | `/reviews` | 245.7 | 15.33 | 23.96 | 29.13 | 38.99 | 0 | 57 |
| pages.list | GET | `/pages` | 234.9 | 16.12 | 25.95 | 28.82 | 32.18 | 0 | 57 |
| blog.posts | GET | `/blog/posts?limit=3&status=PUBLISHED` | 287 | 14.07 | 21.13 | 27.62 | 33.8 | 0 | 56 |
| blog.categories | GET | `/blog/categories` | 296.3 | 13.35 | 20.32 | 27.54 | 33.05 | 0 | 57 |
| settings.public | GET | `/settings/public` | 293.1 | 13.28 | 20.2 | 26.01 | 30.42 | 0 | 204 |
| vehicleDocuments.list | GET | `/vehicle-documents` | 123.4 | 32.93 | 44.79 | 52.55 | 54.78 | 0 | 11223 |
| maintenance.list | GET | `/maintenance` | 144.2 | 25.65 | 45.15 | 53 | 63.47 | 0 | 57 |
| maintenance.byBranch | GET | `/maintenance/branch/6b2113918e144d2213e7f229` | 179.5 | 19.99 | 35.18 | 51.42 | 71.02 | 0 | 2 |
| depositDetails.list | GET | `/deposit-details` | 132.5 | 28.88 | 42.14 | 56.83 | 64.39 | 0 | 2573 |
| deposit.byBranch | GET | `/deposit/branch/6b2113918e144d2213e7f229` | 62 | 66.67 | 88.56 | 98.07 | 108.46 | 0 | 14661 |
| handover.byBranch | GET | `/handover/branch/6b2113918e144d2213e7f229` | 116.8 | 30.04 | 55.7 | 71.05 | 89.24 | 0 | 11133 |
| returnReport.byBranch | GET | `/return-report/branch/6b2113918e144d2213e7f229` | 86.6 | 40.57 | 75.23 | 85.6 | 91.6 | 0 | 10965 |
| auditLogs.list | GET | `/audit-logs` | 60 | 65.01 | 79.26 | 86.91 | 88.12 | 0 | 9361 |
| customers.list | GET | `/customers` | 143.9 | 26.1 | 42.34 | 48.24 | 56.59 | 0 | 1242 |
| employees.list | GET | `/employees` | 126.1 | 29.17 | 50.8 | 60.55 | 73.85 | 0 | 1216 |
| bookings.list | GET | `/bookings` | 55 | 72.33 | 97.54 | 107.23 | 112.41 | 0 | 23133 |
| bookings.byBranch | GET | `/bookings/branch/6b2113918e144d2213e7f229` | 62.4 | 63.68 | 91.37 | 99.71 | 99.76 | 0 | 29307 |
| contracts.byBranch | GET | `/contracts/branch/6b2113918e144d2213e7f229` | 74.5 | 55.97 | 66.89 | 69.6 | 74.34 | 0 | 8502 |
| billing.invoices | GET | `/billing/invoices` | 86.9 | 43.98 | 70.35 | 83.79 | 84.66 | 0 | 14252 |
| billing.invoicesByBranch | GET | `/billing/invoices/branch/6b2113918e144d2213e7f229` | 71.9 | 55.78 | 79.31 | 90.95 | 97.46 | 0 | 16971 |
| billing.surcharges | GET | `/billing/surcharges` | 73.2 | 53.21 | 70.15 | 79.25 | 88.62 | 0 | 28427 |
| tenants.list | GET | `/tenants` | 123.7 | 29.89 | 56.06 | 82.39 | 87.06 | 0 | 37 |
| subscriptionPlans.list | GET | `/subscription-plans` | 152.7 | 23.28 | 52.21 | 67.5 | 90.99 | 0 | 37 |
| notifications.list | GET | `/notifications` | 139.5 | 28.47 | 38.05 | 49.79 | 52.76 | 0 | 57 |
| notifications.unreadCount | GET | `/notifications/unread-count` | 187.1 | 19.75 | 33.9 | 53.3 | 59.94 | 0 | 1 |
| chat.conversations | GET | `/chat/conversations` | 159.3 | 25.42 | 35.56 | 52.48 | 72.15 | 0 | 2 |
| chat.history | GET | `/chat/history` | 159.1 | 25.23 | 34.88 | 37.5 | 41.37 | 0 | 2 |
| customerSegments.list | GET | `/customer-segments` | 197.2 | 19.16 | 30.8 | 36.2 | 42.1 | 0 | 57 |
| loyaltyPrograms.list | GET | `/loyalty-programs` | 130.4 | 30.4 | 41.94 | 47.15 | 51.28 | 0 | 57 |
| loyaltyTransactions.list | GET | `/loyalty-transactions` | 125.5 | 31.79 | 44.83 | 52.44 | 57.13 | 0 | 57 |
| marketingCampaigns.list | GET | `/marketing-campaigns` | 149.4 | 28.55 | 36.93 | 40.96 | 43.25 | 0 | 57 |
| notificationTemplates.list | GET | `/notification-templates` | 152.1 | 27.06 | 36.25 | 44.95 | 62.29 | 0 | 57 |
| partners.list | GET | `/partners` | 131.4 | 30.62 | 41.16 | 44.34 | 50.24 | 0 | 57 |
| pricingRules.list | GET | `/pricing-rules` | 144.8 | 25.78 | 45.86 | 52.49 | 57.86 | 0 | 57 |
| users.list | GET | `/users` | 157.1 | 23.06 | 41.94 | 50.12 | 56.34 | 0 | 1010 |
| users.byId | GET | `/users/6b213b8b087767956985babe` | 158.4 | 25.29 | 36.89 | 47.88 | 58.88 | 0 | 238 |
| settings.list | GET | `/settings` | 149.9 | 27.49 | 37.76 | 44.95 | 52.35 | 0 | 383 |
