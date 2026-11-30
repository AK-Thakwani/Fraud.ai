import React, {memo, useCallback} from 'react';
import {Pressable, StyleSheet, GestureResponderEvent, ImageSourcePropType, Image} from 'react-native';
import {useTheme} from '../../theme/ThemeProvider';

type IconButtonProps = {
  icon: ImageSourcePropType;
  onPress: (event: GestureResponderEvent) => void;
  size?: number;
  disabled?: boolean;
  accessibilityLabel?: string;
};

const IconButton = memo(({icon, onPress, size = 24, disabled = false, accessibilityLabel}: IconButtonProps) => {
  const {colors, spacing} = useTheme();
  const handlePress = useCallback((e) => {
    if (!disabled) onPress(e);
  }, [onPress, disabled]);

  return (
    <Pressable
      onPress={handlePress}
      disabled={disabled}
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel}
      style={({pressed}) => [styles.button, pressed && !disabled ? {opacity: 0.6} : null]}
    >
      <Image source={icon} style={{width: size, height: size, tintColor: colors.onSurface}} resizeMode="contain" />
    </Pressable>
  );
});

const styles = StyleSheet.create({
  button: {
    padding: 4,
    alignItems: 'center',
    justifyContent: 'center',
  },
});

export default IconButton;
