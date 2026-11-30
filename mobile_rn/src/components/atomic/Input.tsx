import React, {memo, useCallback} from 'react';
import {TextInput, StyleSheet, View, Text} from 'react-native';
import {useTheme} from '../../theme/ThemeProvider';

type InputProps = {
  label?: string;
  value: string;
  onChangeText: (text: string) => void;
  placeholder?: string;
  secureTextEntry?: boolean;
  error?: string;
  accessibilityLabel?: string;
};

const Input = memo(({
  label,
  value,
  onChangeText,
  placeholder,
  secureTextEntry = false,
  error,
  accessibilityLabel,
}: InputProps) => {
  const {colors, spacing} = useTheme();
  const handleChange = useCallback((text: string) => {
    onChangeText(text);
  }, [onChangeText]);

  return (
    <View style={{marginBottom: spacing.md}}>
      {label && (
        <Text style={[styles.label, {color: colors.onSurface}]}>{label}</Text>
      )}
      <TextInput
        style={[styles.input, {borderColor: error ? colors.error : colors.outline, color: colors.onSurface}]}
        value={value}
        onChangeText={handleChange}
        placeholder={placeholder}
        placeholderTextColor={colors.outline}
        secureTextEntry={secureTextEntry}
        accessibilityLabel={accessibilityLabel ?? label ?? placeholder}
        accessibilityRole="text"
      />
      {error && (
        <Text style={[styles.error, {color: colors.error}]}>{error}</Text>
      )}
    </View>
  );
});

const styles = StyleSheet.create({
  label: {
    marginBottom: 4,
    fontSize: 14,
    fontWeight: '500',
  },
  input: {
    borderWidth: 1,
    borderRadius: 4,
    padding: 8,
    fontSize: 16,
  },
  error: {
    marginTop: 4,
    fontSize: 12,
  },
});

export default Input;
