#!/usr/bin/env bash
# Copies a database from the local Docker replica set (rental-mongo-rs, port 27018) to MongoDB Atlas,
# then creates the Prisma indexes there.
#
#   1. Put the Atlas connection string in backend/.env.atlas (git-ignored), one line:
#        ATLAS_URL="mongodb+srv://USER:PASSWORD@cluster0.xxxxx.mongodb.net/rental_db?retryWrites=true&w=majority"
#   2. In Atlas → Network Access, allow your current IP.
#   3. bash scripts/migrate-to-atlas.sh            # copies rental_db
#      bash scripts/migrate-to-atlas.sh rental_db rental  # local rental_db → Atlas database "rental"
#      bash scripts/migrate-to-atlas.sh rental_load # the 1M load-test data (needs M10+; it does not fit M0's 512 MB)
#   4. Switch the app: set DATABASE_URL in backend/.env to the same Atlas URL and restart the backend.
#
# The target database is dropped and replaced. The URL is passed to the container through an
# environment variable, not on the command line, so it does not show up in `ps` or shell history.
set -euo pipefail
cd "$(dirname "$0")/.."

DB="${1:-rental_db}"          # local source database
TARGET_DB="${2:-$DB}"         # database name on Atlas
[ -f .env.atlas ] || { echo "Missing backend/.env.atlas with ATLAS_URL=..." >&2; exit 1; }
ATLAS_URL="$(grep -E '^ATLAS_URL=' .env.atlas | head -1 | cut -d= -f2- | tr -d '"'"'"'\r')"
[[ "$ATLAS_URL" == mongodb* ]] || { echo "ATLAS_URL in .env.atlas does not look like a MongoDB URL" >&2; exit 1; }

# Point the URL at the database we are copying, keeping the query string.
base="${ATLAS_URL%%\?*}"; query=""; [[ "$ATLAS_URL" == *\?* ]] && query="?${ATLAS_URL#*\?}"
host="${base#mongodb*://}"; host="${host%%/*}"; scheme="${base%%://*}"
TARGET_URL="${scheme}://${host}/${TARGET_DB}${query}"

export MSYS_NO_PATHCONV=1
echo "Copying ${DB} → Atlas ${TARGET_DB} (${host#*@})"
# Replace the whole database: mongorestore --drop alone keeps collections that exist only on Atlas.
docker exec -e TARGET_URL="$TARGET_URL" rental-mongo-rs sh -c 'mongosh --quiet "$TARGET_URL" --eval "db.dropDatabase()"' >/dev/null
docker exec rental-mongo-rs mongodump --quiet --uri="mongodb://localhost:27018/${DB}?directConnection=true" --archive --gzip \
  | docker exec -i -e TARGET_URL="$TARGET_URL" rental-mongo-rs sh -c 'mongorestore --quiet --uri="$TARGET_URL" --archive --gzip --drop --nsInclude="'"${DB}"'.*" --nsFrom="'"${DB}"'.*" --nsTo="'"${TARGET_DB}"'.*"'

echo "Creating indexes with prisma db push"
DATABASE_URL="$TARGET_URL" npx prisma db push --skip-generate

echo "Done. Document counts on Atlas:"
docker exec -e TARGET_URL="$TARGET_URL" rental-mongo-rs sh -c 'mongosh --quiet "$TARGET_URL" --eval "db.getCollectionNames().sort().forEach(c => { const n = db[c].estimatedDocumentCount(); if (n) print(c, n) })"'
