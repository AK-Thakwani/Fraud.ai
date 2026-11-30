import Constants from 'expo-constants';

// Use your computer's IP address if testing on a physical device
// For emulator: 10.0.2.2 (Android) or localhost (iOS/Web)
const getBaseUrl = () => {
  // Get the debugger host (e.g. 192.168.1.x:8081)
  const debuggerHost = Constants.expoConfig?.hostUri || Constants.experienceId;
  const ip = debuggerHost ? debuggerHost.split(':')[0] : 'localhost';
  return `http://${ip}:5000`;
};

const API_BASE_URL = getBaseUrl();

export default {
  API_BASE_URL,
  ENDPOINTS: {
    LOGIN: `${API_BASE_URL}/api/auth/login`,
    REGISTER: `${API_BASE_URL}/api/auth/register`,
  }
};
