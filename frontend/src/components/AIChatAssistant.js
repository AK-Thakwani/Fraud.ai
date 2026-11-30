import React, { useState, useRef, useEffect } from 'react';
import { aiAPI } from '../services/api';

export function AIChatAssistant({ initialMessage = "", transactionContext = null }) {
  const [isOpen, setIsOpen] = useState(false);
  const [messages, setMessages] = useState([]);
  const [input, setInput] = useState("");
  const [isTyping, setIsTyping] = useState(false);
  const [streamingContent, setStreamingContent] = useState("");
  const [streamingReasoning, setStreamingReasoning] = useState("");
  const messagesEndRef = useRef(null);

  const scrollToBottom = () => {
    messagesEndRef.current?.scrollIntoView({ behavior: "smooth" });
  };

  useEffect(() => {
    scrollToBottom();
  }, [messages, streamingContent]);

  useEffect(() => {
    if (transactionContext) {
      setIsOpen(true);
      const autoPrompt = `Please analyze transaction TXN-${transactionContext.id || 'XXXXX'} for ${transactionContext.merchant_name || transactionContext.merchant}. Is this a safe transaction or should I be worried?`;
      // Delay slightly to allow state to settle
      setTimeout(() => {
        sendMessage(autoPrompt, messages);
      }, 100);
    }
  }, [transactionContext]);

  const sendMessage = async (text, currentMessages) => {
    if (!text.trim() || isTyping) return;

    const userMessage = { role: "user", content: text };
    setMessages(prev => [...prev, userMessage]);
    setIsTyping(true);
    setStreamingContent("");
    setStreamingReasoning("");

    try {
      // Create the messages array for the API
      const apiMessages = [...currentMessages.map(m => ({ role: m.role, content: m.content })), userMessage];
      
      // If there's transaction context, inject it as a hidden system instruction or context
      if (transactionContext) {
        apiMessages.unshift({
          role: "system",
          content: `CONTEXT: The investigator is asking about Transaction ID: ${transactionContext.id}, Amount: ${transactionContext.amount}, Merchant: ${transactionContext.merchant_name}, Risk Score: ${transactionContext.riskScore}.`
        });
      }

      const response = await fetch(`${process.env.REACT_APP_API_URL || 'http://localhost:5000/api'}/ai/chat`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Authorization': `Bearer ${localStorage.getItem('token')}`
        },
        body: JSON.stringify({ messages: apiMessages })
      });

      const reader = response.body.getReader();
      const decoder = new TextDecoder();
      let fullContent = "";
      let fullReasoning = "";

      while (true) {
        const { value, done } = await reader.read();
        if (done) break;

        const chunk = decoder.decode(value);
        const lines = chunk.split('\n');
        
        for (const line of lines) {
          if (line.startsWith('data: ')) {
            const dataStr = line.replace('data: ', '').trim();
            if (dataStr === '[DONE]') break;
            
            try {
              const data = JSON.parse(dataStr);
              if (data.reasoning) {
                fullReasoning += data.reasoning;
                setStreamingReasoning(fullReasoning);
              }
              if (data.content) {
                fullContent += data.content;
                setStreamingContent(fullContent);
              }
            } catch (e) {
              // Ignore parse errors from partial chunks
            }
          }
        }
      }

      setMessages(prev => [...prev, { 
        role: "assistant", 
        content: fullContent,
        reasoning: fullReasoning 
      }]);
      setStreamingContent("");
      setStreamingReasoning("");

    } catch (err) {
      console.error('Chat error:', err);
      setMessages(prev => [...prev, { role: "assistant", content: "Error: Could not connect to Neural Sentinel. Check NVIDIA_API_KEY." }]);
    } finally {
      setIsTyping(false);
    }
  };

  const handleSend = (e) => {
    e.preventDefault();
    const currentInput = input;
    setInput("");
    sendMessage(currentInput, messages);
  };

  return (
    <div className="fixed bottom-6 right-6 z-[9999]">
      {/* Floating Bubble */}
      {!isOpen && (
        <button 
          onClick={() => setIsOpen(true)}
          className="w-14 h-14 bg-primary rounded-full shadow-[0_0_20px_rgba(121,227,255,0.4)] flex items-center justify-center hover:scale-110 transition-all pulse-alert border border-white/20"
        >
          <span className="material-symbols-outlined text-on-primary text-3xl">psychology</span>
        </button>
      )}

      {/* Chat Window */}
      {isOpen && (
        <div className="w-[380px] h-[550px] bg-surface-container border border-outline-variant/20 rounded-2xl shadow-2xl flex flex-col overflow-hidden animate-slide-up">
          {/* Header */}
          <div className="bg-primary/10 border-b border-outline-variant/10 p-4 flex items-center justify-between">
            <div className="flex items-center gap-3">
              <div className="w-8 h-8 bg-primary rounded-lg flex items-center justify-center shadow-lg">
                <span className="material-symbols-outlined text-white text-xl">smart_toy</span>
              </div>
              <div>
                <h3 className="text-xs font-bold uppercase tracking-tighter text-on-surface">Neural Sentinel</h3>
                <div className="flex items-center gap-1.5">
                  <span className="w-1.5 h-1.5 bg-green-400 rounded-full animate-pulse"></span>
                  <span className="text-[10px] text-slate-400 uppercase font-mono">DeepSeek-V3 Active</span>
                </div>
              </div>
            </div>
            <button onClick={() => setIsOpen(false)} className="text-on-surface-variant hover:text-on-surface">
              <span className="material-symbols-outlined">close</span>
            </button>
          </div>

          {/* Messages Area */}
          <div className="flex-1 overflow-y-auto p-4 space-y-4 bg-surface-container-low/30 custom-scrollbar">
            {messages.length === 0 && (
              <div className="text-center py-10 opacity-40">
                <span className="material-symbols-outlined text-5xl mb-2 text-primary">analytics</span>
                <p className="text-[10px] uppercase font-mono tracking-widest">Neural Analysis Console</p>
                <p className="text-xs mt-2 px-6">Ask me about specific transactions, risk factors, or fraud patterns.</p>
              </div>
            )}
            
            {messages.map((m, i) => (
              <div key={i} className={`flex ${m.role === 'user' ? 'justify-end' : 'justify-start'}`}>
                <div className={`max-w-[85%] p-3 rounded-xl text-xs leading-relaxed ${
                  m.role === 'user' 
                    ? 'bg-primary text-on-primary rounded-tr-none shadow-md' 
                    : 'bg-surface-variant text-on-surface rounded-tl-none border border-outline-variant/10'
                }`}>
                  {m.reasoning && (
                    <details className="mb-2 opacity-60 border-b border-white/10 pb-2">
                      <summary className="cursor-pointer text-[9px] font-mono hover:opacity-100">AI Thinking Logic</summary>
                      <p className="mt-1 italic font-mono text-[10px] whitespace-pre-wrap">{m.reasoning}</p>
                    </details>
                  )}
                  {m.content}
                </div>
              </div>
            ))}

            {/* Streaming Area */}
            {(streamingReasoning || streamingContent) && (
              <div className="flex justify-start">
                <div className="max-w-[85%] p-3 rounded-xl rounded-tl-none bg-surface-variant text-on-surface border border-outline-variant/20 shadow-xl">
                  {streamingReasoning && (
                    <div className="mb-2 opacity-50 font-mono text-[9px] italic border-b border-white/5 pb-2">
                       🔍 Exploring neural pathways... 
                       <div className="max-h-24 overflow-y-auto mt-1">{streamingReasoning}</div>
                    </div>
                  )}
                  <p className="text-xs whitespace-pre-wrap">{streamingContent}</p>
                </div>
              </div>
            )}
            
            <div ref={messagesEndRef} />
          </div>

          {/* Input Area */}
          <form onSubmit={handleSend} className="p-4 bg-surface-container border-t border-outline-variant/10">
            <div className="relative">
              <input 
                type="text" 
                value={input}
                onChange={(e) => setInput(e.target.value)}
                placeholder={isTyping ? "Consulting Neural Sentinel..." : "Consult the AI investigator..."}
                disabled={isTyping}
                className="w-full bg-surface-container-high border border-outline-variant/20 rounded-full px-5 py-3 text-xs focus:outline-none focus:border-primary pr-12 transition-all placeholder:opacity-50"
              />
              <button 
                type="submit" 
                disabled={!input.trim() || isTyping}
                className="absolute right-2 top-1/2 -translate-y-1/2 w-8 h-8 flex items-center justify-center text-primary disabled:opacity-30 disabled:grayscale"
              >
                <span className="material-symbols-outlined">send</span>
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
