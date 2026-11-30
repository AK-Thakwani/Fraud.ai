# Google OAuth 2.0 Setup Guide

## How to Get Google OAuth Credentials

### Step 1: Go to Google Cloud Console
1. Visit: https://console.cloud.google.com/
2. Sign in with your Google account

### Step 2: Create a Project
1. Click on the project dropdown at the top
2. Click "NEW PROJECT"
3. Enter project name: "Fraud.ai Authentication"
4. Click "CREATE"
5. Wait for project to be created (1-2 minutes)

### Step 3: Enable Google+ API
1. In the left sidebar, click "APIs & Services" → "Library"
2. Search for "Google+ API"
3. Click on it
4. Click "ENABLE"

### Step 4: Create OAuth Credentials
1. Go to "APIs & Services" → "Credentials"
2. Click "Create Credentials" button
3. Choose "OAuth client ID" from the dropdown
4. You'll see a popup: "You need to create a consent screen first"
5. Click "Create Consent Screen"

### Step 5: Configure OAuth Consent Screen
1. Choose "External" user type
2. Click "CREATE"
3. Fill in the form:
   - **App name**: Fraud.ai
   - **User support email**: your-email@gmail.com
   - **Developer contact**: your-email@gmail.com
4. Click "SAVE AND CONTINUE"
5. On "Scopes" page, click "ADD OR REMOVE SCOPES"
6. Search and add these scopes:
   - `email`
   - `profile`
7. Click "UPDATE"
8. Click "SAVE AND CONTINUE"
9. On "Test users" page, add your Google email as a test user
10. Click "SAVE AND CONTINUE"
11. Review and click "Back to Dashboard"

### Step 6: Create OAuth Client ID
1. Go back to "Credentials" page
2. Click "Create Credentials" → "OAuth client ID"
3. Choose "Web application"
4. In "Name" field, enter: "Fraud.ai Web Client"
5. Under "Authorized redirect URIs", click "ADD URI"
6. Add these redirect URIs (⚠️ NO PATH, NO TRAILING SLASH):
   ```
   http://localhost:3000
   http://localhost:5000
   https://yourproductionsite.com
   ```
7. Click "CREATE"
8. A popup will show your credentials:
   - **Client ID**: Copy this ✓
   - **Client Secret**: Copy this ✓

### Step 7: Store in .env File
Add to your `.env` file:
```
# Google OAuth
GOOGLE_CLIENT_ID=your_client_id_here
GOOGLE_CLIENT_SECRET=your_client_secret_here
GOOGLE_CALLBACK_URL=http://localhost:5000/api/auth/google/callback
```

---

## Using the Credentials

Once you have the credentials:

1. **Client ID**: Used by frontend to initiate Google login
2. **Client Secret**: Used by backend to exchange auth code for token (KEEP SECRET!)
3. **Callback URL**: Where Google redirects after user approves

---

## Frontend Implementation

```javascript
import { GoogleLogin } from '@react-oauth/google';

<GoogleLogin
  onSuccess={credentialResponse => {
    // Send credentialResponse.credential to backend
    const token = credentialResponse.credential;
    fetch('/api/auth/google', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ token })
    });
  }}
  onError={() => console.log('Login Failed')}
/>
```

---

## Backend Implementation

The backend will:
1. Receive the Google auth code or token
2. Verify it with Google's servers
3. Extract user email and profile info
4. Create or update user in database
5. Generate JWT token
6. Return JWT to frontend

---

## Testing

After setup, you can test:
1. Frontend can show Google login button
2. Clicking it opens Google login popup
3. User selects their Google account
4. Redirects back to app with auth code
5. Backend exchanges code for user info
6. Backend creates JWT token
7. Frontend receives JWT and stores it

---

## Important Security Notes

- **NEVER** commit `GOOGLE_CLIENT_SECRET` to git
- Always use `.env` file for secrets
- Use redirects only to trusted domains
- Validate tokens on backend (don't trust frontend)

---

## ⚠️ Common Error: Invalid URI Format

If you see: **"Invalid origin: URIs must not contain a path or end with '/'."**

This means your redirect URI is in the wrong format:

❌ **WRONG**:
```
http://localhost:3000/auth/google/callback
http://localhost:5000/callback
https://example.com/auth
```

✅ **CORRECT**:
```
http://localhost:3000
http://localhost:5000
https://example.com
```

**Remember**: Redirect URIs should only be the origin (scheme + domain + port), NO path!

---

## Get Your Credentials Now

👉 Go to: https://console.cloud.google.com/

Once you have your credentials, paste them in the `.env` file and we'll implement the backend!
