# API benchmark — after-fixes (EMPLOYEE)

- Time: 2026-12-15T14:20:28.131Z
- Target: http://localhost:3001/api
- Git: a293f65 (backend has uncommitted changes)
- Load: 4 concurrent connections, 3s per endpoint (+0.5s warmup)
- Machine: 12th Gen Intel(R) Core(TM) i7-1255U (12 threads, 39.7 GB), Node v22.14.0, win32 10.0.26300

| Endpoint | Method | Path | RPS | p50 ms | p95 ms | p99 ms | max ms | Errors | Avg bytes |
|---|---|---|---:|---:|---:|---:|---:|---:|---:|
| auth.login | POST | `/auth/login` | 5.8 | 673.46 | 1022.19 | 1022.19 | 1022.19 | 0 | 380 |
| auth.me | GET | `/auth/me` | 170.3 | 23.11 | 34.56 | 39.58 | 45.44 | 0 | 250 |
| vehicles.list | GET | `/vehicles` | 302.3 | 12.88 | 18.09 | 24.58 | 45.06 | 0 | 35975 |
| vehicles.byId | GET | `/vehicles/6b2113918e144d2213e7f244` | 89.3 | 41.6 | 66.55 | 108.06 | 112.89 | 0 | 5852 |
| vehicles.bySlug | GET | `/vehicles/slug/ford-ranger-xls-20l` | 634.3 | 5.3 | 13.07 | 17.84 | 41.19 | 0 | 3287 |
| vehicles.byBranch | GET | `/vehicles/branch/6b2113918e144d2213e7f229` | 212.9 | 17.69 | 25.52 | 27.53 | 30.76 | 0 | 5630 |
| branches.list | GET | `/branches` | 570.2 | 6.84 | 9.15 | 10.58 | 12.39 | 0 | 1459 |
| branches.byId | GET | `/branches/6b2113918e144d2213e7f229` | 245.3 | 15.5 | 23.75 | 34.81 | 44.22 | 0 | 6410 |
| brands.list | GET | `/brands` | 461.5 | 8.4 | 11.93 | 15.35 | 18.43 | 0 | 2340 |
| brands.byId | GET | `/brands/6b2113918e144d2213e7f234` | 608.7 | 6.23 | 9.97 | 12.59 | 14.91 | 0 | 313 |
| vehicleCategories.list | GET | `/vehicle-categories` | 246.7 | 15.72 | 21.61 | 24.89 | 49.13 | 0 | 1737 |
| vehicleCategories.byId | GET | `/vehicle-categories/6b2113918e144d2213e7f22a` | 405.6 | 9.16 | 16.81 | 21.66 | 29.94 | 0 | 3603 |
| priceLists.list | GET | `/price-lists` | 244.6 | 15.44 | 20.53 | 23.79 | 132.53 | 0 | 1470 |
| priceLists.byId | GET | `/price-lists/6b2113918e144d2213e7f239` | 417 | 9.06 | 13.57 | 18.87 | 34.35 | 0 | 1925 |
| promotions.list | GET | `/promotions` | 269.7 | 14.06 | 21.53 | 25.84 | 36.57 | 0 | 57 |
| reviews.list | GET | `/reviews` | 238.1 | 16.36 | 21.83 | 24.98 | 31.03 | 0 | 57 |
| pages.list | GET | `/pages` | 274.7 | 13.5 | 20.8 | 26.42 | 53.09 | 0 | 57 |
| blog.posts | GET | `/blog/posts?limit=3&status=PUBLISHED` | 510.7 | 7.24 | 11.73 | 17 | 46.16 | 0 | 56 |
| blog.categories | GET | `/blog/categories` | 559.4 | 6.36 | 13.43 | 21.17 | 34.22 | 0 | 57 |
| settings.public | GET | `/settings/public` | 549.3 | 6.6 | 11.65 | 18.74 | 26.1 | 0 | 204 |
| vehicleDocuments.list | GET | `/vehicle-documents` | 216.6 | 17.51 | 25.41 | 34.56 | 43.05 | 0 | 11223 |
| maintenance.list | GET | `/maintenance` | 131.5 | 26.19 | 54.64 | 70.85 | 83.52 | 0 | 57 |
| maintenance.byBranch | GET | `/maintenance/branch/6b2113918e144d2213e7f229` | 222.4 | 17.4 | 22.87 | 25.92 | 34.2 | 0 | 2 |
| depositDetails.list | GET | `/deposit-details` | 144.2 | 26.73 | 36.53 | 41.79 | 44.59 | 0 | 2573 |
| deposit.byBranch | GET | `/deposit/branch/6b2113918e144d2213e7f229` | 77.3 | 48.59 | 73.68 | 79.69 | 81.42 | 0 | 14661 |
| handover.byBranch | GET | `/handover/branch/6b2113918e144d2213e7f229` | 95.4 | 40.95 | 53.92 | 59.51 | 60.55 | 0 | 11133 |
| returnReport.byBranch | GET | `/return-report/branch/6b2113918e144d2213e7f229` | 88.5 | 43.78 | 56.4 | 65.08 | 71.48 | 0 | 10965 |
| customers.list | GET | `/customers` | 126.8 | 30.01 | 46.21 | 52.73 | 59.8 | 0 | 1242 |
| employees.list | GET | `/employees` | 123.5 | 30.58 | 44.3 | 51.6 | 54.01 | 0 | 1216 |
| bookings.list | GET | `/bookings` | 76.3 | 51.93 | 57.83 | 60.74 | 62.26 | 0 | 23133 |
| bookings.byBranch | GET | `/bookings/branch/6b2113918e144d2213e7f229` | 76.9 | 50.01 | 67.63 | 86.62 | 90.92 | 0 | 29307 |
| contracts.byBranch | GET | `/contracts/branch/6b2113918e144d2213e7f229` | 102.9 | 38.25 | 45.88 | 47.97 | 48.84 | 0 | 8502 |
| billing.invoices | GET | `/billing/invoices` | 79.8 | 45.37 | 71.61 | 80.87 | 85.86 | 0 | 14252 |
| billing.invoicesByBranch | GET | `/billing/invoices/branch/6b2113918e144d2213e7f229` | 86.5 | 45.46 | 53.69 | 59.8 | 63.96 | 0 | 16971 |
| billing.surcharges | GET | `/billing/surcharges` | 79.4 | 49.9 | 57.52 | 63.52 | 66.78 | 0 | 28427 |
| subscriptionPlans.list | GET | `/subscription-plans` | 211.3 | 17.71 | 28.63 | 36.99 | 43.2 | 0 | 37 |
| notifications.list | GET | `/notifications` | 145.9 | 27 | 34.15 | 39.75 | 41.87 | 0 | 57 |
| notifications.unreadCount | GET | `/notifications/unread-count` | 237.6 | 16.73 | 20.59 | 22.06 | 23.57 | 0 | 1 |
| chat.conversations | GET | `/chat/conversations` | 214.8 | 16.9 | 28.32 | 36.47 | 40.64 | 0 | 2 |
| chat.history | GET | `/chat/history` | 208.7 | 18.53 | 25.17 | 28.32 | 52.2 | 0 | 2 |
| customerSegments.list | GET | `/customer-segments` | 217.2 | 17.9 | 23.82 | 27.36 | 35.21 | 0 | 57 |
| loyaltyPrograms.list | GET | `/loyalty-programs` | 138.1 | 28.27 | 42.21 | 50.53 | 55.62 | 0 | 57 |
| loyaltyTransactions.list | GET | `/loyalty-transactions` | 156.3 | 24.88 | 33.18 | 37.45 | 39.66 | 0 | 57 |
| marketingCampaigns.list | GET | `/marketing-campaigns` | 198.8 | 19.16 | 29.23 | 35.96 | 46.68 | 0 | 57 |
| notificationTemplates.list | GET | `/notification-templates` | 161.4 | 24.59 | 33.92 | 38.73 | 44.38 | 0 | 57 |
| partners.list | GET | `/partners` | 53.3 | 66.96 | 134.16 | 160.18 | 163.46 | 0 | 57 |
| pricingRules.list | GET | `/pricing-rules` | 102.3 | 36.53 | 55.98 | 61.97 | 66.87 | 0 | 57 |
