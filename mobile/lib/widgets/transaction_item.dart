import 'package:flutter/material.dart';
import '../models/transaction.dart';
import 'risk_tag.dart';

class TransactionItem extends StatelessWidget {
  final Transaction transaction;

  const TransactionItem({super.key, required this.transaction});

  @override
  Widget build(BuildContext context) {
    Color tagBg;
    Color tagFg = Theme.of(context).colorScheme.onErrorContainer;
    switch (transaction.risk) {
      case 'HIGH':
        tagBg = Theme.of(context).colorScheme.errorContainer;
        break;
      case 'REVIEW':
        tagBg = Theme.of(context).colorScheme.secondaryContainer;
        break;
      case 'SAFE':
      default:
        tagBg = Theme.of(context).colorScheme.primaryContainer.withOpacity(0.1);
        tagFg = Theme.of(context).colorScheme.primary;
    }
    return Container(
      margin: const EdgeInsets.symmetric(vertical: 4),
      padding: const EdgeInsets.all(12),
      decoration: BoxDecoration(
        color: Theme.of(context).colorScheme.surfaceContainerLow,
        borderRadius: BorderRadius.circular(12),
      ),
      child: Row(
        children: [
          // Icon placeholder
          Container(
            width: 40,
            height: 40,
            decoration: BoxDecoration(
              color: Theme.of(context).colorScheme.surfaceVariant,
              borderRadius: BorderRadius.circular(8),
            ),
            child: Icon(Icons.store, color: Theme.of(context).colorScheme.onSurfaceVariant),
          ),
          const SizedBox(width: 12),
          Expanded(
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Text(transaction.merchant, style: const TextStyle(fontSize: 15, fontWeight: FontWeight.w500)),
                Text(transaction.time, style: TextStyle(fontSize: 13, color: Theme.of(context).colorScheme.onSurfaceVariant)),
              ],
            ),
          ),
          Column(
            crossAxisAlignment: CrossAxisAlignment.end,
            children: [
              Text('\${transaction.amount.toStringAsFixed(2)}', style: const TextStyle(fontWeight: FontWeight.bold)),
              RiskTag(label: transaction.risk, background: tagBg, foreground: tagFg),
            ],
          ),
        ],
      ),
    );
  }
}
