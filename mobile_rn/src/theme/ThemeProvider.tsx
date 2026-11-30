import React, {createContext, useContext, ReactNode} from 'react';
import {useColorScheme} from 'react-native';
import {lightColors, darkColors} from './colors';
import {spacing} from './spacing';
import {typography} from './typography';

export type Theme = {
  colors: typeof lightColors;
  spacing: typeof spacing;
  typography: typeof typography;
};

const LightTheme: Theme = {
  colors: lightColors,
  spacing,
  typography,
};

const DarkTheme: Theme = {
  colors: darkColors,
  spacing,
  typography,
};

const ThemeContext = createContext<Theme>(LightTheme);

export const ThemeProvider = ({children}: {children: ReactNode}) => {
  const scheme = useColorScheme();
  const theme = scheme === 'dark' ? DarkTheme : LightTheme;
  return <ThemeContext.Provider value={theme}>{children}</ThemeContext.Provider>;
};

export const useTheme = () => useContext(ThemeContext);
