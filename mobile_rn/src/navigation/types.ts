import { NavigatorScreenParams } from '@react-navigation/native';

export type RootStackParamList = {
  Main: NavigatorScreenParams<BottomTabParamList>;
  // add other modal screens here
};

export type BottomTabParamList = {
  Home: undefined;
  Transactions: undefined;
  Analysis: undefined;
  Rules: undefined;
  Support: undefined;
};
