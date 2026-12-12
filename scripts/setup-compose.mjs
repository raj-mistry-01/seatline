import { generateKeyPairSync, randomBytes } from 'node:crypto';
import { writeFileSync } from 'node:fs';

const target = new URL('../.env.docker', import.meta.url);
const privateNames = [
  'SEATLINE_IDENTITY_DB_ADMIN_PASSWORD',
  'SEATLINE_TICKETING_DB_ADMIN_PASSWORD',
  'SEATLINE_DISCOVERY_DB_ADMIN_PASSWORD',
  'SEATLINE_IDENTITY_PASSWORD',
  'SEATLINE_TICKETING_PASSWORD',
  'SEATLINE_DISCOVERY_PASSWORD',
  'SEATLINE_PROJECTION_PASSWORD',
  'SEATLINE_CDC_PASSWORD',
  'SEATLINE_REDIS_PASSWORD',
];
const { privateKey, publicKey } = generateKeyPairSync('rsa', { modulusLength: 2048 });
const variables = [
  '# Local Docker Compose credentials. Keep this file private.',
  ...privateNames.map((name) => `${name}=${randomBytes(24).toString('base64url')}`),
  `SEATLINE_JWT_PRIVATE_KEY=${privateKey.export({ format: 'der', type: 'pkcs8' }).toString('base64')}`,
  `SEATLINE_JWT_PUBLIC_KEY=${publicKey.export({ format: 'der', type: 'spki' }).toString('base64')}`,
  `SEATLINE_KAFKA_CLUSTER_ID=${randomBytes(16).toString('base64url')}`,
  'SEATLINE_PORT=8088',
  '',
];

try {
  writeFileSync(target, variables.join('\n'), { flag: 'wx', mode: 0o600 });
  console.log('Created .env.docker. Use this file with docker compose --env-file .env.docker.');
} catch (error) {
  if (error.code !== 'EEXIST') throw error;
  console.log('Keeping the existing .env.docker.');
}
