# Mobile Flutter Frontend Plan

This document outlines the steps to add a Flutter client that mirrors the existing web UI and integrates with the Fraud.ai backend.

## 1. Project Bootstrapping
- Run `flutter create .` inside `mobile/` (keep the existing folder name). This creates the standard Flutter directory layout (`lib/`, `pubspec.yaml`, etc.).
- Add required dependencies to `pubspec.yaml`:
  ```yaml
  dependencies:
    flutter:
      sdk: flutter
    http: ^1.2.0            # REST API calls
    socket_io_client: ^2.0.0 # WebSocket alerts (compatible with Socket.io)
    provider: ^6.1.0       # State management (similar to React context)
    shared_preferences: ^2.2.0 # Persist JWT token
    flutter_secure_storage: ^9.0.0 # Secure storage for secrets
    json_annotation: ^4.8.0 # Model serialization
    flutter_svg: ^2.0.0      # For assets
  dev_dependencies:
    build_runner: ^2.4.0
    json_serializable: ^6.8.0
  ```
- Run `flutter pub get`.

## 2. Environment Configuration
- Create a `.env` file (or use `flutter_dotenv` package) with:
  ```
  VITE_API_URL=http://localhost:5000/api
  VITE_WS_URL=ws://localhost:5000
  ```
- Ensure the mobile app can read these values at runtime.

## 3. Authentication Flow
1. **Login Page** – UI with email/password fields, Google Sign‑In button, and OTP entry.
2. **API Calls** – Use `http.post` to `/api/auth/login` and `/api/auth/google/callback`.
3. **Token Storage** – Store JWT in `flutter_secure_storage`; also save refresh token if applicable.
4. **Auth Provider** – Implement a `ChangeNotifier` (`AuthProvider`) that exposes `isAuthenticated`, `user`, and `logout()`.
5. **Auto‑Login** – On app start, read token; if valid, fetch user profile via `/api/users/profile`.

## 4. API Client Layer
- Create a `services/api_service.dart` with generic methods:
  ```dart
  Future<T> get<T>(String path, {Map<String, dynamic>? query});
  Future<T> post<T>(String path, dynamic body);
  ```
- Include `Authorization: Bearer <token>` header automatically.
- Add error handling for 401 → trigger re‑login.

## 5. Real‑Time Alerts (WebSocket)
- Use `socket_io_client` to connect to the same Socket.io server (`ws://localhost:5000`).
- Listen for events:
  - `fraud_alert` – payload matches backend WebSocket alert.
  - `transaction_submitted` – update transaction list.
- Expose a `WebSocketProvider` (extends `ChangeNotifier`) that updates UI when new alerts arrive.

## 6. UI Pages (mirroring web frontend)
| Web Page | Flutter Page | Key Elements |
|----------|--------------|---------------|
| LoginPage | `LoginScreen` | email/password fields, Google sign‑in, OTP modal |
| DashboardPage | `DashboardScreen` | KPI cards, live transaction feed, fraud alert modal |
| TransactionsPage | `TransactionsScreen` | list view with pagination, transaction detail view |
| RiskAnalysisPage | `RiskAnalysisScreen` | risk score chart, SHAP explanation list |
| ReportsPage | `ReportsScreen` | downloadable PDFs or in‑app view |
| SupportPage | `SupportScreen` | FAQ accordion, contact form |
| SettingsPage | `SettingsScreen` | toggle dark mode, logout button |

- Use `provider` to inject `AuthProvider` and `WebSocketProvider` into the widget tree.
- Reuse common widgets (`StatCard`, `RiskChart`, `AlertModal`) for consistency with the web UI.

## 7. State Management & Navigation
- Wrap `MaterialApp` with `MultiProvider` for auth and websocket state.
- Use `Navigator.pushReplacement` after successful login to go to `DashboardScreen`.
- Guard routes with an `AuthGuard` widget that redirects unauthenticated users to `LoginScreen`.

## 8. Testing
- Write unit tests for `ApiService` (mock `http.Client`).
- Write widget tests for login flow and dashboard rendering.
- Add integration test using `flutter_test` to simulate a full login → fraud alert receipt.

## 9. Build & Distribution
- Android: update `android/app/src/main/AndroidManifest.xml` with internet permission.
- iOS: ensure `Info.plist` allows network connections (`NSAppTransportSecurity` -> `NSAllowsArbitraryLoads` for dev).
- Create build flavors for `dev` and `prod` pointing to appropriate backend URLs.

## 10. Documentation
- Add a `mobile/README.md` describing setup steps, required environment variables, and how to run:
  ```
  flutter run --dart-define=API_URL=http://localhost:5000/api
  ```
- Reference this `PLAN.md` for future contributors.

---
**Implementation order** (recommended):
1. Scaffold project & dependencies.
2. Auth flow & token management.
3. API client.
4. WebSocket connection.
5. Core UI screens (Dashboard, Transactions).
6. Remaining pages (RiskAnalysis, Reports, Support, Settings).
7. Testing & CI integration.
8. Documentation & release.

Once you approve this plan, I can start creating the Flutter project files and committing them.
