import 'package:flutter/material.dart';

class StatCard extends StatelessWidget {
  final String title;
  final String value;
  final String? trend;
  final bool isPositive;
  final bool isAlert;

  const StatCard({
    super.key,
    required this.title,
    required this.value,
    this.trend,
    this.isPositive = true,
    this.isAlert = false,
  });

  @override
  Widget build(BuildContext context) {
    final borderColor = isAlert ? Theme.of(context).colorScheme.error : Theme.of(context).colorScheme.outlineVariant;
    return Container(
      padding: const EdgeInsets.all(16),
      decoration: BoxDecoration(
        color: Theme.of(context).colorScheme.surfaceContainerLow,
        border: Border.all(color: borderColor),
        borderRadius: BorderRadius.circular(12),
      ),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Text(title, style: const TextStyle(fontSize: 13, fontWeight: FontWeight.w600, letterSpacing: 0.02)),
          const SizedBox(height: 8),
          Text(value, style: const TextStyle(fontSize: 24, fontWeight: FontWeight.bold)),
          if (trend != null)
            Container(
              margin: const EdgeInsets.only(top: 4),
              padding: const EdgeInsets.symmetric(horizontal: 8, vertical: 4),
              decoration: BoxDecoration(
                color: isPositive ? Theme.of(context).colorScheme.primary.withOpacity(0.1) : Theme.of(context).colorScheme.error.withOpacity(0.1),
                borderRadius: BorderRadius.circular(8),
              ),
              child: Row(
                mainAxisSize: MainAxisSize.min,
                children: [
                  Icon(isPositive ? Icons.arrow_upward : Icons.arrow_downward,
                      size: 16,
                      color: isPositive ? Theme.of(context).colorScheme.primary : Theme.of(context).colorScheme.error),
                  const SizedBox(width: 4),
                  Text(trend!, style: TextStyle(color: isPositive ? Theme.of(context).colorScheme.primary : Theme.of(context).colorScheme.error)),
                ],
              ),
            ),
        ],
      ),
    );
  }
}
