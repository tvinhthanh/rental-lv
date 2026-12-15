# API benchmark — ab-original-p2 (CUSTOMER)

- Time: 2026-12-15T14:38:22.082Z
- Target: http://localhost:3002/api
- Git: a293f65 (backend has uncommitted changes)
- Load: 4 concurrent connections, 2s per endpoint (+0.5s warmup)
- Machine: 12th Gen Intel(R) Core(TM) i7-1255U (12 threads, 39.7 GB), Node v22.14.0, win32 10.0.26300

| Endpoint | Method | Path | RPS | p50 ms | p95 ms | p99 ms | max ms | Errors | Avg bytes |
|---|---|---|---:|---:|---:|---:|---:|---:|---:|
| auth.login | POST | `/auth/login` | 12.5 | 307.16 | 534.83 | 535.78 | 535.78 | 0 | 368 |
| auth.me | GET | `/auth/me` | 210.6 | 18.73 | 23.98 | 29.12 | 29.96 | 0 | 312 |
| vehicles.list | GET | `/vehicles` | 866.5 | 4.28 | 7.1 | 9.4 | 11.59 | 0 | 35975 |
| vehicles.byId | GET | `/vehicles/6b2113918e144d2213e7f244` | 36.8 | 85.91 | 201.14 | 239.54 | 239.54 | 0 | 5852 |
| vehicles.bySlug | GET | `/vehicles/slug/ford-ranger-xls-20l` | 227 | 16.66 | 27.45 | 40.08 | 41.26 | 0 | 3287 |
| vehicles.byBranch | GET | `/vehicles/branch/6b2113918e144d2213e7f229` | 2.5 | 1557.54 | 1593.89 | 1593.89 | 1593.89 | 0 | 5630 |
| branches.list | GET | `/branches` | 209.4 | 18.33 | 28.57 | 34.51 | 38.77 | 0 | 1459 |
| branches.byId | GET | `/branches/6b2113918e144d2213e7f229` | 93.7 | 38.63 | 74.06 | 85.14 | 96.03 | 0 | 6410 |
| brands.list | GET | `/brands` | 501.7 | 6.37 | 8.98 | 11.5 | 345.73 | 0 | 2340 |
| brands.byId | GET | `/brands/6b2113918e144d2213e7f234` | 854.6 | 4.58 | 6.26 | 7.49 | 9.75 | 0 | 313 |
| vehicleCategories.list | GET | `/vehicle-categories` | 328 | 11.84 | 15.11 | 17.21 | 19.2 | 0 | 1737 |
| vehicleCategories.byId | GET | `/vehicle-categories/6b2113918e144d2213e7f22a` | 558.2 | 6.93 | 8.96 | 10.58 | 16.9 | 0 | 3603 |
| priceLists.list | GET | `/price-lists` | 338.1 | 11.61 | 14.35 | 15.67 | 16.47 | 0 | 1470 |
| priceLists.byId | GET | `/price-lists/6b2113918e144d2213e7f239` | 448.6 | 8.74 | 11 | 12.59 | 14.12 | 0 | 1925 |
| promotions.list | GET | `/promotions` | 288.6 | 13.82 | 17.29 | 19.16 | 20.23 | 0 | 57 |
| reviews.list | GET | `/reviews` | 337.6 | 11.61 | 14.49 | 15.67 | 17.17 | 0 | 57 |
| pages.list | GET | `/pages` | 335.1 | 11.73 | 14.64 | 16.07 | 17.25 | 0 | 57 |
| blog.posts | GET | `/blog/posts?limit=3&status=PUBLISHED` | 580.6 | 6.44 | 9.89 | 12.98 | 15.71 | 0 | 56 |
| blog.categories | GET | `/blog/categories` | 663.7 | 5.84 | 7.9 | 9.44 | 12.09 | 0 | 57 |
| settings.public | GET | `/settings/public` | 4053.7 | 0.85 | 1.61 | 3.57 | 6.48 | 8110 (404×8110) | 82 |
| vehicleDocuments.list | GET | `/vehicle-documents` | 243.9 | 16.29 | 19.59 | 21.26 | 22.34 | 0 | 11223 |
| bookings.list | GET | `/bookings` | 76.2 | 50.73 | 64.21 | 76.54 | 76.91 | 0 | 23133 |
| billing.invoices | GET | `/billing/invoices` | 87.7 | 45.05 | 51.14 | 53.96 | 54.81 | 0 | 14252 |
| subscriptionPlans.list | GET | `/subscription-plans` | 223.5 | 17.45 | 22.62 | 27.01 | 27.73 | 0 | 37 |
| notifications.list | GET | `/notifications` | 152.3 | 25.78 | 30.43 | 33.79 | 35.86 | 0 | 1524 |
| notifications.unreadCount | GET | `/notifications/unread-count` | 218.6 | 17.07 | 26.98 | 30.59 | 34.34 | 0 | 1 |
| chat.history | GET | `/chat/history` | 239.9 | 16.47 | 20.68 | 22.35 | 27.15 | 0 | 2 |
