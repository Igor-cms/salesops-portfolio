import fs from 'node:fs';
import path from 'node:path';

const root = process.cwd();
const migrationsDir = path.join(root, 'supabase', 'migrations');
const configPath = path.join(root, 'supabase', 'config.toml');
const clientPath = path.join(root, 'src', 'integrations', 'supabase', 'client.ts');
const failures = [];
const secretPatterns = [
  /\beyJ[A-Za-z0-9_-]{20,}\.[A-Za-z0-9_-]{20,}\.[A-Za-z0-9_-]{10,}/,
  /\bsb_secret_[A-Za-z0-9_-]{20,}/,
  /-----BEGIN (?:RSA |EC |OPENSSH )?PRIVATE KEY-----/,
];

if (!fs.existsSync(configPath)) {
  failures.push('supabase/config.toml is missing');
} else if (!fs.readFileSync(configPath, 'utf8').includes('project_id = "salesops-portfolio-demo"')) {
  failures.push('Supabase project_id must use the local demo identifier');
}

if (!fs.existsSync(clientPath)) {
  failures.push('Supabase client configuration is missing');
} else {
  const client = fs.readFileSync(clientPath, 'utf8');
  if (!client.includes('import.meta.env')) {
    failures.push('Supabase client must read connection settings from environment variables');
  }
}

if (fs.existsSync(path.join(root, '.env'))) {
  failures.push('A root .env file exists; use an ignored .env.local file instead');
}

if (fs.existsSync(migrationsDir)) {
  const migrations = fs.readdirSync(migrationsDir).filter((file) => file.endsWith('.sql'));
  const versions = new Set();
  for (const migration of migrations) {
    const version = migration.split('_', 1)[0];
    if (versions.has(version)) failures.push(`Duplicate migration version: ${version}`);
    versions.add(version);
  }
}

function checkForHostedProjectUrls(dir) {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    if (['.agents', '.git', 'node_modules', 'dist'].includes(entry.name)) continue;
    const file = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      checkForHostedProjectUrls(file);
    } else if (/\.(?:cjs|css|html|js|json|md|mjs|sql|toml|ts|tsx|yml|yaml)$/.test(entry.name)) {
      const contents = fs.readFileSync(file, 'utf8');
      if (/https?:\/\/[a-z0-9-]+\.supabase\.co\b/i.test(contents)) {
        failures.push(`${path.relative(root, file)} contains a hosted Supabase endpoint`);
      }
      if (secretPatterns.some((pattern) => pattern.test(contents))) {
        failures.push(`${path.relative(root, file)} contains a token or private key`);
      }
    }
  }
}

checkForHostedProjectUrls(root);

if (failures.length > 0) {
  console.error('Demo configuration audit failed:');
  for (const failure of failures) console.error(`- ${failure}`);
  process.exit(1);
}

console.log('Demo configuration audit passed.');
