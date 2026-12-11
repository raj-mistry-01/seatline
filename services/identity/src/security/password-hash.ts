import { randomBytes, scrypt, timingSafeEqual } from 'node:crypto';

const scryptOptions = { N: 32768, r: 8, p: 3, maxmem: 64 * 1024 * 1024 };
const saltLength = 16;
const keyLength = 64;
const { N, r, p } = scryptOptions;
const hashPrefix = `scrypt$${N}$${r}$${p}$`;

function deriveKey(password: string, salt: Buffer): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    scrypt(password, salt, keyLength, scryptOptions, (error, key) => {
      if (error) {
        reject(error);
        return;
      }
      resolve(key);
    });
  });
}

export async function hashPassword(password: string): Promise<string> {
  const salt = randomBytes(saltLength);
  const hash = await deriveKey(password, salt);
  return `${hashPrefix}${salt.toString('base64')}$${hash.toString('base64')}`;
}

export async function verifyPassword(password: string, storedHash?: string): Promise<boolean> {
  const encoded = storedHash?.startsWith(hashPrefix) ? storedHash.slice(hashPrefix.length) : '';
  const [encodedSalt = '', encodedKey = '', extra] = encoded.split('$');
  const salt = Buffer.from(encodedSalt, 'base64');
  const expected = Buffer.from(encodedKey, 'base64');
  const valid = extra === undefined && salt.length === saltLength && expected.length === keyLength;

  // Do the same password derivation for unknown accounts.
  const actual = await deriveKey(password, valid ? salt : Buffer.alloc(saltLength));
  return timingSafeEqual(actual, valid ? expected : Buffer.alloc(keyLength)) && valid;
}
