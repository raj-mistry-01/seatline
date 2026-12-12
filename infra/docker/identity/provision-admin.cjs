const { randomBytes } = require('node:crypto');
const { Pool } = require('pg');
const { hashPassword } = require('./dist/security/password-hash');

async function provision(email) {
  const database = new Pool({ connectionString: process.env.IDENTITY_DATABASE_URL, connectionTimeoutMillis: 3000 });
  try {
    const password = randomBytes(24).toString('base64url');
    const result = await database.query(
      `INSERT INTO users (email, password_hash, role)
       VALUES ($1, $2, 'admin')
       ON CONFLICT ((lower(email))) DO NOTHING
       RETURNING id`,
      [email, await hashPassword(password)],
    );
    if (!result.rowCount) {
      console.error('That email is already in use. Choose another address.');
      process.exitCode = 1;
      return;
    }
    console.log(`Admin email: ${email}\nGenerated password: ${password}`);
  } finally {
    await database.end();
  }
}

const email = process.argv[2]?.trim().toLowerCase() ?? '';
if (email.length > 254 || !/^[^\s@\u0000]+@[^\s@\u0000]+\.[^\s@\u0000]+$/u.test(email)) {
  console.error('Provide an email address for the demo admin.');
  process.exitCode = 1;
} else {
  provision(email).catch(() => {
    console.error('Could not provision the admin. Check that Identity and its database are running.');
    process.exitCode = 1;
  });
}
