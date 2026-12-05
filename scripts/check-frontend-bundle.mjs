import { readdir, readFile } from 'node:fs/promises';
import path from 'node:path';

const root = path.resolve('frontend/dist');
const forbiddenAssignments = /(?:SUPABASE_SERVICE_ROLE_KEY|GOOGLE_CLIENT_SECRET|GEMINI_API_KEY|TOKEN_ENCRYPTION_KEY)\s*[:=]\s*["'][^"']+["']/i;
const privateKey = /-----BEGIN (?:RSA |EC |OPENSSH )?PRIVATE KEY-----/;

async function filesUnder(directory) {
  const entries = await readdir(directory, { withFileTypes: true });
  const children = await Promise.all(entries.map((entry) => {
    const target = path.join(directory, entry.name);
    return entry.isDirectory() ? filesUnder(target) : [target];
  }));
  return children.flat();
}

try {
  const files = await filesUnder(root);
  if (!files.length) throw new Error('Frontend build output is empty. Build the app first.');
  const leaks = [];
  for (const file of files) {
    const contents = await readFile(file, 'utf8');
    if (forbiddenAssignments.test(contents) || privateKey.test(contents)) leaks.push(path.relative(root, file));
  }
  if (leaks.length) throw new Error(`Potential server secret found in frontend bundle: ${leaks.join(', ')}`);
  console.log(`Frontend bundle secret scan passed (${files.length} files scanned).`);
} catch (error) {
  console.error(error instanceof Error ? error.message : 'Frontend bundle scan failed.');
  process.exitCode = 1;
}
