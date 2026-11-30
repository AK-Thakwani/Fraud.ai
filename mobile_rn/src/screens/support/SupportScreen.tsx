import React, { useState, useRef } from 'react';
import { View, Text, StyleSheet, ScrollView, TextInput, TouchableOpacity, StatusBar, KeyboardAvoidingView, Platform, ActivityIndicator, Keyboard } from 'react-native';
import Header from '../../components/common/Header';
import { LinearGradient } from 'expo-linear-gradient';
import GlassCard from '../../components/common/GlassCard';
import { MaterialIcons, Ionicons } from '@expo/vector-icons';
import { aiAPI, transactionAPI } from '../../api/services';
import AsyncStorage from '@react-native-async-storage/async-storage';
import API from '../../api/config';
import { useNavigation } from '@react-navigation/native';

interface Message {
  id: number;
  text: string;
  sender: 'ai' | 'user';
  details?: any;
}

import { useSafeAreaInsets } from 'react-native-safe-area-context';

export default function SupportScreen() {
  const insets = useSafeAreaInsets();
  const navigation = useNavigation();
  // ... rest of state stays same
  const [query, setQuery] = useState('');
  const [transactions, setTransactions] = useState<any[]>([]);
  const [messages, setMessages] = useState<Message[]>([
    { 
      id: 1, 
      text: 'Neural Sentinel online. I am monitoring all financial nodes. How can I assist your investigation today?', 
      sender: 'ai' 
    }
  ]);
  const [loading, setLoading] = useState(false);
  const scrollViewRef = useRef<ScrollView>(null);

  React.useEffect(() => {
    const fetchContext = async () => {
      try {
        const token = await AsyncStorage.getItem('userToken');
        if (!token) return; // DON'T FETCH IF NO TOKEN (STABILITY FIX)

        const response = await transactionAPI.getTransactions(10);
        if (response && response.transactions) {
          setTransactions(response.transactions);
        }
      } catch (err) {
        console.error('Failed to fetch context transactions', err);
      }
    };
    fetchContext();

    // Auto-scroll when keyboard opens
    const showSubscription = Keyboard.addListener('keyboardDidShow', () => {
      scrollViewRef.current?.scrollToEnd({ animated: true });
    });

    return () => {
      showSubscription.remove();
    };
  }, []);

  const handleSend = async () => {
    if (!query.trim() || loading) return;

    const userText = query.trim();
    const userMsg: Message = { id: Date.now(), text: userText, sender: 'user' };
    
    // Add user message to UI
    const updatedMessages = [...messages, userMsg];
    setMessages(updatedMessages);
    setQuery('');
    setLoading(true);

    // Check for "scan" or "check" intent
    const isScanRequest = userText.toLowerCase().includes('scan') || 
                         userText.toLowerCase().includes('check this') || 
                         userText.toLowerCase().includes('suspicious');

    try {
      const txContext = transactions.map(t => 
        `[Transaction: ${t.merchant_name || t.merchant}] 
         Amount: $${t.amount}
         Status: ${t.risk || 'Analyzing'} 
         Safety Score: ${t.riskScore ? (t.riskScore * 100).toFixed(0) : 'N/A'}%
         Reason: ${t.explanation || 'Still checking details...'}`
      ).join('\n---\n');

      const systemPrompt = {
        role: 'system',
        content: `You are Fraud.ai's Financial Safety Coach. You help common people understand their money's safety.
        
        HUMANIZED RULES:
        1. USE SIMPLE LANGUAGE. No technical terms like "velocity" or "heuristics".
        2. BE EMPATHETIC. If a transaction is blocked, explain it kindly.
        3. BE CONCISE. One or two short sentences only.
        4. STAY CONSISTENT. Always use the Safety Score and Status provided in the context below. If the score is 80%, tell the user it is 80%.
        
        LIVE TRANSACTION DATA (Dashboard Data):
        ${txContext}`
      };

      const chatMessages = [
        systemPrompt,
        ...messages.map(m => ({
          role: m.sender === 'user' ? 'user' : 'assistant',
          content: m.text
        })), 
        { role: 'user', content: userText }
      ];

      // Call real AI API
      const response = await fetch(`${API.API_BASE_URL}/api/ai/chat`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Authorization': `Bearer ${await AsyncStorage.getItem('userToken')}`
        },
        body: JSON.stringify({ 
          messages: chatMessages,
          stream: false 
        })
      });

      const data = await response.json();
      
      if (data.success && data.content) {
        const aiMsg: Message = {
          id: Date.now() + 1,
          text: data.content,
          sender: 'ai'
        };
        setMessages(prev => [...prev, aiMsg]);
      } else {
        throw new Error(data.message || 'Failed to get AI response');
      }
      
      setLoading(false);
      setTimeout(() => scrollViewRef.current?.scrollToEnd({ animated: true }), 100);
      
    } catch (err: any) {
      console.error('Chat Error:', err);
      const errorMsg: Message = {
        id: Date.now() + 1,
        text: '⚠️ Communication relay failed. Please verify neural link and try again.',
        sender: 'ai'
      };
      setMessages(prev => [...prev, errorMsg]);
    } finally {
      setLoading(false);
      setTimeout(() => {
        scrollViewRef.current?.scrollToEnd({ animated: true });
      }, 100);
    }
  };

  return (
    <View style={styles.container}>
      <StatusBar barStyle="light-content" />
      <LinearGradient
        colors={['#0F172A', '#1E293B']}
        style={styles.background}
      />
      <Header showBack onBack={() => navigation.goBack()} title="Security Support" />
      
      <KeyboardAvoidingView 
        behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
        style={styles.content}
        keyboardVerticalOffset={Platform.OS === 'ios' ? 0 : 0}
      >
        <View style={styles.chatHeader}>
          <View style={styles.botInfo}>
            <View style={styles.botIcon}>
              <MaterialIcons name="smart-toy" size={20} color="#00D9FF" />
            </View>
            <View>
              <Text style={styles.botName}>AI Security Co-Pilot</Text>
              <View style={styles.statusRow}>
                <View style={styles.onlineDot} />
                <Text style={styles.statusText}>Neural Link Active</Text>
              </View>
            </View>
          </View>
        </View>

        <ScrollView 
          ref={scrollViewRef}
          style={{ flex: 1 }}
          contentContainerStyle={styles.messageContent}
          onContentSizeChange={() => scrollViewRef.current?.scrollToEnd({ animated: true })}
        >
          {messages.map((msg) => (
            <View 
              key={msg.id} 
              style={[
                styles.messageRow, 
                msg.sender === 'user' ? styles.userRow : styles.aiRow
              ]}
            >
              {msg.sender === 'ai' && (
                <View style={styles.aiAvatar}>
                  <MaterialIcons name="memory" size={14} color="#00D9FF" />
                </View>
              )}
              <View style={[
                styles.messageBubble,
                msg.sender === 'user' ? styles.userBubble : styles.aiBubble
              ]}>
                <Text style={[
                  styles.messageText,
                  msg.sender === 'user' ? styles.userText : styles.aiText
                ]}>
                  {msg.text}
                </Text>
              </View>
            </View>
          ))}
          {loading && (
            <View style={[styles.messageRow, styles.aiRow]}>
              <View style={styles.aiAvatar}>
                <MaterialIcons name="memory" size={14} color="#00D9FF" />
              </View>
              <View style={[styles.messageBubble, styles.aiBubble, { paddingVertical: 8, paddingHorizontal: 12 }]}>
                <View style={{ flexDirection: 'row', gap: 4, alignItems: 'center' }}>
                  <Text style={[styles.messageText, styles.aiText, { fontStyle: 'italic', fontSize: 12 }]}>Neural Sentinel is thinking...</Text>
                  <ActivityIndicator size="small" color="#00D9FF" />
                </View>
              </View>
            </View>
          )}
        </ScrollView>
        
        <View style={[styles.inputArea, { paddingBottom: Math.max(insets.bottom, 20) }]}>
          <View style={styles.inputContainer}>
            <TextInput
              style={styles.input}
              placeholder="Ask anything..."
              placeholderTextColor="#64748B"
              value={query}
              onChangeText={setQuery}
              multiline
              onFocus={() => setTimeout(() => scrollViewRef.current?.scrollToEnd({ animated: true }), 100)}
            />
            <TouchableOpacity 
              style={[styles.sendButton, (!query.trim() || loading) && styles.sendButtonDisabled]}
              onPress={handleSend}
              disabled={!query.trim() || loading}
            >
              {loading ? (
                <ActivityIndicator size="small" color="#00D9FF" />
              ) : (
                <MaterialIcons name="send" size={20} color={query.trim() ? "#00D9FF" : "#334155"} />
              )}
            </TouchableOpacity>
          </View>
        </View>
      </KeyboardAvoidingView>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: '#0F172A' },
  background: { position: 'absolute', top: 0, left: 0, right: 0, bottom: 0 },
  content: { flex: 1 },
  chatHeader: {
    paddingHorizontal: 20,
    paddingBottom: 16,
    borderBottomWidth: 1,
    borderBottomColor: 'rgba(255, 255, 255, 0.05)',
  },
  botInfo: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
  },
  botIcon: {
    width: 36,
    height: 36,
    borderRadius: 8,
    backgroundColor: 'rgba(0, 217, 255, 0.1)',
    justifyContent: 'center',
    alignItems: 'center',
    borderWidth: 1,
    borderColor: 'rgba(0, 217, 255, 0.2)',
  },
  botName: {
    fontSize: 15,
    fontWeight: 'bold',
    color: '#F8FAFC',
  },
  statusRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    marginTop: 2,
  },
  onlineDot: {
    width: 6,
    height: 6,
    borderRadius: 3,
    backgroundColor: '#4ADE80',
  },
  statusText: {
    fontSize: 9,
    color: 'rgba(0, 217, 255, 0.8)',
    textTransform: 'uppercase',
    letterSpacing: 1,
    fontWeight: 'bold',
  },
  messageList: {
    flex: 1,
  },
  messageContent: {
    padding: 20,
    gap: 16,
  },
  messageRow: {
    flexDirection: 'row',
    alignItems: 'flex-end',
    gap: 8,
    maxWidth: '85%',
  },
  userRow: {
    alignSelf: 'flex-end',
  },
  aiRow: {
    alignSelf: 'flex-start',
  },
  aiAvatar: {
    width: 24,
    height: 24,
    borderRadius: 12,
    backgroundColor: 'rgba(0, 217, 255, 0.1)',
    justifyContent: 'center',
    alignItems: 'center',
    borderWidth: 1,
    borderColor: 'rgba(0, 217, 255, 0.2)',
  },
  messageBubble: {
    padding: 12,
    borderRadius: 16,
    flexShrink: 1,
    minHeight: 40,
    minWidth: 60,
  },
  userBubble: {
    backgroundColor: 'rgba(30, 41, 59, 0.8)',
    borderBottomRightRadius: 4,
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.05)',
  },
  aiBubble: {
    backgroundColor: 'rgba(15, 23, 42, 0.6)',
    borderBottomLeftRadius: 4,
    borderLeftWidth: 2,
    borderLeftColor: '#00D9FF',
  },
  messageText: {
    fontSize: 14,
    lineHeight: 20,
  },
  userText: {
    color: '#F8FAFC',
  },
  aiText: {
    color: '#CBD5E1',
  },
  detailsGrid: {
    flexDirection: 'row',
    gap: 12,
    marginTop: 12,
    paddingTop: 12,
    borderTopWidth: 1,
    borderTopColor: 'rgba(255, 255, 255, 0.05)',
  },
  detailItem: {
    flex: 1,
  },
  detailLabel: {
    fontSize: 8,
    color: '#64748B',
    textTransform: 'uppercase',
    letterSpacing: 1,
    marginBottom: 2,
  },
  detailVal: {
    fontSize: 12,
    fontWeight: 'bold',
    color: '#00D9FF',
  },
  inputArea: {
    padding: 20,
    paddingBottom: Platform.OS === 'ios' ? 110 : 100,
  },
  inputContainer: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: 'rgba(30, 41, 59, 0.5)',
    borderRadius: 24,
    paddingLeft: 20,
    paddingRight: 8,
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.05)',
  },
  input: {
    flex: 1,
    color: '#F8FAFC',
    fontSize: 14,
    paddingVertical: 12,
    maxHeight: 100,
  },
  sendButton: {
    width: 36,
    height: 36,
    borderRadius: 18,
    justifyContent: 'center',
    alignItems: 'center',
  },
  sendButtonDisabled: {
    opacity: 0.5,
  }
});
