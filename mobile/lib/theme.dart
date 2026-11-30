import 'package:flutter/material.dart';

// Tailwind color palette extracted from the HTML style block.
class AppColors {
  static const Color primary = Color(0xFF4648D4);
  static const Color primaryContainer = Color(0xFF6063EE);
  static const Color onPrimary = Color(0xFFFFFFFF);
  static const Color onPrimaryContainer = Color(0xFF07006C);

  static const Color secondary = Color(0xFF855300);
  static const Color secondaryContainer = Color(0xFFFFDDB8);
  static const Color onSecondary = Color(0xFFFFFFFF);
  static const Color onSecondaryContainer = Color(0xFF2A1700);

  static const Color surface = Color(0xFFFCF8FF);
  static const Color surfaceContainerLow = Color(0xFFFFFFFF);
  static const Color surfaceContainerLowest = Color(0xFFFFFFFF);
  static const Color surfaceVariant = Color(0xFFE4E1ED);
  static const Color onSurface = Color(0xFF1B1B23);
  static const Color onSurfaceVariant = Color(0xFF464554);

  static const Color background = Color(0xFFFCF8FF);
  static const Color onBackground = Color(0xFF1B1B23);

  static const Color error = Color(0xFFBA1A1A);
  static const Color errorContainer = Color(0xFFFFDAD6);
  static const Color onError = Color(0xFFFFFFFF);
  static const Color onErrorContainer = Color(0xFF93000A);

  static const Color outline = Color(0xFF767586);
  static const Color outlineVariant = Color(0xFFC7C4D7);
}

final ThemeData lightTheme = ThemeData(
  colorScheme: const ColorScheme(
    brightness: Brightness.light,
    primary: AppColors.primary,
    onPrimary: AppColors.onPrimary,
    primaryContainer: AppColors.primaryContainer,
    onPrimaryContainer: AppColors.onPrimaryContainer,
    secondary: AppColors.secondary,
    onSecondary: AppColors.onSecondary,
    secondaryContainer: AppColors.secondaryContainer,
    onSecondaryContainer: AppColors.onSecondaryContainer,
    background: AppColors.background,
    onBackground: AppColors.onBackground,
    surface: AppColors.surface,
    onSurface: AppColors.onSurface,
    error: AppColors.error,
    onError: AppColors.onError,
    outline: AppColors.outline,
    // The following fields are required but not used directly.
    inverseSurface: AppColors.surface,
    inversePrimary: AppColors.primary,
    surfaceVariant: AppColors.surfaceVariant,
    onSurfaceVariant: AppColors.onSurfaceVariant,
    shadow: Colors.black,
    scrim: Colors.black,
    surfaceTint: AppColors.primary,
  ),
  useMaterial3: true,
);

final ThemeData darkTheme = ThemeData(
  brightness: Brightness.dark,
  // For brevity, reuse light colors; in a real app adjust for dark mode.
  colorScheme: const ColorScheme.dark(),
  useMaterial3: true,
);
