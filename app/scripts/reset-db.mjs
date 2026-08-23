// 데모 데이터 초기화 — DB 파일을 지우고 다시 시드한다
import { rmSync, existsSync } from 'node:fs';
import { DB_PATH, getDb, closeDb } from '../server/db.js';
import { ensureSeed } from '../server/seed.js';

['', '-wal', '-shm'].forEach((suffix) => {
  const f = DB_PATH + suffix;
  if (existsSync(f)) rmSync(f);
});
getDb();
ensureSeed();
closeDb();
console.log(`초기화 완료 — ${DB_PATH}`);
