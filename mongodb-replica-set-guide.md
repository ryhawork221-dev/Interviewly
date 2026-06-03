# MongoDB One-Node Replica Set (Local Dev)

This guide explains how to run **local MongoDB as a single-member replica set** on Windows. That enables **change streams**, which `npm run db:sync-remote` uses for live localhost → server sync.

Without a replica set, MongoDB returns:

```text
The $changeStream stage is only supported on replica sets
```

The sync script still works via **poll fallback** (`SYNC_POLL_MS`), but a one-node replica set gives immediate, event-driven sync.

---

## Before you start

- You need **admin access** to stop/start the MongoDB Windows service (or control your `mongod` process).
- Your app URI is typically `mongodb://localhost:27017/resume-generator` — keep using the same host after conversion (`localhost` vs `127.0.0.1` must match in `rs.initiate`; see [Host name](#host-name-must-match-your-uri)).
- Converting to a replica set **does not delete** existing data in your data directory.

---

## Step 1 — Stop MongoDB

**Windows service**

1. Open **Services** (`services.msc`).
2. Find **MongoDB Server** (name may vary slightly).
3. Click **Stop**.

**Or** in an elevated Command Prompt:

```bat
net stop MongoDB
```

---

## Step 2 — Enable replica set in `mongod.cfg`

Find the config file. Common locations:

- `C:\Program Files\MongoDB\Server\<version>\bin\mongod.cfg`
- `C:\Program Files\MongoDB\Server\<version>\mongod.cfg`

List installed versions if needed:

```bat
dir "C:\Program Files\MongoDB\Server"
```

Edit `mongod.cfg` (as Administrator) and add:

```yaml
replication:
  replSetName: rs0
```

Leave existing settings (`storage.dbPath`, `net.port`, etc.) unchanged unless you know you need to change them. Default port is **27017**.

Save the file.

---

## Step 3 — Start MongoDB

**Service:**

```bat
net start MongoDB
```

Confirm it stays running in **Services** or check the log file path listed in `mongod.cfg` (`systemLog.path`).

---

## Step 4 — Open a MongoDB shell

`mongosh` is often **not** on your PATH even when the server is installed.

### A. Full path to `mongosh` (recommended)

Replace `<version>` with your folder (e.g. `8.0`, `7.0`):

```bat
"C:\Program Files\MongoDB\Server\<version>\bin\mongosh.exe" mongodb://localhost:27017
```

### B. Legacy `mongo` shell (older installs)

```bat
"C:\Program Files\MongoDB\Server\<version>\bin\mongo.exe" mongodb://localhost:27017
```

### C. MongoDB Compass

1. Connect to `mongodb://localhost:27017`.
2. Open the **Mongosh** tab at the bottom.
3. Run the commands from Step 5 there.

### D. Install MongoDB Shell only

Download: https://www.mongodb.com/try/download/shell  

Add its `bin` folder to your user **PATH**, then:

```bat
mongosh mongodb://localhost:27017
```

### E. Add Server `bin` to PATH (optional)

Add e.g. `C:\Program Files\MongoDB\Server\8.0\bin` to **Environment Variables → Path**, open a **new** terminal, then use `mongosh` directly.

---

## Step 5 — Initialize the replica set (once)

In `mongosh` (or `mongo`), run:

```javascript
rs.initiate({
  _id: "rs0",
  members: [{ _id: 0, host: "localhost:27017" }]
})
```

Wait a few seconds, then verify:

```javascript
rs.status()
```

The member should show **STATE: PRIMARY**.

```javascript
db.hello().setName
```

Should return `"rs0"`.

---

## Step 6 — Confirm sync script uses change streams

From the project root:

```bash
npm run db:sync-remote
```

You should see:

```text
[sync] change stream active (live sync ready)
```

You should **not** see poll-fallback messages or error code `40573`.

---

## Host name must match your URI

If `.env` uses `127.0.0.1`, initiate with that host:

```javascript
rs.initiate({
  _id: "rs0",
  members: [{ _id: 0, host: "127.0.0.1:27017" }]
})
```

If you already initiated with the wrong host, fix in `mongosh` (advanced) or re-init on a fresh dev database. For a typical dev machine, pick **one** hostname and use it everywhere.

---

## Docker alternative (clean setup)

If you prefer not to change the Windows service:

```bash
docker run -d --name mongo-rs -p 27017:27017 mongo:7 --replSet rs0
```

Then initialize:

```bash
docker exec -it mongo-rs mongosh --eval 'rs.initiate({_id:"rs0",members:[{_id:0,host:"localhost:27017"}]})'
```

Point `MONGODB_URI` in `.env` at `mongodb://localhost:27017/resume-generator`.

---

## Troubleshooting

| Problem | What to try |
|--------|-------------|
| `'mongosh' is not recognized` | Use full path (Step 4A) or Compass (4C). |
| Service won’t start after cfg edit | Check YAML indentation in `mongod.cfg`; read `systemLog` log file. |
| `replSetInitiate` / quorum errors | Ensure only one `mongod` on port 27017; replica set name in cfg matches `rs0`. |
| `already initialized` | Run `rs.status()` — you may already be done. |
| `setName` still empty | Service not restarted after cfg change, or `rs.initiate` not run successfully. |
| Sync still uses poll fallback | Restart `npm run db:sync-remote` after `db.hello().setName` is `rs0`. |

---

## Related project docs

- **Sync script:** `scripts/sync-db-to-remote.ts` — env vars in `.env.example` (`MONGODB_REMOTE_URI`, `SYNC_POLL_MS`, etc.).
- **Backup:** [mongodb-backup-guide.md](./mongodb-backup-guide.md)

---

## Production note

A **single-node** replica set is for **local development** (change streams, transaction testing). Production HA uses multiple members in different hosts; that is out of scope for this guide.
