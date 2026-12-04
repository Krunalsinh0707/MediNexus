/** Explicitly armed QA-010A.2 local browser tool; never imported by the app. */
/* global process */
import { run } from './qa010a2_response_loss.js';

const aborter = new AbortController();
process.once('SIGINT', () => aborter.abort());
process.once('SIGTERM', () => aborter.abort());

try {
  const result = await run(process.argv.slice(2), { signal: aborter.signal });
  if (result !== 'faulted') process.exitCode = 1;
} catch {
  console.error('Response-loss tool stopped without delivering a fault. Check local tab and DevTools state.');
  process.exitCode = 1;
}
