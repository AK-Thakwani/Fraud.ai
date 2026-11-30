import React from 'react';
import { View, Text, StyleSheet } from 'react-native';
import { MaterialIcons } from '@expo/vector-icons';
import GlassCard from './GlassCard';

interface StatCardProps {
  title: string;
  value: string;
  trend?: string;
  positive?: boolean;
  alert?: boolean;
  icon?: keyof typeof MaterialIcons.glyphMap;
}

export default function StatCard({ title, value, trend, positive = true, alert = false, icon }: StatCardProps) {
  return (
    <GlassCard style={styles.container}>
      <View style={styles.header}>
        <Text style={styles.title}>{title}</Text>
        {icon && <MaterialIcons name={icon} size={16} color={alert ? '#FF716C' : '#00D9FF'} />}
      </View>
      <Text style={[styles.value, alert && { color: '#FF716C' }]}>{value}</Text>
      {trend && (
        <View style={styles.trendContainer}>
          <MaterialIcons 
            name={positive ? 'trending-up' : 'trending-down'} 
            size={14} 
            color={positive ? '#4ADE80' : '#FF716C'} 
          />
          <Text style={[styles.trendText, { color: positive ? '#4ADE80' : '#FF716C' }]}>
            {trend}
          </Text>
        </View>
      )}
    </GlassCard>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    marginHorizontal: 4,
    padding: 12,
  },
  header: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 6,
  },
  title: {
    fontSize: 9,
    fontWeight: '900',
    textTransform: 'uppercase',
    color: '#64748B',
    letterSpacing: 1.2,
  },
  value: {
    fontSize: 22,
    fontWeight: '900',
    color: '#F8FAFC',
    letterSpacing: -0.5,
  },
  trendContainer: {
    flexDirection: 'row',
    alignItems: 'center',
    marginTop: 8,
    backgroundColor: 'rgba(255, 255, 255, 0.03)',
    alignSelf: 'flex-start',
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderRadius: 6,
    gap: 4,
  },
  trendText: {
    fontSize: 10,
    fontWeight: '800',
  },
});

