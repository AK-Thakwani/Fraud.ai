import React from 'react';
import { View, Text, StyleSheet, Dimensions } from 'react-native';
import { BarChart } from 'react-native-chart-kit';

const screenWidth = Dimensions.get('window').width;

export const SHAPChart = ({ shapData, explainabilityText }) => {
  if (!shapData || shapData.length === 0) return null;

  // Extract labels and data for the chart
  const labels = shapData.map(f => f.feature);
  const data = shapData.map(f => f.impact_score);

  const chartData = {
    labels: labels,
    datasets: [
      {
        data: data,
      },
    ],
  };

  const chartConfig = {
    backgroundGradientFrom: '#ffffff',
    backgroundGradientTo: '#ffffff',
    color: (opacity = 1) => `rgba(255, 99, 132, ${opacity})`,
    labelColor: (opacity = 1) => `rgba(0, 0, 0, ${opacity})`,
    strokeWidth: 2, 
    barPercentage: 0.5,
    useShadowColorFromDataset: false,
  };

  return (
    <View style={styles.container}>
      <Text style={styles.title}>Risk Factors (SHAP Explanation)</Text>
      
      <BarChart
        data={chartData}
        width={screenWidth - 40}
        height={220}
        yAxisLabel=""
        chartConfig={chartConfig}
        verticalLabelRotation={30}
        style={styles.chartStyle}
      />

      <View style={styles.explanationBox}>
        <Text style={styles.explanationTitle}>Neural Sentinel Analysis:</Text>
        <Text style={styles.explanationText}>{explainabilityText}</Text>
      </View>
    </View>
  );
};

const styles = StyleSheet.create({
  container: {
    marginVertical: 20,
    padding: 15,
    backgroundColor: '#f9f9f9',
    borderRadius: 10,
  },
  title: {
    fontSize: 18,
    fontWeight: 'bold',
    marginBottom: 10,
    color: '#333',
  },
  chartStyle: {
    marginVertical: 8,
    borderRadius: 8,
  },
  explanationBox: {
    marginTop: 15,
    padding: 15,
    backgroundColor: '#fff3cd',
    borderLeftWidth: 4,
    borderLeftColor: '#ffc107',
    borderRadius: 5,
  },
  explanationTitle: {
    fontWeight: 'bold',
    marginBottom: 5,
    color: '#856404',
  },
  explanationText: {
    color: '#856404',
    fontSize: 14,
    lineHeight: 20,
  }
});
