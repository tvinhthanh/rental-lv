# API benchmark — ab-current-p2 (CUSTOMER)

- Time: 2026-12-15T14:39:31.169Z
- Target: http://localhost:3001/api
- Git: a293f65 (backend has uncommitted changes)
- Load: 4 concurrent connections, 2s per endpoint (+0.5s warmup)
- Machine: 12th Gen Intel(R) Core(TM) i7-1255U (12 threads, 39.7 GB), Node v22.14.0, win32 10.0.26300

| Endpoint | Method | Path | RPS | p50 ms | p95 ms | p99 ms | max ms | Errors | Avg bytes |
|---|---|---|---:|---:|---:|---:|---:|---:|---:|
| auth.login | POST | `/auth/login` | 13.1 | 297.62 | 498.52 | 499.25 | 499.25 | 0 | 368 |
| auth.me | GET | `/auth/me` | 211.2 | 18.48 | 23.06 | 26.71 | 35.55 | 0 | 238 |
| vehicles.list | GET | `/vehicles` | 768.8 | 4.67 | 8.9 | 13.75 | 20.57 | 0 | 35975 |
| vehicles.byId | GET | `/vehicles/6b2113918e144d2213e7f244` | 213.5 | 18.58 | 22.1 | 25.5 | 32.07 | 0 | 5852 |
| vehicles.bySlug | GET | `/vehicles/slug/ford-ranger-xls-20l` | 1771.4 | 1.97 | 3.83 | 5.25 | 40.62 | 0 | 3287 |
| vehicles.byBranch | GET | `/vehicles/branch/6b2113918e144d2213e7f229` | 295.2 | 13.44 | 15.5 | 17 | 18.38 | 0 | 5630 |
| branches.list | GET | `/branches` | 558.4 | 6.66 | 10.67 | 14.2 | 16.99 | 0 | 1459 |
| branches.byId | GET | `/branches/6b2113918e144d2213e7f229` | 387.9 | 10.13 | 12.21 | 14.05 | 16.66 | 0 | 6410 |
| brands.list | GET | `/brands` | 550.8 | 7.15 | 9.21 | 10.76 | 12.49 | 0 | 2340 |
| brands.byId | GET | `/brands/6b2113918e144d2213e7f234` | 753.4 | 4.94 | 7.51 | 8.84 | 10.69 | 0 | 313 |
| vehicleCategories.list | GET | `/vehicle-categories` | 293.1 | 12.96 | 18.19 | 21.88 | 37.4 | 0 | 1737 |
| vehicleCategories.byId | GET | `/vehicle-categories/6b2113918e144d2213e7f22a` | 395 | 9.88 | 12.99 | 15.06 | 17.42 | 0 | 3603 |
| priceLists.list | GET | `/price-lists` | 294.1 | 13.55 | 17.63 | 18.94 | 20.33 | 0 | 1470 |
| priceLists.byId | GET | `/price-lists/6b2113918e144d2213e7f239` | 585.9 | 6.69 | 8.22 | 9.89 | 12.56 | 0 | 1925 |
| promotions.list | GET | `/promotions` | 314.1 | 12.25 | 17.2 | 19.84 | 23.78 | 0 | 57 |
| reviews.list | GET | `/reviews` | 331.3 | 11.78 | 14.84 | 16.28 | 16.86 | 0 | 57 |
| pages.list | GET | `/pages` | 347.8 | 11.21 | 14 | 15.63 | 18.9 | 0 | 57 |
| blog.posts | GET | `/blog/posts?limit=3&status=PUBLISHED` | 600.1 | 6.46 | 8.61 | 10.17 | 12.73 | 0 | 56 |
| blog.categories | GET | `/blog/categories` | 618.5 | 6 | 9.57 | 11.94 | 16.87 | 0 | 57 |
| settings.public | GET | `/settings/public` | 751.9 | 5.21 | 6.38 | 7.79 | 9.22 | 0 | 204 |
| vehicleDocuments.list | GET | `/vehicle-documents` | 242.3 | 16.29 | 19.63 | 21.61 | 24.01 | 0 | 11223 |
| bookings.list | GET | `/bookings` | 73.2 | 54.07 | 61.93 | 67.22 | 69.65 | 0 | 15567 |
| billing.invoices | GET | `/billing/invoices` | 76.1 | 48.88 | 69.82 | 93.57 | 100.63 | 0 | 14252 |
| subscriptionPlans.list | GET | `/subscription-plans` | 194.1 | 19.05 | 31.64 | 35.64 | 37.42 | 0 | 37 |
| notifications.list | GET | `/notifications` | 154.2 | 25.66 | 29.48 | 31.87 | 35.44 | 0 | 1524 |
| notifications.unreadCount | GET | `/notifications/unread-count` | 236 | 16.77 | 21.12 | 23.45 | 24.5 | 0 | 1 |
| chat.history | GET | `/chat/history` | 134.4 | 29.56 | 37.76 | 43.45 | 48.54 | 0 | 2 |
