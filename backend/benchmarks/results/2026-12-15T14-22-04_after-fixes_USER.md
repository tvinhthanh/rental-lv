# API benchmark — after-fixes (USER)

- Time: 2026-12-15T14:22:04.588Z
- Target: http://localhost:3001/api
- Git: a293f65 (backend has uncommitted changes)
- Load: 4 concurrent connections, 3s per endpoint (+0.5s warmup)
- Machine: 12th Gen Intel(R) Core(TM) i7-1255U (12 threads, 39.7 GB), Node v22.14.0, win32 10.0.26300

| Endpoint | Method | Path | RPS | p50 ms | p95 ms | p99 ms | max ms | Errors | Avg bytes |
|---|---|---|---:|---:|---:|---:|---:|---:|---:|
| auth.login | POST | `/auth/login` | 12.2 | 315.91 | 455.17 | 585.54 | 585.54 | 0 | 346 |
| auth.me | GET | `/auth/me` | 201.8 | 19.2 | 25.2 | 30.28 | 36.39 | 0 | 226 |
| vehicles.list | GET | `/vehicles` | 666.5 | 5.42 | 10.12 | 15.06 | 22.4 | 0 | 35975 |
| vehicles.byId | GET | `/vehicles/6b2113918e144d2213e7f244` | 183.4 | 21.58 | 26.72 | 30.48 | 33.27 | 0 | 5852 |
| vehicles.bySlug | GET | `/vehicles/slug/ford-ranger-xls-20l` | 1288.6 | 2.47 | 6.15 | 8.67 | 16.64 | 0 | 3287 |
| vehicles.byBranch | GET | `/vehicles/branch/6b2113918e144d2213e7f229` | 220 | 17.15 | 26.05 | 33.74 | 41.98 | 0 | 5630 |
| branches.list | GET | `/branches` | 484.6 | 7.84 | 11.63 | 15.7 | 23.28 | 0 | 1459 |
| branches.byId | GET | `/branches/6b2113918e144d2213e7f229` | 295.5 | 13.02 | 18.25 | 21.53 | 24.44 | 0 | 6410 |
| brands.list | GET | `/brands` | 487 | 7.62 | 12.88 | 18.19 | 26.71 | 0 | 2340 |
| brands.byId | GET | `/brands/6b2113918e144d2213e7f234` | 608.3 | 6.22 | 9.15 | 12.77 | 57.39 | 0 | 313 |
| vehicleCategories.list | GET | `/vehicle-categories` | 214.3 | 17.96 | 26.03 | 36.23 | 61.97 | 0 | 1737 |
| vehicleCategories.byId | GET | `/vehicle-categories/6b2113918e144d2213e7f22a` | 443.6 | 8.72 | 12.25 | 16.11 | 24.93 | 0 | 3603 |
| priceLists.list | GET | `/price-lists` | 297.3 | 13.22 | 16.37 | 18.57 | 21.72 | 0 | 1470 |
| priceLists.byId | GET | `/price-lists/6b2113918e144d2213e7f239` | 417.6 | 8.91 | 13.31 | 21.58 | 46.84 | 0 | 1925 |
| promotions.list | GET | `/promotions` | 195.4 | 19.2 | 29.35 | 38.9 | 53.48 | 0 | 57 |
| reviews.list | GET | `/reviews` | 278.1 | 13.87 | 18.94 | 25.96 | 34.49 | 0 | 57 |
| pages.list | GET | `/pages` | 277.7 | 13.28 | 21.59 | 28.27 | 37.36 | 0 | 57 |
| blog.posts | GET | `/blog/posts?limit=3&status=PUBLISHED` | 394.2 | 9.41 | 16.14 | 21.39 | 25.46 | 0 | 56 |
| blog.categories | GET | `/blog/categories` | 492 | 7.65 | 12.36 | 16.26 | 27.63 | 0 | 57 |
| settings.public | GET | `/settings/public` | 644.1 | 5.87 | 9.09 | 12 | 15.81 | 0 | 204 |
| vehicleDocuments.list | GET | `/vehicle-documents` | 226 | 17.36 | 21.86 | 25.13 | 34.01 | 0 | 11223 |
| bookings.list | GET | `/bookings` | 75.3 | 52.3 | 58.89 | 69.23 | 72.71 | 0 | 7622 |
| billing.invoices | GET | `/billing/invoices` | 132.6 | 29.08 | 40.74 | 49.21 | 54.91 | 0 | 57 |
| subscriptionPlans.list | GET | `/subscription-plans` | 188 | 20.76 | 26.4 | 29.76 | 33.79 | 0 | 37 |
| notifications.list | GET | `/notifications` | 140.7 | 28.08 | 33.86 | 35.33 | 38.53 | 0 | 1133 |
| notifications.unreadCount | GET | `/notifications/unread-count` | 223 | 17.19 | 26.4 | 32.47 | 36.54 | 0 | 1 |
| chat.history | GET | `/chat/history` | 215.8 | 17.73 | 24.11 | 30.09 | 62.72 | 0 | 2 |
