import React from 'react';
import { LineChart } from 'react-native-chart-kit';
import { Dimensions, Text, View } from 'react-native';

const screenWidth = Dimensions.get('window').width - 48; // padding

export default function NeuralChart({ points = [80, 70, 90, 60, 40, 30] }: { points?: number[] }) {
  if (points.length === 0) {
    return <Text style={{ color: '#94A3B8', textAlign: 'center', padding: 16 }}>No risk-index history available.</Text>;
  }

  const data = {
    labels: points.map(() => ''),
    datasets: [
      {
        data: points,
        color: (opacity = 1) => `rgba(0, 217, 255, ${opacity})`, // cyan color
        strokeWidth: 3,
      },
    ],
  };

  return (
    <View style={{ alignItems: 'center' }}>
      <LineChart
        data={data}
        width={screenWidth}
        height={180}
        chartConfig={{
          backgroundColor: '#1E293B',
          backgroundGradientFrom: '#1E293B',
          backgroundGradientTo: '#0F172A',
          decimalPlaces: 0,
          color: (opacity = 1) => `rgba(0, 217, 255, ${opacity})`,
          labelColor: (opacity = 1) => `rgba(255, 255, 255, ${opacity})`,
          propsForDots: {
            r: "4",
            strokeWidth: "2",
            stroke: "#00D9FF"
          },
          style: { borderRadius: 16 },
        }}
        style={{ marginVertical: 8, borderRadius: 16 }}
        withDots={true}
        withShadow={true}
        withInnerLines={false}
        withOuterLines={false}
        bezier
      />
    </View>
  );
}

