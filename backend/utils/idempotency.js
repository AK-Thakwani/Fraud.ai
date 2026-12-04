const crypto = require('crypto');

const KEY_PATTERN = /^[A-Za-z0-9._:-]{1,128}$/;

const canonicalize = (value) => {
  if (Array.isArray(value)) return value.map(canonicalize);
  if (value && typeof value === 'object') {
    return Object.keys(value)
      .sort()
      .reduce((result, key) => {
        result[key] = canonicalize(value[key]);
        return result;
      }, {});
  }
  return value;
};

const validateIdempotencyKey = (key) => (
  typeof key === 'string' && KEY_PATTERN.test(key)
);

const hashRequest = (body) => crypto
  .createHash('sha256')
  .update(JSON.stringify(canonicalize(body)))
  .digest('hex');

module.exports = {
  hashRequest,
  validateIdempotencyKey,
};
