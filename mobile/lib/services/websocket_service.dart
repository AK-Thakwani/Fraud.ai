import 'package:flutter/material.dart';
import 'package:socket_io_client/socket_io_client.dart' as IO;
import '../models/transaction.dart';

class WebSocketService extends ChangeNotifier {
  final List<Transaction> _transactions = [];
  IO.Socket? _socket;

  List<Transaction> get transactions => List.unmodifiable(_transactions);

  void connect() {
    if (_socket != null) return;
    _socket = IO.io('ws://localhost:5000', <String, dynamic>{
      'transports': ['websocket'],
      'autoConnect': false,
    });
    _socket!.onConnect((_) {
      // Listen for fraud_alert events.
      _socket!.on('fraud_alert', (data) {
        // Expecting JSON with keys matching Transaction fields.
        final tx = Transaction(
          merchant: data['merchant'] ?? 'Unknown',
          category: data['category'] ?? '',
          time: data['time'] ?? '',
          amount: (data['amount'] ?? 0).toDouble(),
          risk: data['risk'] ?? 'SAFE',
          icon: data['icon'] ?? 'store',
        );
        _transactions.insert(0, tx);
        if (_transactions.length > 50) _transactions.removeLast();
        notifyListeners();
      });
    });
    _socket!.connect();
    // Fallback mock data if no server.
    _generateMockData();
  }

  void _generateMockData() async {
    await Future.delayed(const Duration(seconds: 5));
    // Add three static transactions matching the design.
    final mock = [
      Transaction(merchant: 'Apple Store', category: 'Retail', time: 'Today, 2:45 PM', amount: 1299.00, risk: 'HIGH', icon: 'store'),
      Transaction(merchant: 'Delta Airlines', category: 'Travel', time: 'Today, 1:12 PM', amount: 450.50, risk: 'REVIEW', icon: 'flight'),
      Transaction(merchant: 'Starbucks', category: 'Food', time: 'Today, 9:30 AM', amount: 6.45, risk: 'SAFE', icon: 'local_cafe'),
    ];
    _transactions.addAll(mock);
    notifyListeners();
  }
}
