import React, {memo} from 'react';
import {View, StyleSheet} from 'react-native';
import {useTheme} from '../../theme/ThemeProvider';

type CardProps = {
  children: React.ReactNode;
  style?: any;
  accessibilityLabel?: string;
};

const Card = memo(({children, style, accessibilityLabel}: CardProps) => {
  const {colors, spacing} = useTheme();
  return (
    <View
      accessibilityRole="summary"
      accessibilityLabel={accessibilityLabel}
      style={[styles.card, {backgroundColor: colors.surface, padding: spacing.md}, style]}
    >{children}</View>
  );
});

const styles = StyleSheet.create({
  card: {
    borderRadius: 8,
    // elevation for Android, shadow for iOS
    elevation: 2,
    shadowColor: '#000',
    shadowOffset: {width: 0, height: 1},
    shadowOpacity: 0.2,
    shadowRadius: 1.41,
  },
});

export default Card;
