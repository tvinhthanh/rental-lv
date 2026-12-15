# API benchmark — ab-current-p1 (ADMIN)

- Time: 2026-12-15T14:30:19.694Z
- Target: http://localhost:3001/api
- Git: a293f65 (backend has uncommitted changes)
- Load: 4 concurrent connections, 2s per endpoint (+0.5s warmup)
- Machine: 12th Gen Intel(R) Core(TM) i7-1255U (12 threads, 39.7 GB), Node v22.14.0, win32 10.0.26300

| Endpoint | Method | Path | RPS | p50 ms | p95 ms | p99 ms | max ms | Errors | Avg bytes |
|---|---|---|---:|---:|---:|---:|---:|---:|---:|
| auth.login | POST | `/auth/login` | 7.8 | 540.89 | 820.44 | 820.44 | 820.44 | 0 | 357 |
| auth.me | GET | `/auth/me` | 175.1 | 21.56 | 36.66 | 41.94 | 46.96 | 0 | 236 |
| vehicles.list | GET | `/vehicles` | 229.5 | 16.79 | 23.15 | 31.97 | 34.25 | 0 | 35975 |
| vehicles.byId | GET | `/vehicles/6b2113918e144d2213e7f244` | 107.8 | 37.54 | 52.76 | 56.43 | 57.35 | 0 | 5852 |
| vehicles.bySlug | GET | `/vehicles/slug/ford-ranger-xls-20l` | 467.1 | 8.56 | 15.25 | 22.86 | 32.34 | 0 | 3287 |
| vehicles.byBranch | GET | `/vehicles/branch/6b2113918e144d2213e7f229` | 170.2 | 19.88 | 39.64 | 68.12 | 73.57 | 0 | 5630 |
| branches.list | GET | `/branches` | 291.9 | 14.08 | 19.26 | 21.2 | 26.52 | 0 | 1459 |
| branches.byId | GET | `/branches/6b2113918e144d2213e7f229` | 166.4 | 23.11 | 34.5 | 61.23 | 63.89 | 0 | 6410 |
| brands.list | GET | `/brands` | 272.4 | 14.79 | 21.13 | 27.39 | 32.66 | 0 | 2340 |
| brands.byId | GET | `/brands/6b2113918e144d2213e7f234` | 313 | 13 | 16.71 | 20.59 | 28.32 | 0 | 313 |
| vehicleCategories.list | GET | `/vehicle-categories` | 227.7 | 16.09 | 28.16 | 31.95 | 33.73 | 0 | 1737 |
| vehicleCategories.byId | GET | `/vehicle-categories/6b2113918e144d2213e7f22a` | 238 | 17.22 | 23.39 | 26.91 | 28.32 | 0 | 3603 |
| priceLists.list | GET | `/price-lists` | 205.4 | 18.74 | 28.47 | 33.12 | 42.36 | 0 | 1470 |
| priceLists.byId | GET | `/price-lists/6b2113918e144d2213e7f239` | 219.2 | 18.26 | 23.55 | 26.46 | 29.34 | 0 | 1925 |
| promotions.list | GET | `/promotions` | 217.4 | 18.19 | 26.09 | 32.49 | 34.52 | 0 | 57 |
| reviews.list | GET | `/reviews` | 184.9 | 18.52 | 36.34 | 85.27 | 91.02 | 0 | 57 |
| pages.list | GET | `/pages` | 217.5 | 17.51 | 27.5 | 34.12 | 37.99 | 0 | 57 |
| blog.posts | GET | `/blog/posts?limit=3&status=PUBLISHED` | 273 | 14.61 | 20.64 | 26.72 | 32.22 | 0 | 56 |
| blog.categories | GET | `/blog/categories` | 306.5 | 13.11 | 18.96 | 22.94 | 33.21 | 0 | 57 |
| settings.public | GET | `/settings/public` | 297.4 | 13.51 | 17.47 | 20.34 | 21.09 | 0 | 204 |
| vehicleDocuments.list | GET | `/vehicle-documents` | 134.1 | 31.57 | 41.56 | 44.38 | 45.11 | 0 | 11223 |
| maintenance.list | GET | `/maintenance` | 134.4 | 30.59 | 40.15 | 45.42 | 48.18 | 0 | 57 |
| maintenance.byBranch | GET | `/maintenance/branch/6b2113918e144d2213e7f229` | 187.7 | 20.43 | 32.49 | 36.96 | 45.03 | 0 | 2 |
| depositDetails.list | GET | `/deposit-details` | 136 | 28.84 | 43.14 | 51.36 | 62.93 | 0 | 2573 |
| deposit.byBranch | GET | `/deposit/branch/6b2113918e144d2213e7f229` | 93.4 | 40.78 | 62.93 | 74.33 | 76.8 | 0 | 14661 |
| handover.byBranch | GET | `/handover/branch/6b2113918e144d2213e7f229` | 70.2 | 60.27 | 70.6 | 74.84 | 80.45 | 0 | 11133 |
| returnReport.byBranch | GET | `/return-report/branch/6b2113918e144d2213e7f229` | 71.8 | 56.13 | 67.31 | 72.37 | 74.27 | 0 | 10965 |
| auditLogs.list | GET | `/audit-logs` | 42.8 | 94.63 | 119.61 | 146.36 | 146.36 | 0 | 3943 |
| customers.list | GET | `/customers` | 135.2 | 29.71 | 39.75 | 45.22 | 54.75 | 0 | 1242 |
| employees.list | GET | `/employees` | 133.5 | 28.9 | 46.43 | 54.43 | 59.04 | 0 | 1216 |
| bookings.list | GET | `/bookings` | 47.2 | 85.61 | 99.91 | 114.42 | 114.42 | 0 | 23133 |
| bookings.byBranch | GET | `/bookings/branch/6b2113918e144d2213e7f229` | 54.9 | 76.05 | 90.88 | 93.39 | 100.96 | 0 | 29307 |
| contracts.byBranch | GET | `/contracts/branch/6b2113918e144d2213e7f229` | 76.9 | 54.94 | 70.59 | 74.7 | 79.67 | 0 | 8502 |
| billing.invoices | GET | `/billing/invoices` | 58.9 | 69.31 | 83.35 | 84.31 | 84.9 | 0 | 14252 |
| billing.invoicesByBranch | GET | `/billing/invoices/branch/6b2113918e144d2213e7f229` | 59.4 | 68.82 | 83.05 | 87.49 | 94.39 | 0 | 16971 |
| billing.surcharges | GET | `/billing/surcharges` | 50.5 | 81.15 | 95.84 | 100.53 | 103.59 | 0 | 28427 |
| tenants.list | GET | `/tenants` | 201.2 | 17.74 | 33.69 | 41.48 | 47.46 | 0 | 37 |
| subscriptionPlans.list | GET | `/subscription-plans` | 142.7 | 27.53 | 36.34 | 42.68 | 53.76 | 0 | 37 |
| notifications.list | GET | `/notifications` | 151.1 | 26.34 | 38.74 | 43.02 | 44.95 | 0 | 57 |
| notifications.unreadCount | GET | `/notifications/unread-count` | 181.1 | 23.02 | 31.06 | 34.85 | 38.86 | 0 | 1 |
| chat.conversations | GET | `/chat/conversations` | 155 | 25.35 | 40.46 | 55.17 | 64.25 | 0 | 2 |
| chat.history | GET | `/chat/history` | 165.7 | 24.59 | 33 | 37.95 | 52.01 | 0 | 2 |
| customerSegments.list | GET | `/customer-segments` | 140.9 | 29.14 | 35.25 | 37.36 | 46.61 | 0 | 57 |
| loyaltyPrograms.list | GET | `/loyalty-programs` | 153.8 | 25.47 | 35.62 | 39.93 | 43.3 | 0 | 57 |
| loyaltyTransactions.list | GET | `/loyalty-transactions` | 148 | 26.34 | 39.13 | 51.99 | 53.38 | 0 | 57 |
| marketingCampaigns.list | GET | `/marketing-campaigns` | 148 | 27.25 | 32.2 | 36.69 | 39.84 | 0 | 57 |
| notificationTemplates.list | GET | `/notification-templates` | 148.1 | 26.95 | 33.49 | 37.61 | 42.35 | 0 | 57 |
| partners.list | GET | `/partners` | 145.3 | 25.95 | 39.21 | 46.4 | 47.95 | 0 | 57 |
| pricingRules.list | GET | `/pricing-rules` | 144.1 | 26.78 | 38.52 | 42.78 | 43.98 | 0 | 57 |
| users.list | GET | `/users` | 138.5 | 28.93 | 39.96 | 43.45 | 45.43 | 0 | 1010 |
| users.byId | GET | `/users/6b213b8b087767956985babe` | 183.6 | 22.64 | 32.08 | 37.61 | 41.99 | 0 | 238 |
| settings.list | GET | `/settings` | 169.8 | 24.8 | 31.7 | 35.65 | 40.38 | 0 | 383 |
