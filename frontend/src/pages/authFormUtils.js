export function extractApiErrorMessage(err, fallback = 'Request failed. Please try again.') {
  if (!err) return fallback;
  if (err.code === 'WRONG_PORTAL' && err.message) return err.message;

  const detail = err.response?.data?.detail;
  const msgField = err.response?.data?.message;

  if (typeof msgField === 'string' && msgField.trim()) {
    return msgField.trim();
  }
  if (typeof detail === 'string' && detail.trim()) {
    return detail.trim();
  }
  if (detail && typeof detail === 'object' && !Array.isArray(detail) && typeof detail.message === 'string') {
    return detail.message.trim() || fallback;
  }
  if (Array.isArray(detail) && detail.length > 0) {
    const joined = detail
      .map((item) => (typeof item === 'string' ? item : item?.msg))
      .filter(Boolean)
      .join(', ');
    if (joined) return joined;
  }
  if (err.response?.status === 429) {
    return 'Too many attempts. Please wait a moment and try again.';
  }
  if (err.response?.status >= 500) {
    return 'Service is temporarily unavailable. Please try again shortly.';
  }
  if (err.message && err.message.includes('Network Error')) {
    return 'Unable to connect to the server. Check your connection and try again.';
  }
  return fallback;
}

const PASSWORD_SPECIAL_RE = /[!@#$%^&*()_+\-=[\]{};':"\\|,.<>/?]/;

export function evaluatePasswordStrength(pwd = '') {
  const password = String(pwd || '');
  const criteria = [
    { label: 'Minimum 8 characters', met: password.length >= 8 },
    { label: 'Uppercase letter (A-Z)', met: /[A-Z]/.test(password) },
    { label: 'Lowercase letter (a-z)', met: /[a-z]/.test(password) },
    { label: 'Numeric digit (0-9)', met: /[0-9]/.test(password) },
    { label: 'Special character (!@#...)', met: PASSWORD_SPECIAL_RE.test(password) },
  ];

  if (!password) {
    return { label: '', score: 0, color: 'bg-slate-200', textColor: '', criteria };
  }

  const metCount = criteria.filter((c) => c.met).length;
  if (metCount <= 2) {
    return { label: 'Weak', score: 33, color: 'bg-rose-500', textColor: 'text-rose-600', criteria };
  }
  if (metCount <= 4) {
    return { label: 'Medium', score: 66, color: 'bg-amber-500', textColor: 'text-amber-600', criteria };
  }
  return { label: 'Strong', score: 100, color: 'bg-teal-500', textColor: 'text-[#0F9D8A]', criteria };
}

export function validateRegistrationFields({ fullName, email, mobileNo, bloodGroup, password }) {
  const cleanName = String(fullName ?? '').trim();
  const cleanEmail = String(email ?? '').trim();
  const cleanMobile = String(mobileNo ?? '').trim();
  const cleanBloodGroup = String(bloodGroup ?? '').trim();
  const rawPassword = String(password ?? '');

  if (!cleanName) return { ok: false, error: 'Full name is required.' };
  if (!cleanMobile) return { ok: false, error: 'Mobile number is required.' };
  if (!cleanBloodGroup) return { ok: false, error: 'Blood group selection is required.' };
  if (!cleanEmail || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail)) {
    return { ok: false, error: 'Enter a valid email address.' };
  }
  if (rawPassword.length < 8) {
    return { ok: false, error: 'Password must be at least 8 characters long.' };
  }

  return {
    ok: true,
    values: {
      fullName: cleanName,
      email: cleanEmail,
      mobileNo: cleanMobile,
      bloodGroup: cleanBloodGroup,
      password: rawPassword,
    },
  };
}
