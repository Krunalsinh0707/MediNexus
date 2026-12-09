import axios from 'axios';
import api from './api.js';

const publicAuthClient = axios.create({
  baseURL: api.defaults.baseURL,
  headers: {
    'Content-Type': 'application/json',
  },
});

export const passwordResetService = {
  /**
   * Request OTP for email address
   */
  async forgotPassword(email) {
    const response = await publicAuthClient.post('/forgot-password', {
      email: email.trim()
    });
    return response.data;
  },

  /**
   * Verify 6-digit OTP code
   */
  async verifyOTP(email, otp) {
    const response = await publicAuthClient.post('/verify-otp', {
      email: email.trim(),
      otp: otp.trim()
    });
    return response.data;
  },

  /**
   * Reset user password
   */
  async resetPassword(email, otp, password, confirm_password) {
    const response = await publicAuthClient.post('/reset-password', {
      email: email.trim(),
      otp,
      password,
      confirm_password
    });
    return response.data;
  }
};

export default passwordResetService;
