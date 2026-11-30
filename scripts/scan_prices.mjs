import { readFile, rename, writeFile } from 'node:fs/promises';
import { capturePrices, sources } from '../netlify/lib/price-sources.mjs';

const historyUrl = new URL('../data/price-history.json', import.meta.url);
const temporaryUrl = new URL('../data/price-history.json.tmp', import.meta.url);
const interval = 15 * 24 * 60 * 60 * 1000;
const force = process.argv.includes('--force');

const history = JSON.parse(await readFile(historyUrl, 'utf8'));
if (!Array.isArray(history.snapshots)) {
  throw new Error('Invalid price history. The existing file was kept.');
}

const checkedAt = new Date().toISOString();
const today = checkedAt.slice(0, 10);
if (!force && history.nextDate && today < history.nextDate) {
  console.log('Price scan not due until', history.nextDate);
} else {
  const prices = await capturePrices((url, options) =>
    fetch(url, { ...options, signal: AbortSignal.timeout(18_000) })
  );
  const valid = prices.filter(({ price }) => Number.isSafeInteger(price) && price > 0).length;
  if (!valid) {
    throw new Error('No prices were verified. The existing history and due date were kept.');
  }

  const nextDate = new Date(Date.parse(today) + interval).toISOString().slice(0, 10);
  const updated = {
    snapshots: [...history.snapshots, { checkedAt, prices }],
    nextDate,
    trackedIds: Object.keys(sources)
  };
  await writeFile(temporaryUrl, JSON.stringify(updated, null, 2) + '\n', 'utf8');
  await rename(temporaryUrl, historyUrl);
  console.log(`Prices verified: ${valid}/${prices.length}. Next price scan: ${nextDate}.`);
  const failed = prices.filter(({ price }) => price == null).map(({ id }) => id);
  if (failed.length) console.log('No verified quote for:', failed.join(', '));
}
