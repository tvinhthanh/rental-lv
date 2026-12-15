// Runs the built backend (dist/) against the load-test database on port 3002,
// with its own Redis DB so cached lists never mix with the dev instance on 3001.
//   pnpm --filter rental-backend build   (once)
//   node benchmarks/load/start-load-backend.cjs
const path = require('node:path');
process.env.DATABASE_URL = 'mongodb://localhost:27018/rental_load?replicaSet=rs0&directConnection=true';
process.env.REDIS_URL = process.env.LOAD_REDIS_URL || 'redis://127.0.0.1:6379/1';
process.env.PORT = process.env.LOAD_PORT || '3002';
process.chdir(path.join(__dirname, '..', '..'));
require(path.join(process.cwd(), 'dist', 'main.js'));
