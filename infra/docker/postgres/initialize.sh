#!/bin/sh
set -eu

psql --no-psqlrc --set=ON_ERROR_STOP=1 --single-transaction \
  --username "$POSTGRES_USER" --dbname "$POSTGRES_DB" \
  --file /seatline/01_schema.sql --file /seatline/02_indexes.sql --file /seatline/03_roles.sql
