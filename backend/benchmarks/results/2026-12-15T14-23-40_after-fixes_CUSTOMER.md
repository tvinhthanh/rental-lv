# API benchmark — after-fixes (CUSTOMER)

- Time: 2026-12-15T14:23:40.867Z
- Target: http://localhost:3001/api
- Git: a293f65 (backend has uncommitted changes)
- Load: 4 concurrent connections, 3s per endpoint (+0.5s warmup)
- Machine: 12th Gen Intel(R) Core(TM) i7-1255U (12 threads, 39.7 GB), Node v22.14.0, win32 10.0.26300

| Endpoint | Method | Path | RPS | p50 ms | p95 ms | p99 ms | max ms | Errors | Avg bytes |
|---|---|---|---:|---:|---:|---:|---:|---:|---:|
| auth.login | POST | `/auth/login` | 12.1 | 314.62 | 519.78 | 520.43 | 520.43 | 0 | 368 |
| auth.me | GET | `/auth/me` | 213.9 | 17.76 | 24.12 | 44.65 | 52.17 | 0 | 238 |
| vehicles.list | GET | `/vehicles` | 819.5 | 4.49 | 7.08 | 10.26 | 15.84 | 0 | 35975 |
| vehicles.byId | GET | `/vehicles/6b2113918e144d2213e7f244` | 182.5 | 20.91 | 31.27 | 36.84 | 46.94 | 0 | 5852 |
| vehicles.bySlug | GET | `/vehicles/slug/ford-ranger-xls-20l` | 1053.2 | 3.03 | 8.35 | 13.31 | 21.21 | 0 | 3287 |
| vehicles.byBranch | GET | `/vehicles/branch/6b2113918e144d2213e7f229` | 232.9 | 16.52 | 23.55 | 27.59 | 30.24 | 0 | 5630 |
| branches.list | GET | `/branches` | 487.5 | 7.69 | 12.51 | 15.97 | 22.24 | 0 | 1459 |
| branches.byId | GET | `/branches/6b2113918e144d2213e7f229` | 338.9 | 11.72 | 13.99 | 15.79 | 18.57 | 0 | 6410 |
| brands.list | GET | `/brands` | 511 | 7.67 | 10.51 | 12.52 | 14.38 | 0 | 2340 |
| brands.byId | GET | `/brands/6b2113918e144d2213e7f234` | 628.8 | 5.96 | 9.99 | 13.35 | 20.83 | 0 | 313 |
| vehicleCategories.list | GET | `/vehicle-categories` | 308.8 | 12.68 | 16.25 | 18.53 | 21.97 | 0 | 1737 |
| vehicleCategories.byId | GET | `/vehicle-categories/6b2113918e144d2213e7f22a` | 386.8 | 8.47 | 19.5 | 26.19 | 34.82 | 0 | 3603 |
| priceLists.list | GET | `/price-lists` | 162.5 | 22.16 | 39.27 | 52.68 | 81.1 | 0 | 1470 |
| priceLists.byId | GET | `/price-lists/6b2113918e144d2213e7f239` | 276.2 | 14.33 | 18.93 | 21.01 | 27.45 | 0 | 1925 |
| promotions.list | GET | `/promotions` | 211.2 | 18.44 | 23.4 | 26.01 | 28.36 | 0 | 57 |
| reviews.list | GET | `/reviews` | 187.6 | 20.19 | 28.66 | 36.55 | 44.08 | 0 | 57 |
| pages.list | GET | `/pages` | 213.8 | 18.25 | 23.43 | 26.39 | 35 | 0 | 57 |
| blog.posts | GET | `/blog/posts?limit=3&status=PUBLISHED` | 366.1 | 10.17 | 16.23 | 21.43 | 53.89 | 0 | 56 |
| blog.categories | GET | `/blog/categories` | 371.8 | 10.42 | 15.01 | 18.32 | 24.65 | 0 | 57 |
| settings.public | GET | `/settings/public` | 428.4 | 9.19 | 12.25 | 14.01 | 18.76 | 0 | 204 |
| vehicleDocuments.list | GET | `/vehicle-documents` | 158 | 23.61 | 35.52 | 55.62 | 64.75 | 0 | 11223 |
| bookings.list | GET | `/bookings` | 54.7 | 68.09 | 108.34 | 115.73 | 121.31 | 0 | 15567 |
| billing.invoices | GET | `/billing/invoices` | 62.9 | 62.66 | 72.37 | 78.22 | 78.47 | 0 | 14252 |
| subscriptionPlans.list | GET | `/subscription-plans` | 157.4 | 22.92 | 38.82 | 56.9 | 86.69 | 0 | 37 |
| notifications.list | GET | `/notifications` | 89.1 | 42 | 66.89 | 81.86 | 101.97 | 0 | 1524 |
| notifications.unreadCount | GET | `/notifications/unread-count` | 202.1 | 19.25 | 27.44 | 32.43 | 36.91 | 0 | 1 |
| chat.history | GET | `/chat/history` | 160.4 | 24.44 | 38.33 | 48.6 | 54.31 | 0 | 2 |
