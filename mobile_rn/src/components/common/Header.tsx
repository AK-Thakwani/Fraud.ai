import React, { useContext } from 'react';
import {View, Text, StyleSheet, Image, TouchableOpacity} from 'react-native';
import {MaterialIcons} from '@expo/vector-icons';
import {useTheme} from '../../theme/ThemeProvider';
import { AuthContext } from '../../context/AuthContext';

import { useNavigation } from '@react-navigation/native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

export default function Header({ 
  showBack = false, 
  onBack,
  title
}: { 
  showBack?: boolean, 
  onBack?: () => void,
  title?: string
}) {
  const {colors, spacing} = useTheme();
  const {user} = useContext(AuthContext);
  const navigation = useNavigation<any>();
  const insets = useSafeAreaInsets();

  const handleBack = () => {
    if (onBack) {
      onBack();
    } else {
      navigation.goBack();
    }
  };
  
  return (
    <View style={[
      styles.container, 
      {
        backgroundColor: 'rgba(15, 23, 42, 0.8)', 
        paddingHorizontal: spacing.lg, 
        paddingTop: Math.max(insets.top, 10), 
        paddingBottom: 15,
        borderBottomWidth: 1,
        borderBottomColor: 'rgba(255, 255, 255, 0.05)',
      }
    ]}>
      <View style={styles.leftContainer}>
        {showBack ? (
          <TouchableOpacity onPress={handleBack} style={styles.backButton}>
            <MaterialIcons name="chevron-left" size={24} color="#00D9FF" />
          </TouchableOpacity>
        ) : (
          <View style={styles.avatarBorder}>
            <Image source={require('../../../assets/avatar.png')} style={styles.avatar} />
          </View>
        )}
        <View style={{ marginLeft: showBack ? 0 : 8 }}>
          <Text style={styles.greeting}>SYSTEM SECURE</Text>
          <Text style={styles.title}>{title || 'Forensic Lab'}</Text>
        </View>
      </View>
      <View style={styles.actions}>
        <TouchableOpacity 
          style={styles.supportButton} 
          onPress={() => navigation.navigate('Support')}
        >
          <MaterialIcons name="bolt" size={20} color="#00D9FF" />
        </TouchableOpacity>
        <TouchableOpacity style={styles.notificationButton}>
          <MaterialIcons name="notifications-none" size={24} color="#64748B" />
          <View style={styles.badge} />
        </TouchableOpacity>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  leftContainer: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  avatarBorder: {
    padding: 2,
    borderRadius: 22,
    borderWidth: 1,
    borderColor: 'rgba(0, 217, 255, 0.3)',
    backgroundColor: 'rgba(0, 217, 255, 0.05)',
  },
  avatar: {
    width: 36,
    height: 36,
    borderRadius: 18,
  },
  backButton: {
    width: 40,
    height: 40,
    borderRadius: 12,
    backgroundColor: 'rgba(255, 255, 255, 0.03)',
    justifyContent: 'center',
    alignItems: 'center',
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.05)',
  },
  greeting: {
    fontSize: 9,
    fontWeight: '900',
    color: '#00D9FF',
    letterSpacing: 1.5,
    opacity: 0.8,
  },
  title: {
    fontSize: 18,
    fontWeight: '800',
    color: '#F8FAFC',
    marginTop: -1,
  },
  actions: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
  },
  supportButton: {
    width: 38,
    height: 38,
    borderRadius: 12,
    backgroundColor: 'rgba(0, 217, 255, 0.1)',
    justifyContent: 'center',
    alignItems: 'center',
    borderWidth: 1,
    borderColor: 'rgba(0, 217, 255, 0.2)',
  },
  notificationButton: {
    width: 38,
    height: 38,
    borderRadius: 12,
    backgroundColor: 'rgba(255, 255, 255, 0.03)',
    justifyContent: 'center',
    alignItems: 'center',
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.05)',
    position: 'relative',
  },
  badge: {
    position: 'absolute',
    top: 10,
    right: 10,
    width: 8,
    height: 8,
    borderRadius: 4,
    backgroundColor: '#FF716C',
    borderWidth: 1.5,
    borderColor: '#0F172A',
  },
});

