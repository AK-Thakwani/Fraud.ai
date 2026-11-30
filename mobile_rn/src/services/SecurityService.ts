import * as LocalAuthentication from 'expo-local-authentication';

export const SecurityService = {
  /**
   * Check if the device has biometric hardware
   */
  async hasHardware(): Promise<boolean> {
    return await LocalAuthentication.hasHardwareAsync();
  },

  /**
   * Check if the user has enrolled any biometrics
   */
  async isEnrolled(): Promise<boolean> {
    return await LocalAuthentication.isEnrolledAsync();
  },

  /**
   * Get supported biometric types (FaceID, Fingerprint, etc.)
   */
  async getSupportedTypes(): Promise<LocalAuthentication.AuthenticationType[]> {
    return await LocalAuthentication.supportedAuthenticationTypesAsync();
  },

  /**
   * Perform biometric authentication
   */
  async authenticate(reason: string = 'Verify your identity'): Promise<boolean> {
    try {
      const result = await LocalAuthentication.authenticateAsync({
        promptMessage: reason,
        fallbackLabel: 'Use Passcode',
        disableDeviceFallback: false,
        cancelLabel: 'Cancel',
      });
      return result.success;
    } catch (error) {
      console.error('Authentication error:', error);
      return false;
    }
  },
};
