/**
 * Validators
 * Input validation for all endpoints
 */

const validators = {
  // Auth Validators
  validateRegister: (data) => {
    const errors = [];
    
    if (!data.name || typeof data.name !== 'string') {
      errors.push('Name is required and must be a string');
    } else if (data.name.length < 2 || data.name.length > 100) {
      errors.push('Name must be between 2 and 100 characters');
    }

    if (!data.email) {
      errors.push('Email is required');
    } else if (!validators.isValidEmail(data.email)) {
      errors.push('Email format is invalid');
    }

    if (!data.password) {
      errors.push('Password is required');
    } else if (!validators.isStrongPassword(data.password)) {
      errors.push('Password must be at least 8 characters with uppercase, lowercase, and number');
    }

    return {
      isValid: errors.length === 0,
      errors
    };
  },

  validateLogin: (data) => {
    const errors = [];

    if (!data.email) {
      errors.push('Email is required');
    } else if (!validators.isValidEmail(data.email)) {
      errors.push('Email format is invalid');
    }

    if (!data.password) {
      errors.push('Password is required');
    }

    return {
      isValid: errors.length === 0,
      errors
    };
  },

  validateChangePassword: (data) => {
    const errors = [];

    if (!data.oldPassword) {
      errors.push('Old password is required');
    }

    if (!data.newPassword) {
      errors.push('New password is required');
    } else if (!validators.isStrongPassword(data.newPassword)) {
      errors.push('New password must be at least 8 characters with uppercase, lowercase, and number');
    }

    return {
      isValid: errors.length === 0,
      errors
    };
  },

  validateResetPassword: (data) => {
    const errors = [];

    if (!data.email) {
      errors.push('Email is required');
    } else if (!validators.isValidEmail(data.email)) {
      errors.push('Email format is invalid');
    }

    if (!data.newPassword) {
      errors.push('New password is required');
    } else if (!validators.isStrongPassword(data.newPassword)) {
      errors.push('Password must be at least 8 characters with uppercase, lowercase, and number');
    }

    return {
      isValid: errors.length === 0,
      errors
    };
  },

  // User Validators
  validateUpdateProfile: (data) => {
    const errors = [];

    if (data.name !== undefined && typeof data.name !== 'string') {
      errors.push('Name must be a string');
    } else if (data.name && (data.name.length < 2 || data.name.length > 100)) {
      errors.push('Name must be between 2 and 100 characters');
    }

    if (data.email !== undefined && !validators.isValidEmail(data.email)) {
      errors.push('Email format is invalid');
    }

    return {
      isValid: errors.length === 0,
      errors
    };
  },

  // Transaction Validators
  validateTransaction: (data) => {
    const errors = [];

    if (!data.amount) {
      errors.push('Amount is required');
    } else if (typeof data.amount !== 'number' && !Number(data.amount)) {
      errors.push('Amount must be a valid number');
    } else if (parseFloat(data.amount) <= 0) {
      errors.push('Amount must be greater than 0');
    } else if (parseFloat(data.amount) > 9999999.99) {
      errors.push('Amount exceeds maximum limit ($10M)');
    }

    if (data.currency && (typeof data.currency !== 'string' || !/^[A-Za-z]{3}$/.test(data.currency))) {
      errors.push('currency must be a 3-letter currency code');
    }

    if (!data.merchant_name && !data.merchant_name) {
      // Optional but if provided, validate
    } else if (data.merchant_name && data.merchant_name.length > 100) {
      errors.push('Merchant name must not exceed 100 characters');
    }

    if (!data.category) {
      errors.push('Category is required');
    } else if (!validators.isValidCategory(data.category)) {
      errors.push('Invalid category');
    }

    if (data.location && data.location.length > 100) {
      errors.push('Location must not exceed 100 characters');
    }

    if (data.payment_type && !validators.isValidPaymentType(data.payment_type)) {
      errors.push('Invalid payment type');
    }

    if (data.ip_address && !validators.isValidIP(data.ip_address)) {
      errors.push('Invalid IP address format');
    }

    if (data.device_id && data.device_id.length > 255) {
      errors.push('Device ID must not exceed 255 characters');
    }

    if (data.is_on_call !== undefined && typeof data.is_on_call !== 'boolean') {
      errors.push('is_on_call must be a boolean');
    }

    if (data.location_mismatch !== undefined && typeof data.location_mismatch !== 'boolean') {
      errors.push('location_mismatch must be a boolean');
    }

    return {
      isValid: errors.length === 0,
      errors
    };
  },

  // Spending Pattern Validators
  validateSpendingPattern: (data) => {
    const errors = [];

    if (!data.category) {
      errors.push('Category is required');
    } else if (!validators.isValidCategory(data.category)) {
      errors.push('Invalid category');
    }

    if (data.target_amount !== undefined) {
      if (typeof data.target_amount !== 'number' && !Number(data.target_amount)) {
        errors.push('Target amount must be a valid number');
      } else if (parseFloat(data.target_amount) < 0) {
        errors.push('Target amount must not be negative');
      }
    }

    return {
      isValid: errors.length === 0,
      errors
    };
  },

  // Helper Validators
  isValidEmail: (email) => {
    const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
    return emailRegex.test(email) && email.length <= 100;
  },

  isStrongPassword: (password) => {
    // At least 8 chars, 1 uppercase, 1 lowercase, 1 number
    const strongRegex = /^(?=.*[a-z])(?=.*[A-Z])(?=.*\d)[a-zA-Z\d@$!%*?&]{8,}$/;
    return strongRegex.test(password);
  },

  isValidCategory: (category) => {
    const validCategories = [
      'Groceries', 'Gas', 'Entertainment', 'Health', 'Shopping',
      'Utilities', 'Restaurant', 'Other', 'groceries', 'gas', 
      'entertainment', 'health', 'shopping', 'utilities', 'restaurant', 'other'
    ];
    return validCategories.includes(category);
  },

  isValidPaymentType: (type) => {
    const validTypes = [
      'Credit Card', 'Debit Card', 'PayPal', 'Bank Transfer', 'Mobile Payment',
      'credit card', 'debit card', 'paypal', 'bank transfer', 'mobile payment'
    ];
    return validTypes.includes(type);
  },

  isValidIP: (ip) => {
    // IPv4 or IPv6
    const ipv4Regex = /^(\d{1,3}\.){3}\d{1,3}$/;
    const ipv6Regex = /^([0-9a-fA-F]{0,4}:){2,7}[0-9a-fA-F]{0,4}$/;
    return ipv4Regex.test(ip) || ipv6Regex.test(ip);
  }
};

module.exports = validators;
