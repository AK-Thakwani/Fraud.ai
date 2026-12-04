const parseAllowedOrigins = (env = process.env) => {
  const configured = [
    ...(env.CORS_ORIGINS || '').split(','),
    env.FRONTEND_URL || '',
  ]
    .map((origin) => origin.trim())
    .filter(Boolean);

  if (String(env.NODE_ENV || '').toLowerCase() === 'production' && configured.length === 0) {
    throw new Error('CORS_ORIGINS or FRONTEND_URL must configure trusted browser origins in production');
  }

  return new Set(configured.length
    ? configured
    : ['http://localhost:3000', 'http://127.0.0.1:3000']);
};

const parseTrustProxy = (value) => {
  if (!value) return false;
  const entries = String(value).split(',').map((entry) => entry.trim()).filter(Boolean);
  if (!entries.length) return false;
  if (entries.length === 1 && /^\d+$/.test(entries[0])) return Number(entries[0]);
  return entries;
};

const createCorsOptions = (env = process.env) => {
  const allowedOrigins = parseAllowedOrigins(env);
  return {
    credentials: true,
    methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'],
    origin(origin, callback) {
      if (!origin || allowedOrigins.has(origin)) return callback(null, true);
      return callback(new Error('Origin is not allowed by CORS'));
    },
  };
};

module.exports = {
  parseAllowedOrigins,
  parseTrustProxy,
  createCorsOptions,
};
