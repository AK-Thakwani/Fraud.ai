/**
 * Test suite for utils/validators.js
 * Place this file at: backend/__tests__/validators.test.js
 * Run with: npm test -- --coverage
 */

const validators = require('../utils/validators');

describe('isValidEmail', () => {
    test('accepts a well-formed email', () => {
        expect(validators.isValidEmail('user@example.com')).toBe(true);
    });

    test('rejects email without @', () => {
        expect(validators.isValidEmail('userexample.com')).toBe(false);
    });

    test('rejects email without domain', () => {
        expect(validators.isValidEmail('user@')).toBe(false);
    });

    test('rejects email longer than 100 characters', () => {
        const longEmail = 'a'.repeat(95) + '@a.com'; // > 100 chars
        expect(validators.isValidEmail(longEmail)).toBe(false);
    });

    test('rejects email with spaces', () => {
        expect(validators.isValidEmail('user name@example.com')).toBe(false);
    });
});

describe('isStrongPassword', () => {
    test('accepts a password with upper, lower, number, 8+ chars', () => {
        expect(validators.isStrongPassword('Passw0rd')).toBe(true);
    });

    test('rejects password shorter than 8 characters', () => {
        expect(validators.isStrongPassword('Pas1')).toBe(false);
    });

    test('rejects password with no uppercase letter', () => {
        expect(validators.isStrongPassword('password1')).toBe(false);
    });

    test('rejects password with no number', () => {
        expect(validators.isStrongPassword('Password')).toBe(false);
    });

    test('rejects password with no lowercase letter', () => {
        expect(validators.isStrongPassword('PASSWORD1')).toBe(false);
    });
});

describe('isValidCategory', () => {
    test('accepts a valid category (capitalized)', () => {
        expect(validators.isValidCategory('Groceries')).toBe(true);
    });

    test('accepts a valid category (lowercase)', () => {
        expect(validators.isValidCategory('groceries')).toBe(true);
    });

    test('rejects an unknown category', () => {
        expect(validators.isValidCategory('Crypto')).toBe(false);
    });
});

describe('isValidPaymentType', () => {
    test('accepts a valid payment type', () => {
        expect(validators.isValidPaymentType('Credit Card')).toBe(true);
    });

    test('accepts a valid payment type (lowercase)', () => {
        expect(validators.isValidPaymentType('credit card')).toBe(true);
    });

    test('rejects an unknown payment type', () => {
        expect(validators.isValidPaymentType('Crypto Wallet')).toBe(false);
    });
});

describe('isValidIP', () => {
    test('accepts a valid IPv4 address', () => {
        expect(validators.isValidIP('192.168.1.1')).toBe(true);
    });

    test('accepts a valid IPv6 address', () => {
        expect(validators.isValidIP('2001:0db8:85a3:0000:0000:8a2e:0370:7334')).toBe(true);
    });

    test('rejects a malformed IP address', () => {
        expect(validators.isValidIP('999.999.999.999.999')).toBe(false);
    });

    test('rejects a random string', () => {
        expect(validators.isValidIP('not-an-ip')).toBe(false);
    });
});

describe('validateRegister', () => {
    const validData = {
        name: 'Akshay Kumar',
        email: 'akshay@example.com',
        password: 'Passw0rd',
    };

    test('passes with valid registration data', () => {
        const result = validators.validateRegister(validData);
        expect(result.isValid).toBe(true);
        expect(result.errors).toHaveLength(0);
    });

    test('fails when name is missing', () => {
        const result = validators.validateRegister({ ...validData, name: undefined });
        expect(result.isValid).toBe(false);
        expect(result.errors).toContain('Name is required and must be a string');
    });

    test('fails when name is too short', () => {
        const result = validators.validateRegister({ ...validData, name: 'A' });
        expect(result.isValid).toBe(false);
        expect(result.errors).toContain('Name must be between 2 and 100 characters');
    });

    test('fails when email is invalid', () => {
        const result = validators.validateRegister({ ...validData, email: 'not-an-email' });
        expect(result.isValid).toBe(false);
        expect(result.errors).toContain('Email format is invalid');
    });

    test('fails when password is weak', () => {
        const result = validators.validateRegister({ ...validData, password: 'weak' });
        expect(result.isValid).toBe(false);
        expect(result.errors).toContain('Password must be at least 8 characters with uppercase, lowercase, and number');
    });

    test('accumulates multiple errors at once', () => {
        const result = validators.validateRegister({ name: '', email: 'bad', password: '123' });
        expect(result.isValid).toBe(false);
        expect(result.errors.length).toBeGreaterThan(1);
    });
});

describe('validateLogin', () => {
    test('passes with valid email and password', () => {
        const result = validators.validateLogin({ email: 'a@b.com', password: 'anything' });
        expect(result.isValid).toBe(true);
    });

    test('fails when email is missing', () => {
        const result = validators.validateLogin({ password: 'anything' });
        expect(result.isValid).toBe(false);
        expect(result.errors).toContain('Email is required');
    });

    test('fails when password is missing', () => {
        const result = validators.validateLogin({ email: 'a@b.com' });
        expect(result.isValid).toBe(false);
        expect(result.errors).toContain('Password is required');
    });
});

describe('validateChangePassword', () => {
    test('passes with valid old and new password', () => {
        const result = validators.validateChangePassword({
            oldPassword: 'OldPass1',
            newPassword: 'NewPass1',
        });
        expect(result.isValid).toBe(true);
    });

    test('fails when oldPassword is missing', () => {
        const result = validators.validateChangePassword({ newPassword: 'NewPass1' });
        expect(result.isValid).toBe(false);
        expect(result.errors).toContain('Old password is required');
    });

    test('fails when newPassword is weak', () => {
        const result = validators.validateChangePassword({
            oldPassword: 'OldPass1',
            newPassword: 'weak',
        });
        expect(result.isValid).toBe(false);
    });
});

describe('validateResetPassword', () => {
    test('passes with valid email and strong new password', () => {
        const result = validators.validateResetPassword({
            email: 'a@b.com',
            newPassword: 'NewPass1',
        });
        expect(result.isValid).toBe(true);
    });

    test('fails when email format is invalid', () => {
        const result = validators.validateResetPassword({
            email: 'bad-email',
            newPassword: 'NewPass1',
        });
        expect(result.isValid).toBe(false);
        expect(result.errors).toContain('Email format is invalid');
    });
});

describe('validateUpdateProfile', () => {
    test('passes with valid partial update (name only)', () => {
        const result = validators.validateUpdateProfile({ name: 'New Name' });
        expect(result.isValid).toBe(true);
    });

    test('passes with empty object (all fields optional)', () => {
        const result = validators.validateUpdateProfile({});
        expect(result.isValid).toBe(true);
    });

    test('fails when name is too short', () => {
        const result = validators.validateUpdateProfile({ name: 'A' });
        expect(result.isValid).toBe(false);
    });

    test('fails when email format is invalid', () => {
        const result = validators.validateUpdateProfile({ email: 'not-valid' });
        expect(result.isValid).toBe(false);
    });
});

describe('validateTransaction', () => {
    const validTxn = {
        amount: 150.5,
        category: 'Shopping',
        currency: 'USD',
        merchant_name: 'Amazon',
        payment_type: 'Credit Card',
        ip_address: '192.168.1.1',
    };

    test('passes with a fully valid transaction', () => {
        const result = validators.validateTransaction(validTxn);
        expect(result.isValid).toBe(true);
    });

    test('fails when amount is missing', () => {
        const result = validators.validateTransaction({ ...validTxn, amount: undefined });
        expect(result.isValid).toBe(false);
        expect(result.errors).toContain('Amount is required');
    });

    test('fails when amount is zero or negative', () => {
        const result = validators.validateTransaction({ ...validTxn, amount: -5 });
        expect(result.isValid).toBe(false);
        expect(result.errors).toContain('Amount must be greater than 0');
    });

    test('fails when amount exceeds the $10M limit', () => {
        const result = validators.validateTransaction({ ...validTxn, amount: 99999999 });
        expect(result.isValid).toBe(false);
        expect(result.errors).toContain('Amount exceeds maximum limit ($10M)');
    });

    test('fails when category is missing', () => {
        const result = validators.validateTransaction({ ...validTxn, category: undefined });
        expect(result.isValid).toBe(false);
        expect(result.errors).toContain('Category is required');
    });

    test('fails when category is invalid', () => {
        const result = validators.validateTransaction({ ...validTxn, category: 'Crypto' });
        expect(result.isValid).toBe(false);
        expect(result.errors).toContain('Invalid category');
    });

    test('fails when payment_type is invalid', () => {
        const result = validators.validateTransaction({ ...validTxn, payment_type: 'Crypto Wallet' });
        expect(result.isValid).toBe(false);
        expect(result.errors).toContain('Invalid payment type');
    });

    test('fails when ip_address is malformed', () => {
        const result = validators.validateTransaction({ ...validTxn, ip_address: 'not-an-ip' });
        expect(result.isValid).toBe(false);
        expect(result.errors).toContain('Invalid IP address format');
    });

    test('fails when merchant_name exceeds 100 characters', () => {
        const result = validators.validateTransaction({
            ...validTxn,
            merchant_name: 'A'.repeat(101),
        });
        expect(result.isValid).toBe(false);
        expect(result.errors).toContain('Merchant name must not exceed 100 characters');
    });

    test('fails when is_on_call is not a boolean', () => {
        const result = validators.validateTransaction({ ...validTxn, is_on_call: 'yes' });
        expect(result.isValid).toBe(false);
        expect(result.errors).toContain('is_on_call must be a boolean');
    });
});

describe('validateSpendingPattern', () => {
    test('passes with a valid category and target_amount', () => {
        const result = validators.validateSpendingPattern({
            category: 'Groceries',
            target_amount: 500,
        });
        expect(result.isValid).toBe(true);
    });

    test('fails when category is missing', () => {
        const result = validators.validateSpendingPattern({ target_amount: 100 });
        expect(result.isValid).toBe(false);
        expect(result.errors).toContain('Category is required');
    });

    test('fails when target_amount is negative', () => {
        const result = validators.validateSpendingPattern({
            category: 'Groceries',
            target_amount: -50,
        });
        expect(result.isValid).toBe(false);
        expect(result.errors).toContain('Target amount must not be negative');
    });

    test('passes when target_amount is omitted (optional field)', () => {
        const result = validators.validateSpendingPattern({ category: 'Groceries' });
        expect(result.isValid).toBe(true);
    });
});