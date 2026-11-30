class Transaction {
  final String merchant;
  final String category;
  final String time; // e.g., 'Today, 2:45 PM'
  final double amount;
  final String risk; // 'HIGH', 'REVIEW', 'SAFE'
  final String icon; // asset name or material icon name

  Transaction({
    required this.merchant,
    required this.category,
    required this.time,
    required this.amount,
    required this.risk,
    required this.icon,
  });
}
