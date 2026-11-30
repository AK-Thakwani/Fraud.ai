import React, {memo, useCallback} from 'react';
import {Pressable, Text, StyleSheet, GestureResponderEvent} from 'react-native';
import {useTheme} from '../../theme/ThemeProvider';

type ButtonProps = {
  title: string;
  onPress: (event: GestureResponderEvent) => void;
  variant?: 'solid' | 'outline' | 'ghost';
  size?: 'sm' | 'md' | 'lg';
  disabled?: boolean;
  accessibilityLabel?: string;
};

const Button = memo(({title, onPress, variant = 'solid', size = 'md', disabled = false, accessibilityLabel}: ButtonProps) => {
  const {colors, spacing} = useTheme();
  const handlePress = useCallback((e) => {
    if (!disabled) onPress(e);
  }, [onPress, disabled]);

  const backgroundColor =
    variant === 'solid' ? colors.primary : variant === 'outline' ? 'transparent' : 'transparent';
  const borderColor = variant === 'outline' ? colors.primary : 'transparent';
  const textColor = variant === 'solid' ? colors.onPrimary : colors.primary;

  const padding = size === 'sm' ? spacing.sm : size === 'lg' ? spacing.lg : spacing.md;

  return (
    <Pressable
      onPress={handlePress}
      disabled={disabled}
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel ?? title}
      style={({pressed}) => [
        styles.button,
        {backgroundColor, borderColor, padding},
        pressed && !disabled ? {opacity: 0.8} : null,
      ]}
    >
      <Text style={[styles.text, {color: textColor}]}>{title}</Text>
    </Pressable>
  );
});

const styles = StyleSheet.create({
  button: {
    borderWidth: 1,
    borderRadius: 4,
    alignItems: 'center',
    justifyContent: 'center',
  },
  text: {
    fontSize: 16,
    fontWeight: '600',
  },
});

export default Button;
