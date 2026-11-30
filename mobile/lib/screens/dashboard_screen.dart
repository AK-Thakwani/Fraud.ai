import 'package:flutter/material.dart';
import 'package:provider/provider.dart';
import '../widgets/header.dart';
import '../widgets/stat_card.dart';
import '../widgets/neural_chart.dart';
import '../widgets/transaction_item.dart';
import '../widgets/bottom_nav_bar.dart';
import '../models/transaction.dart';
import '../services/websocket_service.dart';

class DashboardScreen extends StatefulWidget {
  const DashboardScreen({super.key});

  @override
  State<DashboardScreen> createState() => _DashboardScreenState();
}

class _DashboardScreenState extends State<DashboardScreen> {
  @override
  void initState() {
    super.initState();
    // Start listening to WebSocket alerts.
    Provider.of<WebSocketService>(context, listen: false).connect();
  }

  @override
  Widget build(BuildContext context) {
    final ws = Provider.of<WebSocketService>(context);
    final transactions = ws.transactions;
    return Scaffold(
      backgroundColor: Theme.of(context).colorScheme.background,
      body: SafeArea(
        child: Column(
          children: [
            const Header(),
            Expanded(
              child: SingleChildScrollView(
                padding: const EdgeInsets.symmetric(horizontal: 24.0, vertical: 16.0),
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.stretch,
                  children: [
                    const StatCard(
                      title: 'Monthly Total',
                      value: '\\$1.24M',
                      trend: '+5.2%',
                      isPositive: true,
                    ),
                    const SizedBox(height: 16),
                    GridView.count(
                      crossAxisCount: 2,
                      shrinkWrap: true,
                      crossAxisSpacing: 12,
                      mainAxisSpacing: 12,
                      physics: const NeverScrollableScrollPhysics(),
                      children: const [
                        StatCard(
                          title: 'Fraud Blocked',
                          value: '\\$45.2k',
                          isAlert: true,
                        ),
                        StatCard(
                          title: 'Suspicious',
                          value: '1,245',
                        ),
                      ],
                    ),
                    const SizedBox(height: 24),
                    const Text('Neural Analysis Feed', style: TextStyle(fontSize: 16, fontWeight: FontWeight.w600)),
                    const SizedBox(height: 8),
                    const NeuralChart(),
                    const SizedBox(height: 24),
                    const Text('Real-time Stream', style: TextStyle(fontSize: 20, fontWeight: FontWeight.bold)),
                    const SizedBox(height: 8),
                    ListView.builder(
                      itemCount: transactions.length,
                      shrinkWrap: true,
                      physics: const NeverScrollableScrollPhysics(),
                      itemBuilder: (context, index) {
                        final tx = transactions[index];
                        return TransactionItem(transaction: tx);
                      },
                    ),
                  ],
                ),
              ),
            ),
            const BottomNavBar(),
          ],
        ),
      ),
    );
  }
}
