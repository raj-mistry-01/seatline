import { readFile } from 'node:fs/promises';
import { setTimeout as delay } from 'node:timers/promises';

const connect = process.env.SEATLINE_CONNECT_URL ?? 'http://kafka-connect:8083';
const connectorPath = '/connectors/seatline-ticketing-outbox';
const endpoint = (path, options) => fetch(new URL(path, connect), {
  ...options,
  signal: AbortSignal.timeout(7000),
});

const config = JSON.parse(await readFile(new URL('./connector.template.json', import.meta.url), 'utf8'));
Object.assign(config, {
  'database.hostname': 'ticketing-db',
  'database.user': 'seatline_cdc',
  'database.password': '${env:SEATLINE_CDC_PASSWORD}',
  // A new slot also captures any writes committed before Connect became ready.
  'snapshot.mode': 'initial',
});

async function waitFor(description, check) {
  const cutoff = Date.now() + 120000;
  while (Date.now() < cutoff) {
    if (await check()) return;
    await delay(2000);
  }
  throw new Error(`Timed out waiting for ${description}.`);
}

try {
  await waitFor('the Debezium PostgreSQL plugin', async () => {
    try {
      const response = await endpoint('/connector-plugins');
      return response.ok && (await response.json()).some((plugin) => plugin.class === config['connector.class']);
    } catch {
      return false;
    }
  });

  await waitFor('Kafka Connect to accept the configuration', async () => {
    const current = await endpoint(`${connectorPath}/config`);
    if (current.ok) {
      const saved = await current.json();
      if (Object.entries(config).every(([key, value]) => saved[key] === value)) return true;
    } else if (current.status === 409 || current.status >= 500) {
      return false;
    } else if (current.status !== 404) {
      throw new Error(`Reading the connector configuration returned HTTP ${current.status}.`);
    }

    const result = await endpoint(`${connectorPath}/config`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(config),
    });
    if (result.status === 409 || result.status >= 500) return false;
    if (!result.ok) throw new Error(`Connector registration returned HTTP ${result.status}. Check Kafka Connect logs.`);
    return true;
  });

  await waitFor('the outbox connector and its task to be RUNNING', async () => {
    const response = await endpoint(`${connectorPath}/status`);
    if (!response.ok) return false;
    const { connector, tasks } = await response.json();
    if (connector?.state === 'FAILED' || tasks?.some(({ state }) => state === 'FAILED')) {
      throw new Error('The outbox connector failed. Check Kafka Connect logs.');
    }
    return connector?.state === 'RUNNING' && tasks?.length === 1 && tasks[0].state === 'RUNNING';
  });
  console.log('Seatline outbox connector and task are RUNNING.');
} catch (error) {
  console.error(error.message);
  process.exitCode = 1;
}
