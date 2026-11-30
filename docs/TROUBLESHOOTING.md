# Troubleshooting Guide

## Common Issues

### PostgreSQL Connection Errors
- Ensure PostgreSQL is running.
- Verify credentials in `.env`.

### Redis Connection Issues
- Ensure Redis is running locally or connection string is correct.

### AI Engine Not Responding
- Make sure Python environment is activated and dependencies are installed.
- Check if port 5001 is accessible.

### WebSocket Connection Failures
- Ensure frontend `VITE_WS_URL` is correctly configured.

### Authentication Failures
- Verify `JWT_SECRET` is set in `.env`.
