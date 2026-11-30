# Google OAuth Frontend Implementation Guide

## Overview

Users can login/signup with their Google account. No password needed for Google accounts.

## Backend Endpoints Ready

```
POST /api/auth/google
  Body: { token: "google_id_token" }
  Returns: { user, token (JWT) }

GET /api/auth/google/config
  Returns: { clientId, redirectUri }
```

## Frontend Setup

### Step 1: Install Google React SDK

```bash
npm install @react-oauth/google
```

### Step 2: Wrap App with GoogleOAuthProvider

In your `src/index.js` or `src/main.jsx`:

```javascript
import { GoogleOAuthProvider } from '@react-oauth/google';
import App from './App';

const clientId = 'YOUR_GOOGLE_CLIENT_ID'; // From .env or fetch from /api/auth/google/config

ReactDOM.render(
  <GoogleOAuthProvider clientId={clientId}>
    <App />
  </GoogleOAuthProvider>,
  document.getElementById('root')
);
```

### Step 3: Create Login Component

```javascript
import { GoogleLogin } from '@react-oauth/google';
import { useNavigate } from 'react-router-dom';

function GoogleLoginButton() {
  const navigate = useNavigate();

  const handleGoogleLogin = async (credentialResponse) => {
    try {
      // Send token to backend
      const response = await fetch('/api/auth/google', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ token: credentialResponse.credential })
      });

      const data = await response.json();

      if (data.success) {
        // Save JWT token
        localStorage.setItem('token', data.data.token);
        localStorage.setItem('user', JSON.stringify(data.data.user));

        // Redirect to dashboard
        navigate('/dashboard');
      } else {
        alert('Login failed: ' + data.message);
      }
    } catch (error) {
      console.error('Google login error:', error);
      alert('Login failed');
    }
  };

  return (
    <div>
      <h2>Sign in with Google</h2>
      <GoogleLogin
        onSuccess={handleGoogleLogin}
        onError={() => console.log('Login failed')}
      />
    </div>
  );
}

export default GoogleLoginButton;
```

### Step 4: Use in Login Page

```javascript
import GoogleLoginButton from './components/GoogleLoginButton';

function LoginPage() {
  return (
    <div>
      <h1>Login</h1>
      
      {/* Regular email/password login */}
      <form>
        <input type="email" placeholder="Email" />
        <input type="password" placeholder="Password" />
        <button type="submit">Login</button>
      </form>

      <hr />
      <p>Or</p>

      {/* Google OAuth */}
      <GoogleLoginButton />
    </div>
  );
}
```

## Backend Flow Explained

1. **Frontend** sends Google ID token to `/api/auth/google`
2. **Backend** verifies token signature with Google
3. **Backend** extracts email, name, profile picture from token
4. **Backend** checks if user exists:
   - If yes: Returns existing user + JWT
   - If no: Creates new user + JWT
5. **Backend** returns JWT token
6. **Frontend** saves JWT and uses it for all future requests

## User Creation from Google

When user signs up with Google:
- `name`: From Google profile
- `email`: From Google account
- `profile_picture`: From Google account
- `google_id`: Unique Google ID (to link account)
- `email_verified`: Set to TRUE (Google verified it)
- `password_hash`: Random secure password (never used)

## Testing Flow

1. Go to `http://localhost:3000/login`
2. Click "Sign in with Google"
3. Select your Google account
4. You'll be redirected back and logged in
5. JWT token saved in localStorage
6. Use token for all authenticated requests

## Linking Google to Existing Account

If user already has an account with same email:
- New Google sign-in uses existing account
- `google_id` linked to account
- No duplicate user created

## Security Notes

- ✅ Token verified with Google (can't be faked)
- ✅ Email automatically verified from Google
- ✅ User profile picture stored
- ✅ JWT token used for all API requests
- ✅ Never send Google token in future requests (only JWT)

## Troubleshooting

### "Invalid Google token" Error
- Check `GOOGLE_CLIENT_ID` in backend .env
- Ensure frontend uses correct Client ID
- Verify redirect URI is correct

### Token Not Verifying
- Make sure `GOOGLE_CLIENT_ID` is set in .env
- Verify Google OAuth is enabled in Cloud Console
- Check Client ID matches between frontend and backend

### User Not Created
- Check database tables exist (migration ran)
- Check database connection
- Look at server logs for errors

## Environment Variables

**.env (Backend)**
```
GOOGLE_CLIENT_ID=xxxxx.apps.googleusercontent.com
GOOGLE_CLIENT_SECRET=xxxxxxxxxxxxx
GOOGLE_CALLBACK_URL=http://localhost:5000/api/auth/google/callback
```

**.env (Frontend - if needed)**
```
REACT_APP_GOOGLE_CLIENT_ID=xxxxx.apps.googleusercontent.com
```

## Next Steps

1. Get Google OAuth credentials from Cloud Console
2. Add to `.env` file
3. Install `@react-oauth/google` in frontend
4. Add GoogleOAuthProvider to your app
5. Add GoogleLoginButton component
6. Test login flow

Good to go! 🚀
