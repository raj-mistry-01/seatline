# Ticketing outbox CDC

Ticketing commits each listing change and its outbox row in PostgreSQL. Debezium runs inside Kafka Connect and publishes those rows to `ticketing.event-updates`. The Kafka key is the Ticketing event ID, the `id` header is the outbox record ID, and the `eventType` header identifies the change. The value contains the listing snapshot or deletion marker, including `listingVersion`.

## Start the local pipeline

1. Apply the Ticketing schema from `feature/db-scripts` to `ticketing_db`. In that database, confirm `SHOW wal_level;` returns `logical`. Run [publication.sql](publication.sql) once to publish inserts into `public.outbox_events`. If the publication already exists, verify its configuration with the query below.
2. Start Kafka on `localhost:9092`, then start Kafka Connect on `localhost:8083` with the Debezium PostgreSQL plugin installed. Run the following PowerShell commands from the repository root. Adjust the Kafka installation path if needed.

```sql
SELECT p.pubname, pt.schemaname, pt.tablename, p.pubinsert, p.pubupdate, p.pubdelete, p.pubtruncate
FROM pg_publication AS p
JOIN pg_publication_tables AS pt ON pt.pubname = p.pubname
WHERE p.pubname = 'seatline_ticketing_outbox_pub';
```

Expect one row for `public.outbox_events` with `pubinsert` enabled.

```powershell
$kafka = 'C:\kafka\bin\windows'
& "$kafka\kafka-topics.bat" --bootstrap-server localhost:9092 `
  --create --if-not-exists --topic ticketing.event-updates --partitions 3 --replication-factor 1

$plugins = Invoke-RestMethod 'http://localhost:8083/connector-plugins'
$plugins | Where-Object class -eq 'io.debezium.connector.postgresql.PostgresConnector'
```

## Register the connector

Use a PostgreSQL login with replication permission and read access to the outbox. The PowerShell block fills in the template in memory. Keep the credentials out of the repository and use the local Connect endpoint.

```powershell
& {
    $ErrorActionPreference = 'Stop'
    $connector = 'http://localhost:8083/connectors/seatline-ticketing-outbox'
    $config = Get-Content -Raw 'infra/cdc/ticketing/connector.template.json' | ConvertFrom-Json
    $username = Read-Host 'PostgreSQL replication username'
    $password = Read-Host 'PostgreSQL replication password' -AsSecureString
    $credential = [pscredential]::new($username, $password)
    $config.'database.user' = $username
    $config.'database.password' = $credential.GetNetworkCredential().Password

    Invoke-RestMethod -Method Put -Uri "$connector/config" `
        -ContentType 'application/json' -Body ($config | ConvertTo-Json) | Out-Null

    $status = Invoke-RestMethod "$connector/status"
    $status.connector | Select-Object state
    $status.tasks | Select-Object id, state
}
```

Recheck the status until the connector and task both show `RUNNING`. With `snapshot.mode=no_data`, a fresh connector streams from its replication slot without snapshotting existing rows. A restarted connector resumes from its saved position.

## Verify delivery

Start the consumer before making a fresh write through the [Ticketing API](../../../services/ticketing/README.md).

```powershell
& 'C:\kafka\bin\windows\kafka-console-consumer.bat' `
  --bootstrap-server localhost:9092 --topic ticketing.event-updates `
  --formatter-property print.key=true `
  --formatter-property print.headers=true `
  --formatter-property print.partition=true
```

Create an event as an admin, then add seats. Expect `EventCreated` at version `1` and `EventSeatsAdded` at version `2`, both keyed by the same event ID and delivered on the same partition.
