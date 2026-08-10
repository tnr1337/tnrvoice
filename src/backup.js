const path = require('path');
const fs = require('fs');
const db = require('./db');

const BACKUP_DIR = path.join(__dirname, '..', 'backups');
const KEEP_DAYS = 30;

function backup() {
  if (!fs.existsSync(BACKUP_DIR)) fs.mkdirSync(BACKUP_DIR, { recursive: true });

  // checkpoint WAL into the main db file before copying
  db.pragma('wal_checkpoint(TRUNCATE)');

  const dbPath = db.name;
  const stamp = new Date().toISOString().slice(0, 10);
  const dest = path.join(BACKUP_DIR, `${stamp}.db`);

  // If today's backup already exists, replace it
  if (fs.existsSync(dest)) fs.unlinkSync(dest);
  fs.copyFileSync(dbPath, dest);
  console.log(`Backup written: ${dest}`);

  // Prune backups older than KEEP_DAYS days
  const cutoff = Date.now() - KEEP_DAYS * 86400000;
  const files = fs.readdirSync(BACKUP_DIR).filter(f => /^\d{4}-\d{2}-\d{2}\.db$/.test(f));
  let removed = 0;
  for (const f of files) {
    const full = path.join(BACKUP_DIR, f);
    const st = fs.statSync(full);
    if (st.mtimeMs < cutoff) {
      fs.unlinkSync(full);
      removed++;
    }
  }
  if (removed) console.log(`Pruned ${removed} backup(s) older than ${KEEP_DAYS} days.`);

  // Hard cap: keep at most KEEP_DAYS most recent backups
  const sorted = files
    .map(f => ({ f, full: path.join(BACKUP_DIR, f) }))
    .sort((a, b) => fs.statSync(b.full).mtimeMs - fs.statSync(a.full).mtimeMs);
  if (sorted.length > KEEP_DAYS) {
    for (const item of sorted.slice(KEEP_DAYS)) {
      if (fs.existsSync(item.full)) {
        fs.unlinkSync(item.full);
        removed++;
      }
    }
    console.log(`Capped backups to most recent ${KEEP_DAYS}.`);
  }
}

module.exports = { backup };

if (require.main === module) {
  try {
    backup();
    process.exit(0);
  } catch (err) {
    console.error('Backup failed:', err);
    process.exit(1);
  }
}
