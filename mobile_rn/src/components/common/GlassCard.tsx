import React from 'react';
import { View, StyleSheet, ViewStyle, Platform } from 'react-native';
import { useTheme } from '../../theme/ThemeProvider';
import { BlurView } from 'expo-blur';

interface GlassCardProps {
  children: React.ReactNode;
  style?: ViewStyle;
  intensity?: number;
}

export default function GlassCard({ children, style, intensity = 20 }: GlassCardProps) {
  const { colors } = useTheme();
  return (
    <View style={[styles.container, {borderColor: colors.outline, backgroundColor: colors.surface}, style]}>
      {Platform.OS === 'ios' ? (
        <BlurView intensity={intensity} style={styles.blur}>
          {children}
        </BlurView>
      ) : (
        <View style={[styles.androidFallback, { backgroundColor: 'rgba(30, 41, 59, 0.7)' }]}>
          {children}
        </View>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    borderRadius: 16,
    overflow: 'hidden',
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.1)',
    marginBottom: 16,
  },
  blur: {
    padding: 16,
  },
  androidFallback: {
    padding: 16,
  }
});
