# API benchmark — ab-original-p1 (CUSTOMER)

- Time: 2026-12-15T14:35:59.897Z
- Target: http://localhost:3002/api
- Git: a293f65 (backend has uncommitted changes)
- Load: 4 concurrent connections, 2s per endpoint (+0.5s warmup)
- Machine: 12th Gen Intel(R) Core(TM) i7-1255U (12 threads, 39.7 GB), Node v22.14.0, win32 10.0.26300

| Endpoint | Method | Path | RPS | p50 ms | p95 ms | p99 ms | max ms | Errors | Avg bytes |
|---|---|---|---:|---:|---:|---:|---:|---:|---:|
| auth.login | POST | `/auth/login` | 11.5 | 315.08 | 572.49 | 666.3 | 666.3 | 0 | 368 |
| auth.me | GET | `/auth/me` | 210.4 | 18.52 | 24.63 | 26.71 | 29.89 | 0 | 312 |
| vehicles.list | GET | `/vehicles` | 877.3 | 4.23 | 6.83 | 10.69 | 17.9 | 0 | 35975 |
| vehicles.byId | GET | `/vehicles/6b2113918e144d2213e7f244` | 33.9 | 120.76 | 158.03 | 167.38 | 167.38 | 0 | 5852 |
| vehicles.bySlug | GET | `/vehicles/slug/ford-ranger-xls-20l` | 219.3 | 16.99 | 29.41 | 47.04 | 50.87 | 0 | 3287 |
| vehicles.byBranch | GET | `/vehicles/branch/6b2113918e144d2213e7f229` | 2.5 | 1583.36 | 1619.36 | 1619.36 | 1619.36 | 0 | 5630 |
| branches.list | GET | `/branches` | 209.9 | 18.07 | 28.49 | 33.05 | 60.14 | 0 | 1459 |
| branches.byId | GET | `/branches/6b2113918e144d2213e7f229` | 95.5 | 38.9 | 65.94 | 81.61 | 83.54 | 0 | 6410 |
| brands.list | GET | `/brands` | 292.2 | 6.39 | 8.64 | 11.76 | 1050.94 | 0 | 2340 |
| brands.byId | GET | `/brands/6b2113918e144d2213e7f234` | 855.8 | 4.52 | 5.88 | 7.21 | 15.23 | 0 | 313 |
| vehicleCategories.list | GET | `/vehicle-categories` | 315.9 | 12.02 | 17.22 | 20.93 | 30.42 | 0 | 1737 |
| vehicleCategories.byId | GET | `/vehicle-categories/6b2113918e144d2213e7f22a` | 550.5 | 7.03 | 9.23 | 10.79 | 12.6 | 0 | 3603 |
| priceLists.list | GET | `/price-lists` | 293.8 | 12.66 | 21.06 | 25.55 | 32.1 | 0 | 1470 |
| priceLists.byId | GET | `/price-lists/6b2113918e144d2213e7f239` | 609.5 | 6.44 | 8.28 | 9.55 | 10.53 | 0 | 1925 |
| promotions.list | GET | `/promotions` | 298.5 | 12 | 19.96 | 32.22 | 41.21 | 0 | 57 |
| reviews.list | GET | `/reviews` | 315.6 | 12.37 | 15.72 | 18.51 | 19.76 | 0 | 57 |
| pages.list | GET | `/pages` | 337.2 | 11.52 | 14.8 | 17.19 | 21.84 | 0 | 57 |
| blog.posts | GET | `/blog/posts?limit=3&status=PUBLISHED` | 626 | 6.17 | 8.16 | 10.25 | 12.85 | 0 | 56 |
| blog.categories | GET | `/blog/categories` | 518.7 | 7.18 | 11.64 | 16.17 | 23 | 0 | 57 |
| settings.public | GET | `/settings/public` | 2822.9 | 1.3 | 2.25 | 4.27 | 6.73 | 5648 (404×5648) | 82 |
| vehicleDocuments.list | GET | `/vehicle-documents` | 239.2 | 16.6 | 19.89 | 22.92 | 27.43 | 0 | 11223 |
| bookings.list | GET | `/bookings` | 78.5 | 49.91 | 57.78 | 61.66 | 65.86 | 0 | 23133 |
| billing.invoices | GET | `/billing/invoices` | 85.1 | 44.09 | 62.28 | 82.24 | 83.49 | 0 | 14252 |
| subscriptionPlans.list | GET | `/subscription-plans` | 215.4 | 18.33 | 22.87 | 24.38 | 28.27 | 0 | 37 |
| notifications.list | GET | `/notifications` | 155.4 | 25.41 | 29.39 | 30.77 | 34.93 | 0 | 1524 |
| notifications.unreadCount | GET | `/notifications/unread-count` | 249.9 | 15.85 | 19.4 | 21.02 | 21.68 | 0 | 1 |
| chat.history | GET | `/chat/history` | 228 | 16.81 | 25.53 | 29.54 | 38.38 | 0 | 2 |
