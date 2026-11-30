import React, {memo} from 'react';
import {View, Text, StyleSheet} from 'react-native';
import {useTheme} from '../../theme/ThemeProvider';

type BadgeProps = {
  count: number;
  maxCount?: number;
  style?: any;
  accessibilityLabel?: string;
};

const Badge = memo(({count, maxCount = 99, style, accessibilityLabel}: BadgeProps) => {
  const {colors, spacing} = useTheme();
  const display = count > maxCount ? `${maxCount}+` : `${count}`;
  return (
    <View
      accessibilityRole="text"
      accessibilityLabel={accessibilityLabel ?? `Badge with ${count} items`}
      style={[styles.badge, {backgroundColor: colors.error}, style]}
    >
      <Text style={[styles.text, {color: colors.onPrimary}]}>{display}</Text>
    </View>
  );
});

const styles = StyleSheet.create({
  badge: {
    minWidth: 20,
    height: 20,
    borderRadius: 10,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 4,
    alignSelf: 'flex-start',
  },
  text: {
    fontSize: 12,
    fontWeight: '600',
  },
});

export default Badge;
