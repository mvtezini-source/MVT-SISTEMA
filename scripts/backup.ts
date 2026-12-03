import fs from 'node:fs';
import { DatabaseSync } from 'node:sqlite';
import { encryptSecret } from '../src/core/crypto';

const dbPath = process.env.DB_PATH || './data/erp.sqlite';
const tempBackup = './data/backup-temp.sqlite';
const encryptedBackup = './data/backup-erp.enc';

if (!fs.existsSync(dbPath)) {
  console.error('Banco de dados não encontrado em:', dbPath);
  process.exit(1);
}

const db = new DatabaseSync(dbPath);
if (fs.existsSync(tempBackup)) fs.unlinkSync(tempBackup);
db.exec(`VACUUM INTO '${tempBackup}'`);
db.close();

const rawBase64 = fs.readFileSync(tempBackup).toString('base64');
fs.writeFileSync(encryptedBackup, encryptSecret(rawBase64), 'utf8');
fs.unlinkSync(tempBackup);

console.log('Backup criptografado gerado com sucesso em:', encryptedBackup);
