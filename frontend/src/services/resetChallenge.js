// A verified reset code lives only in this tab's JavaScript memory.
let challenge = null;
let expiryTimer = null;

const normalizeEmail = (email) => String(email || '').trim().toLowerCase();

export function rememberResetChallenge(email, otp, expiresAt) {
  clearResetChallenge();
  if (!/^[0-9]{6}$/.test(otp) || !normalizeEmail(email) || expiresAt <= Date.now()) return false;
  challenge = { email: normalizeEmail(email), otp, expiresAt };
  expiryTimer = setTimeout(clearResetChallenge, expiresAt - Date.now());
  return true;
}

export function getResetChallenge(email) {
  if (!challenge) return null;
  if (challenge.email !== normalizeEmail(email) || challenge.expiresAt <= Date.now()) {
    clearResetChallenge();
    return null;
  }
  return challenge.otp;
}

export function clearResetChallenge() {
  challenge = null;
  if (expiryTimer) clearTimeout(expiryTimer);
  expiryTimer = null;
}
