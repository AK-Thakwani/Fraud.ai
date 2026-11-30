import React from 'react';
import { View, Text, StyleSheet } from 'react-native';

interface RiskTagProps {
  label: string;
  backgroundColor: string;
  textColor: string;
}

export default function RiskTag({ label, backgroundColor, textColor }: RiskTagProps) {
  return (
    <View style={[styles.tag, { backgroundColor }]}>
      <Text style={[styles.text, { color: textColor }]}>{label}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  tag: {
    borderRadius: 8,
    paddingHorizontal: 8,
    paddingVertical: 4,
    alignSelf: 'flex-start',
  },
  text: {
    fontSize: 11,
    fontWeight: 'bold',
  },
});
