import 'package:flutter/material.dart';
import 'package:fl_chart/fl_chart.dart';

class NeuralChart extends StatelessWidget {
  const NeuralChart({super.key});

  @override
  Widget build(BuildContext context) {
    return SizedBox(
      height: 200,
      child: LineChart(
        LineChartData(
          gridData: FlGridData(show: false),
          titlesData: FlTitlesData(show: false),
          borderData: FlBorderData(show: false),
          lineBarsData: [
            LineChartBarData(
              spots: const [
                FlSpot(0, 80),
                FlSpot(20, 70),
                FlSpot(40, 90),
                FlSpot(60, 60),
                FlSpot(80, 40),
                FlSpot(100, 30),
              ],
              isCurved: true,
              color: Theme.of(context).colorScheme.primary,
              barWidth: 2,
              belowBarData: BarAreaData(
                show: true,
                color: Theme.of(context).colorScheme.primary.withOpacity(0.2),
              ),
              dotData: FlDotData(show: false),
            ),
          ],
          lineTouchData: LineTouchData(enabled: false),
        ),
      ),
    );
  }
}
