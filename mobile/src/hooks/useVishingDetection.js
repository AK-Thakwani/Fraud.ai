import { useState, useEffect } from 'react';
import { Accelerometer } from 'expo-sensors';

export const useVishingDetection = () => {
  const [isOnCall, setIsOnCall] = useState(false);
  const [subscription, setSubscription] = useState(null);

  const subscribe = () => {
    // Update every 500ms
    Accelerometer.setUpdateInterval(500);
    
    setSubscription(
      Accelerometer.addListener((accelerometerData) => {
        const { y } = accelerometerData;
        
        // If Y-axis acceleration > 0.8, the phone is likely held vertically to the ear
        if (Math.abs(y) > 0.8) {
          setIsOnCall(true);
        } else {
          setIsOnCall(false);
        }
      })
    );
  };

  const unsubscribe = () => {
    subscription && subscription.remove();
    setSubscription(null);
  };

  useEffect(() => {
    subscribe();
    return () => unsubscribe();
  }, []);

  return { isOnCall };
};
