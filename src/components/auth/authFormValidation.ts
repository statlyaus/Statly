/** Field rules for the sign-in and sign-up form. Sign-up asks for a stronger password. */

export const validateEmail = (email: string) => {
  const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
  if (!email) {
    return { isValid: false, message: 'Email is required' };
  }
  if (!emailRegex.test(email)) {
    return { isValid: false, message: 'Please enter a valid email address' };
  }
  return { isValid: true, message: '' };
};

export const validatePassword = (password: string, isSignup: boolean) => {
  if (!password) {
    return { isValid: false, message: 'Password is required' };
  }
  if (isSignup && password.length < 6) {
    return { isValid: false, message: 'Password must be at least 6 characters' };
  }
  if (isSignup && !/(?=.*[a-z])(?=.*[A-Z])/.test(password)) {
    return { isValid: false, message: 'Password must contain uppercase and lowercase letters' };
  }
  return { isValid: true, message: '' };
};

export const getPasswordStrength = (password: string) => {
  let strength = 0;
  if (password.length >= 6) strength += 25;
  if (password.length >= 10) strength += 25;
  if (/[A-Z]/.test(password)) strength += 25;
  if (/[a-z]/.test(password)) strength += 25;
  if (/[0-9]/.test(password)) strength += 25;
  if (/[^A-Za-z0-9]/.test(password)) strength += 25;
  return Math.min(100, strength);
};

export const getPasswordStrengthLabel = (strength: number) => {
  if (strength < 25) return { label: 'Very Weak', color: 'text-error' };
  if (strength < 50) return { label: 'Weak', color: 'text-warning' };
  if (strength < 75) return { label: 'Good', color: 'text-info' };
  return { label: 'Strong', color: 'text-success' };
};
