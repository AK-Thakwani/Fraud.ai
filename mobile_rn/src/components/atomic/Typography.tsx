import React, {memo} from 'react';
import {Text, StyleSheet} from 'react-native';
import {useTheme} from '../../theme/ThemeProvider';

type TypographyProps = {
  variant: 'h1' | 'h2' | 'body' | 'caption';
  children: React.ReactNode;
  style?: any;
  accessibilityLabel?: string;
};

const Typography = memo(({variant, children, style, accessibilityLabel}: TypographyProps) => {
  const {typography, colors} = useTheme();
  const textStyle = typography[variant];
  return (
    <Text
      style={[textStyle, {color: colors.onSurface}, style]}
      accessibilityRole="text"
      accessibilityLabel={accessibilityLabel}
    >{children}</Text>
  );
});

export default Typography;
