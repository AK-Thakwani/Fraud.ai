/**
 * Transaction Validator
 * Validates transaction inputs
 */

const validateAddTransaction = (amount, merchant_name, category, payment_type) => {
  const errors = [];

  if (!amount || isNaN(amount) || amount <= 0) {
    errors.push('Valid amount is required and must be greater than 0');
  }
  if (amount && amount > 999999.99) {
    errors.push('Amount cannot exceed 999,999.99');
  }

  if (!merchant_name || merchant_name.trim().length === 0) {
    errors.push('Merchant name is required');
  }
  if (merchant_name && merchant_name.length > 100) {
    errors.push('Merchant name cannot exceed 100 characters');
  }

  if (!category || category.trim().length === 0) {
    errors.push('Category is required');
  }
  if (category && category.length > 50) {
    errors.push('Category cannot exceed 50 characters');
  }

  if (!payment_type || payment_type.trim().length === 0) {
    errors.push('Payment type is required');
  }

  return {
    isValid: errors.length === 0,
    errors,
  };
};

module.exports = {
  validateAddTransaction,
};
