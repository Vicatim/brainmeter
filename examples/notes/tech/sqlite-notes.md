# SQLite notes

SQLite is a single-file database. It is perfect for local apps, tests and small servers.

## Performance

- Turn on **WAL mode** (`PRAGMA journal_mode = WAL;`) so readers do not block the writer.
- Wrap bulk inserts in one transaction; this is often 100× faster than single inserts.
- Add an index for every column you filter on often.

## Limits

SQLite allows only one writer at a time. For many concurrent writers use PostgreSQL instead.

## Backups

Use `VACUUM INTO 'backup.db'` for a consistent copy while the app is running.
