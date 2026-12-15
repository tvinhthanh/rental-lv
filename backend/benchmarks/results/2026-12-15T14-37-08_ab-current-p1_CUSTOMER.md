# API benchmark — ab-current-p1 (CUSTOMER)

- Time: 2026-12-15T14:37:08.744Z
- Target: http://localhost:3001/api
- Git: a293f65 (backend has uncommitted changes)
- Load: 4 concurrent connections, 2s per endpoint (+0.5s warmup)
- Machine: 12th Gen Intel(R) Core(TM) i7-1255U (12 threads, 39.7 GB), Node v22.14.0, win32 10.0.26300

| Endpoint | Method | Path | RPS | p50 ms | p95 ms | p99 ms | max ms | Errors | Avg bytes |
|---|---|---|---:|---:|---:|---:|---:|---:|---:|
| auth.login | POST | `/auth/login` | 12.8 | 310.8 | 457.49 | 610.95 | 610.95 | 0 | 368 |
| auth.me | GET | `/auth/me` | 217.4 | 17.97 | 23.33 | 25.99 | 27.28 | 0 | 238 |
| vehicles.list | GET | `/vehicles` | 862.2 | 4.31 | 6.65 | 10.57 | 14.17 | 0 | 35975 |
| vehicles.byId | GET | `/vehicles/6b2113918e144d2213e7f244` | 163.1 | 23.72 | 33.78 | 44.26 | 52.44 | 0 | 5852 |
| vehicles.bySlug | GET | `/vehicles/slug/ford-ranger-xls-20l` | 1847.6 | 1.92 | 4 | 5.3 | 8.86 | 0 | 3287 |
| vehicles.byBranch | GET | `/vehicles/branch/6b2113918e144d2213e7f229` | 294.6 | 13.42 | 15.74 | 18.03 | 20.53 | 0 | 5630 |
| branches.list | GET | `/branches` | 535.2 | 7.26 | 9.6 | 11.66 | 14.09 | 0 | 1459 |
| branches.byId | GET | `/branches/6b2113918e144d2213e7f229` | 333.6 | 11.35 | 16.64 | 20.63 | 24.88 | 0 | 6410 |
| brands.list | GET | `/brands` | 516 | 6.85 | 13.91 | 17.17 | 24.99 | 0 | 2340 |
| brands.byId | GET | `/brands/6b2113918e144d2213e7f234` | 861.6 | 4.46 | 6.08 | 7.52 | 11.11 | 0 | 313 |
| vehicleCategories.list | GET | `/vehicle-categories` | 316.4 | 12.35 | 16.07 | 17.45 | 20.12 | 0 | 1737 |
| vehicleCategories.byId | GET | `/vehicle-categories/6b2113918e144d2213e7f22a` | 535.8 | 6.93 | 11.14 | 13.93 | 17.53 | 0 | 3603 |
| priceLists.list | GET | `/price-lists` | 296.2 | 13 | 17.07 | 19.98 | 51.48 | 0 | 1470 |
| priceLists.byId | GET | `/price-lists/6b2113918e144d2213e7f239` | 572 | 6.8 | 9.09 | 10.67 | 13.51 | 0 | 1925 |
| promotions.list | GET | `/promotions` | 338.7 | 11.48 | 14.46 | 16.5 | 18.09 | 0 | 57 |
| reviews.list | GET | `/reviews` | 292.7 | 13.11 | 18.05 | 24.08 | 38.54 | 0 | 57 |
| pages.list | GET | `/pages` | 284.2 | 13.92 | 18.14 | 20.36 | 23.72 | 0 | 57 |
| blog.posts | GET | `/blog/posts?limit=3&status=PUBLISHED` | 478.8 | 8.15 | 10.72 | 11.92 | 14.1 | 0 | 56 |
| blog.categories | GET | `/blog/categories` | 637.9 | 6.05 | 8.17 | 9.47 | 11.6 | 0 | 57 |
| settings.public | GET | `/settings/public` | 658.1 | 5.6 | 9 | 13.04 | 17.64 | 0 | 204 |
| vehicleDocuments.list | GET | `/vehicle-documents` | 234.4 | 16.79 | 21.18 | 23.17 | 24.89 | 0 | 11223 |
| bookings.list | GET | `/bookings` | 75.9 | 52.9 | 57.68 | 59.47 | 59.65 | 0 | 15567 |
| billing.invoices | GET | `/billing/invoices` | 83.6 | 47.44 | 53.6 | 56.96 | 57.56 | 0 | 14252 |
| subscriptionPlans.list | GET | `/subscription-plans` | 204.3 | 18.77 | 26.51 | 33.83 | 42.09 | 0 | 37 |
| notifications.list | GET | `/notifications` | 146.8 | 26.91 | 31.49 | 35.58 | 36.08 | 0 | 1524 |
| notifications.unreadCount | GET | `/notifications/unread-count` | 244.9 | 16.17 | 19.76 | 21.63 | 23.69 | 0 | 1 |
| chat.history | GET | `/chat/history` | 238.3 | 16.75 | 19.9 | 21.15 | 22.71 | 0 | 2 |
