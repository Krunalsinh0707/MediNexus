/**
 * Explicitly armed INT-001B.1B / INT-001B.1B.1 local appointment response-loss CLI.
 * Strictly outside frontend/src/ and never imported by the Vite application.
 */
/* global process */
import { redactedCliFailure, run } from './int001b_appointment_response_loss.js';

const aborter = new AbortController();
process.once('SIGINT', () => aborter.abort());
process.once('SIGTERM', () => aborter.abort());

try {
  const summary = await run(process.argv.slice(2), { signal: aborter.signal });
  if (summary.matchResult !== 'matched' || summary.interceptionCount !== 1) {
    process.exitCode = 1;
  }
} catch (error) {
  console.error(JSON.stringify(redactedCliFailure(error)));
  process.exitCode = 1;
}
