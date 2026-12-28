import dotenv from 'dotenv';
import path from 'path';
import { fileURLToPath } from 'url';
import { dbQuery, isPostgres } from '../database.js';
import { sanitizeBlobToken } from '../utils/envUtils.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
dotenv.config({ path: path.resolve(__dirname, '..', '.env') });
sanitizeBlobToken();

async function main() {
  console.log(`[cleanup_redundant_pdf_bytea] Mode: ${isPostgres ? 'PostgreSQL' : 'SQLite'}`);
  const topicsResult = await dbQuery.run(
    `UPDATE topics SET pdf_data = NULL WHERE pdf_url IS NOT NULL AND pdf_data IS NOT NULL`
  );
  console.log(`[cleanup_redundant_pdf_bytea] topics cleaned: ${topicsResult?.changes ?? 0}`);

  const asResult = await dbQuery.run(
    `UPDATE answersheet_reports SET pdf_data = NULL WHERE pdf_url IS NOT NULL AND pdf_data IS NOT NULL`
  );
  console.log(`[cleanup_redundant_pdf_bytea] answersheet_reports cleaned: ${asResult?.changes ?? 0}`);
}

main()
  .then(() => process.exit(0))
  .catch((err) => {
    console.error('[cleanup_redundant_pdf_bytea] Failed:', err.message);
    process.exit(1);
  });
