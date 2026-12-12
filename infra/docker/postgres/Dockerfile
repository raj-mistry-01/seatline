FROM postgres:17.12-bookworm
ARG DATABASE
COPY db/db_scripts/${DATABASE}/01_schema.sql db/db_scripts/${DATABASE}/02_indexes.sql /seatline/
COPY infra/docker/postgres/${DATABASE}.sql /seatline/03_roles.sql
COPY infra/cdc/ticketing/publication.sql /seatline/publication.sql
COPY --chmod=755 infra/docker/postgres/initialize.sh /docker-entrypoint-initdb.d/10-seatline.sh
