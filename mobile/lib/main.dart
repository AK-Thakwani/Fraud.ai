import 'package:flutter/material.dart';
import 'package:provider/provider.dart';
import 'theme.dart';
import 'screens/dashboard_screen.dart';
import 'services/websocket_service.dart';

void main() {
  runApp(const FraudAiApp());
}

class FraudAiApp extends StatelessWidget {
  const FraudAiApp({super.key});

  @override
  Widget build(BuildContext context) {
    return MultiProvider(
      providers: [
        ChangeNotifierProvider(create: (_) => WebSocketService()),
        // Add other providers (e.g., AuthProvider) as needed.
      ],
      child: MaterialApp(
        title: 'Fraud.ai',
        theme: lightTheme,
        darkTheme: darkTheme,
        home: const DashboardScreen(),
        debugShowCheckedModeBanner: false,
      ),
    );
  }
}
