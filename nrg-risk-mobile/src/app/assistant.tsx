
import { useCallback, useEffect, useRef, useState, type ElementRef } from 'react';
import {
  ActivityIndicator,
  KeyboardAvoidingView,
  Modal,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  useColorScheme,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import {
  getAssistantConversation,
  getAssistantHistory,
  postAssistantChat,
  type AssistantHistoryItem,
  type AssistantMessage,
} from '@/api/assistant';
import { ApiError } from '@/api/client';
import { useAuth } from '@/auth/auth-context';

type MessageItem = {
  id: number | string;
  role: 'user' | 'assistant';
  content: string;
  created_at?: string;
};

const SUGGESTIONS = [
  'วิเคราะห์ความเสี่ยงด้านพลังงานของประเทศไทยในปี 2026',
  'อธิบายแนวโน้มการผลิตไฟฟ้าในช่วง 12 เดือนข้างหน้า',
  'ปัจจุบันประเทศไทยพึ่งพาก๊าซธรรมชาติมากแค่ไหน',
];

export default function AssistantScreen() {
  const { token } = useAuth();
  const scheme = useColorScheme();
  const isDark = scheme === 'dark';

  const colors = {
    background: isDark ? '#0F172A' : '#F5F7FB',
    card: isDark ? '#1E293B' : '#FFFFFF',
    text: isDark ? '#F1F5F9' : '#172033',
    muted: isDark ? '#94A3B8' : '#64748B',
    border: isDark ? '#334155' : '#E5EAF2',
    primary: '#2563EB',
    userBubble: '#2563EB',
    assistantBubble: isDark ? '#1E293B' : '#FFFFFF',
    input: isDark ? '#1E293B' : '#FFFFFF',
    subtle: isDark ? '#172554' : '#EFF6FF',
    danger: isDark ? '#FCA5A5' : '#DC2626',
  };

  const scrollRef = useRef<ElementRef<typeof ScrollView>>(null);

  const [messages, setMessages] = useState<MessageItem[]>([]);
  const [conversationId, setConversationId] = useState<number | null>(null);
  const [input, setInput] = useState('');

  const [loading, setLoading] = useState(false);
  const [initializing, setInitializing] = useState(true);
  const [error, setError] = useState('');

  const [history, setHistory] = useState<AssistantHistoryItem[]>([]);
  const [historyVisible, setHistoryVisible] = useState(false);
  const [historyLoading, setHistoryLoading] = useState(false);

  const scrollToBottom = useCallback(() => {
    requestAnimationFrame(() => {
      scrollRef.current?.scrollToEnd({ animated: true });
    });
  }, []);

  const loadHistory = useCallback(async () => {
    if (!token) return;

    try {
      setHistoryLoading(true);
      const result = await getAssistantHistory(token);
      setHistory(result);
    } catch (err) {
      console.error('[Assistant] Load history error:', err);
    } finally {
      setHistoryLoading(false);
    }
  }, [token]);

  useEffect(() => {
    let active = true;

    async function initialize() {
      if (!token) {
        setInitializing(false);
        return;
      }

      try {
        const result = await getAssistantHistory(token);
        if (active) {
          setHistory(result);
        }
      } catch (err) {
        console.error('[Assistant] Initialize error:', err);
      } finally {
        if (active) {
          setInitializing(false);
        }
      }
    }

    initialize();

    return () => {
      active = false;
    };
  }, [token]);

  const startNewChat = useCallback(() => {
    setMessages([]);
    setConversationId(null);
    setInput('');
    setError('');
    setHistoryVisible(false);
  }, []);

  const openConversation = useCallback(
    async (id: number) => {
      if (!token) return;

      try {
        setHistoryLoading(true);
        setError('');

        const result = await getAssistantConversation(id, token);

        setConversationId(result.id);
        setMessages(
          result.messages.map((message: AssistantMessage) => ({
            id: message.id,
            role: message.role,
            content: message.content,
            created_at: message.created_at,
          })),
        );

        setHistoryVisible(false);
        scrollToBottom();
      } catch (err) {
        console.error('[Assistant] Open conversation error:', err);
        setError('ไม่สามารถเปิดบทสนทนานี้ได้');
      } finally {
        setHistoryLoading(false);
      }
    },
    [token, scrollToBottom],
  );

  const sendMessage = useCallback(
    async (messageText?: string) => {
      const message = (messageText ?? input).trim();

      if (!message || loading || !token) return;

      setInput('');
      setError('');
      setLoading(true);

      const temporaryId = `temp-${Date.now()}`;

      const userMessage: MessageItem = {
        id: temporaryId,
        role: 'user',
        content: message,
      };

      setMessages((previous) => [...previous, userMessage]);
      scrollToBottom();

      try {
        const result = await postAssistantChat(
          message,
          conversationId,
          token,
        );

        setConversationId(result.conversation_id);

        setMessages((previous) => [
          ...previous.filter((item) => item.id !== temporaryId),
          {
            id: `user-${Date.now()}`,
            role: 'user',
            content: message,
          },
          {
            id: `assistant-${Date.now()}`,
            role: 'assistant',
            content: result.message,
          },
        ]);

        await loadHistory();
        scrollToBottom();
      } catch (err) {
        console.error('[Assistant] Send message error:', err);

        const errorMessage =
          err instanceof ApiError
            ? err.message
            : 'ไม่สามารถส่งข้อความได้ กรุณาลองใหม่อีกครั้ง';

        setMessages((previous) =>
          previous.filter((item) => item.id !== temporaryId),
        );

        setError(errorMessage);
        setInput(message);
      } finally {
        setLoading(false);
      }
    },
    [
      input,
      loading,
      token,
      conversationId,
      scrollToBottom,
      loadHistory,
    ],
  );

  const formatDate = (value: string) => {
    const date = new Date(value);

    if (Number.isNaN(date.getTime())) return '';

    return date.toLocaleDateString('th-TH', {
      day: 'numeric',
      month: 'short',
      year: 'numeric',
    });
  };

  const renderMessage = (message: MessageItem) => {
    const isUser = message.role === 'user';

    return (
      <View
        key={message.id}
        style={[
          styles.messageRow,
          isUser ? styles.userMessageRow : styles.assistantMessageRow,
        ]}
      >
        {!isUser && (
          <View
            style={[
              styles.avatar,
              { backgroundColor: colors.subtle },
            ]}
          >
            <Text style={styles.avatarText}>AI</Text>
          </View>
        )}

        <View
          style={[
            styles.messageBubble,
            {
              backgroundColor: isUser
                ? colors.userBubble
                : colors.assistantBubble,
              borderColor: isUser ? colors.userBubble : colors.border,
            },
            isUser ? styles.userBubble : styles.assistantBubble,
          ]}
        >
          <Text
            style={[
              styles.messageText,
              { color: isUser ? '#FFFFFF' : colors.text },
            ]}
          >
            {message.content}
          </Text>
        </View>
      </View>
    );
  };

  return (
    <SafeAreaView
      style={[styles.safeArea, { backgroundColor: colors.background }]}
      edges={['top', 'bottom']}
    >
      <KeyboardAvoidingView
        style={styles.container}
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
        keyboardVerticalOffset={Platform.OS === 'ios' ? 8 : 0}
      >
        {/* Header */}
        <View
          style={[
            styles.header,
            {
              backgroundColor: colors.card,
              borderBottomColor: colors.border,
            },
          ]}
        >
          <View style={styles.headerInfo}>
            <View
              style={[
                styles.headerAvatar,
                { backgroundColor: colors.subtle },
              ]}
            >
              <Text style={styles.headerAvatarText}>AI</Text>
            </View>

            <View style={styles.headerTextContainer}>
              <Text style={[styles.headerTitle, { color: colors.text }]}>
                AI Assistant
              </Text>
              <Text style={[styles.headerSubtitle, { color: colors.muted }]}>
                NRG Risk Energy Intelligence
              </Text>
            </View>
          </View>

          <View style={styles.headerActions}>
            <Pressable
              onPress={() => {
                setHistoryVisible(true);
                loadHistory();
              }}
              style={[
                styles.headerButton,
                { borderColor: colors.border },
              ]}
            >
              <Text style={[styles.headerButtonText, { color: colors.text }]}>
                ประวัติ
              </Text>
            </Pressable>

            <Pressable
              onPress={startNewChat}
              style={[
                styles.newChatButton,
                { backgroundColor: colors.primary },
              ]}
            >
              <Text style={styles.newChatButtonText}>+ ใหม่</Text>
            </Pressable>
          </View>
        </View>

        {/* Chat area */}
        <ScrollView
          ref={scrollRef}
          style={styles.chatArea}
          contentContainerStyle={styles.chatContent}
          keyboardShouldPersistTaps="handled"
          onContentSizeChange={scrollToBottom}
        >
          {initializing ? (
            <View style={styles.centerState}>
              <ActivityIndicator size="large" color={colors.primary} />
              <Text style={[styles.stateText, { color: colors.muted }]}>
                กำลังเตรียม AI Assistant...
              </Text>
            </View>
          ) : messages.length === 0 ? (
            <View style={styles.welcomeContainer}>
              <View
                style={[
                  styles.welcomeAvatar,
                  { backgroundColor: colors.subtle },
                ]}
              >
                <Text style={styles.welcomeAvatarText}>AI</Text>
              </View>

              <Text style={[styles.welcomeTitle, { color: colors.text }]}>
                สวัสดี! ฉันคือ NRG Risk AI
              </Text>

              <Text style={[styles.welcomeDescription, { color: colors.muted }]}>
                ผู้ช่วยวิเคราะห์ข้อมูลและความเสี่ยงด้านพลังงาน
                สามารถสอบถามข้อมูลย้อนหลัง แนวโน้มการผลิตไฟฟ้า
                และการคาดการณ์จากระบบได้
              </Text>

              <View style={styles.suggestionsContainer}>
                <Text
                  style={[
                    styles.suggestionsTitle,
                    { color: colors.muted },
                  ]}
                >
                  ลองถามฉันเกี่ยวกับ
                </Text>

                {SUGGESTIONS.map((suggestion) => (
                  <Pressable
                    key={suggestion}
                    onPress={() => sendMessage(suggestion)}
                    disabled={loading}
                    style={[
                      styles.suggestionButton,
                      {
                        backgroundColor: colors.card,
                        borderColor: colors.border,
                      },
                    ]}
                  >
                    <Text
                      style={[
                        styles.suggestionText,
                        { color: colors.text },
                      ]}
                    >
                      {suggestion}
                    </Text>
                    <Text style={{ color: colors.primary }}>›</Text>
                  </Pressable>
                ))}
              </View>
            </View>
          ) : (
            <View style={styles.messagesContainer}>
              {messages.map(renderMessage)}

              {loading && (
                <View style={styles.assistantMessageRow}>
                  <View
                    style={[
                      styles.avatar,
                      { backgroundColor: colors.subtle },
                    ]}
                  >
                    <Text style={styles.avatarText}>AI</Text>
                  </View>

                  <View
                    style={[
                      styles.typingBubble,
                      {
                        backgroundColor: colors.assistantBubble,
                        borderColor: colors.border,
                      },
                    ]}
                  >
                    <ActivityIndicator
                      size="small"
                      color={colors.primary}
                    />
                    <Text style={{ color: colors.muted, fontSize: 13 }}>
                      กำลังวิเคราะห์ข้อมูล...
                    </Text>
                  </View>
                </View>
              )}
            </View>
          )}
        </ScrollView>

        {/* Error */}
        {error !== '' && (
          <View
            style={[
              styles.errorContainer,
              { backgroundColor: isDark ? '#451A1A' : '#FEF2F2' },
            ]}
          >
            <Text style={[styles.errorText, { color: colors.danger }]}>
              {error}
            </Text>
            <Pressable onPress={() => setError('')}>
              <Text style={[styles.dismissText, { color: colors.danger }]}>
                ปิด
              </Text>
            </Pressable>
          </View>
        )}

        {/* Input */}
        <View
          style={[
            styles.inputContainer,
            {
              backgroundColor: colors.card,
              borderTopColor: colors.border,
            },
          ]}
        >
          <TextInput
            value={input}
            onChangeText={setInput}
            placeholder="ถามเกี่ยวกับข้อมูลหรือความเสี่ยงด้านพลังงาน..."
            placeholderTextColor={colors.muted}
            multiline
            maxLength={10000}
            editable={!loading}
            style={[
              styles.textInput,
              {
                color: colors.text,
                backgroundColor: colors.input,
                borderColor: colors.border,
              },
            ]}
          />

          <Pressable
            onPress={() => sendMessage()}
            disabled={!input.trim() || loading}
            style={[
              styles.sendButton,
              {
                backgroundColor:
                  !input.trim() || loading
                    ? colors.muted
                    : colors.primary,
              },
            ]}
          >
            {loading ? (
              <ActivityIndicator color="#FFFFFF" size="small" />
            ) : (
              <Text style={styles.sendButtonText}>ส่ง</Text>
            )}
          </Pressable>
        </View>
      </KeyboardAvoidingView>

      {/* Conversation history modal */}
      <Modal
        visible={historyVisible}
        animationType="slide"
        transparent
        onRequestClose={() => setHistoryVisible(false)}
      >
        <View style={styles.modalOverlay}>
          <Pressable
            style={styles.modalBackdrop}
            onPress={() => setHistoryVisible(false)}
          />

          <View
            style={[
              styles.historyModal,
              { backgroundColor: colors.background },
            ]}
          >
            <View
              style={[
                styles.modalHeader,
                { borderBottomColor: colors.border },
              ]}
            >
              <View>
                <Text style={[styles.modalTitle, { color: colors.text }]}>
                  ประวัติการสนทนา
                </Text>
                <Text style={[styles.modalSubtitle, { color: colors.muted }]}>
                  บทสนทนาที่บันทึกไว้ในระบบ
                </Text>
              </View>

              <Pressable
                onPress={() => setHistoryVisible(false)}
                style={[
                  styles.closeButton,
                  { backgroundColor: colors.card },
                ]}
              >
                <Text style={{ color: colors.text, fontSize: 18 }}>×</Text>
              </Pressable>
            </View>

            <Pressable
              onPress={startNewChat}
              style={[
                styles.historyNewButton,
                { backgroundColor: colors.primary },
              ]}
            >
              <Text style={styles.historyNewButtonText}>
                + เริ่มบทสนทนาใหม่
              </Text>
            </Pressable>

            {historyLoading ? (
              <View style={styles.centerState}>
                <ActivityIndicator size="large" color={colors.primary} />
                <Text style={[styles.stateText, { color: colors.muted }]}>
                  กำลังโหลดประวัติ...
                </Text>
              </View>
            ) : history.length === 0 ? (
              <View style={styles.emptyHistory}>
                <Text style={{ fontSize: 32 }}>💬</Text>
                <Text style={[styles.emptyHistoryTitle, { color: colors.text }]}>
                  ยังไม่มีประวัติการสนทนา
                </Text>
                <Text style={[styles.emptyHistoryText, { color: colors.muted }]}>
                  เมื่อเริ่มสนทนา ข้อมูลจะถูกบันทึกไว้ที่นี่
                </Text>
              </View>
            ) : (
              <ScrollView
                contentContainerStyle={styles.historyList}
                showsVerticalScrollIndicator={false}
              >
                {history.map((item) => (
                  <Pressable
                    key={item.id}
                    onPress={() => openConversation(item.id)}
                    style={[
                      styles.historyItem,
                      {
                        backgroundColor: colors.card,
                        borderColor: colors.border,
                      },
                    ]}
                  >
                    <View style={styles.historyItemContent}>
                      <Text
                        numberOfLines={2}
                        style={[
                          styles.historyItemTitle,
                          { color: colors.text },
                        ]}
                      >
                        {item.title}
                      </Text>

                      <Text
                        style={[
                          styles.historyItemDate,
                          { color: colors.muted },
                        ]}
                      >
                        {formatDate(item.updated_at)}
                      </Text>
                    </View>

                    <Text style={{ color: colors.muted, fontSize: 22 }}>
                      ›
                    </Text>
                  </Pressable>
                ))}
              </ScrollView>
            )}
          </View>
        </View>
      </Modal>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safeArea: {
    flex: 1,
  },
  container: {
    flex: 1,
  },
  header: {
    minHeight: 72,
    paddingHorizontal: 16,
    paddingVertical: 12,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    borderBottomWidth: 1,
  },
  headerInfo: {
    flexDirection: 'row',
    alignItems: 'center',
    flex: 1,
  },
  headerAvatar: {
    width: 42,
    height: 42,
    borderRadius: 14,
    alignItems: 'center',
    justifyContent: 'center',
  },
  headerAvatarText: {
    color: '#2563EB',
    fontWeight: '800',
    fontSize: 15,
  },
  headerTextContainer: {
    marginLeft: 10,
    flex: 1,
  },
  headerTitle: {
    fontSize: 17,
    fontWeight: '700',
  },
  headerSubtitle: {
    fontSize: 11,
    marginTop: 3,
  },
  headerActions: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 7,
  },
  headerButton: {
    paddingHorizontal: 10,
    paddingVertical: 8,
    borderWidth: 1,
    borderRadius: 9,
  },
  headerButtonText: {
    fontSize: 12,
    fontWeight: '600',
  },
  newChatButton: {
    paddingHorizontal: 11,
    paddingVertical: 9,
    borderRadius: 9,
  },
  newChatButtonText: {
    color: '#FFFFFF',
    fontSize: 12,
    fontWeight: '700',
  },
  chatArea: {
    flex: 1,
  },
  chatContent: {
    flexGrow: 1,
    padding: 16,
  },
  centerState: {
    flex: 1,
    minHeight: 180,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 12,
  },
  stateText: {
    fontSize: 13,
  },
  welcomeContainer: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 30,
  },
  welcomeAvatar: {
    width: 68,
    height: 68,
    borderRadius: 22,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 18,
  },
  welcomeAvatarText: {
    fontSize: 24,
    fontWeight: '800',
    color: '#2563EB',
  },
  welcomeTitle: {
    fontSize: 21,
    fontWeight: '800',
    textAlign: 'center',
  },
  welcomeDescription: {
    fontSize: 13,
    lineHeight: 21,
    textAlign: 'center',
    marginTop: 10,
    maxWidth: 310,
  },
  suggestionsContainer: {
    width: '100%',
    marginTop: 30,
    gap: 10,
  },
  suggestionsTitle: {
    fontSize: 12,
    fontWeight: '600',
    marginBottom: 2,
  },
  suggestionButton: {
    minHeight: 54,
    paddingHorizontal: 14,
    paddingVertical: 12,
    borderWidth: 1,
    borderRadius: 13,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 10,
  },
  suggestionText: {
    flex: 1,
    fontSize: 13,
    lineHeight: 19,
  },
  messagesContainer: {
    gap: 18,
    paddingVertical: 8,
  },
  messageRow: {
    flexDirection: 'row',
    alignItems: 'flex-end',
    gap: 8,
  },
  userMessageRow: {
    justifyContent: 'flex-end',
  },
  assistantMessageRow: {
    justifyContent: 'flex-start',
  },
  avatar: {
    width: 30,
    height: 30,
    borderRadius: 10,
    alignItems: 'center',
    justifyContent: 'center',
  },
  avatarText: {
    fontSize: 10,
    fontWeight: '800',
    color: '#2563EB',
  },
  messageBubble: {
    maxWidth: '84%',
    paddingHorizontal: 14,
    paddingVertical: 11,
    borderRadius: 17,
    borderWidth: 1,
  },
  userBubble: {
    borderBottomRightRadius: 5,
  },
  assistantBubble: {
    borderBottomLeftRadius: 5,
  },
  messageText: {
    fontSize: 14,
    lineHeight: 22,
  },
  typingBubble: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 9,
    paddingHorizontal: 14,
    paddingVertical: 12,
    borderRadius: 16,
    borderBottomLeftRadius: 5,
    borderWidth: 1,
  },
  errorContainer: {
    marginHorizontal: 14,
    marginBottom: 8,
    paddingHorizontal: 12,
    paddingVertical: 10,
    borderRadius: 10,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  errorText: {
    flex: 1,
    fontSize: 12,
    lineHeight: 18,
  },
  dismissText: {
    fontSize: 12,
    fontWeight: '700',
  },
  inputContainer: {
    paddingHorizontal: 12,
    paddingVertical: 10,
    borderTopWidth: 1,
    flexDirection: 'row',
    alignItems: 'flex-end',
    gap: 9,
  },
  textInput: {
    flex: 1,
    minHeight: 44,
    maxHeight: 120,
    paddingHorizontal: 13,
    paddingVertical: 11,
    borderWidth: 1,
    borderRadius: 13,
    fontSize: 14,
    lineHeight: 20,
  },
  sendButton: {
    height: 44,
    minWidth: 54,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 12,
  },
  sendButtonText: {
    color: '#FFFFFF',
    fontSize: 14,
    fontWeight: '700',
  },
  modalOverlay: {
    flex: 1,
    justifyContent: 'flex-end',
  },
  modalBackdrop: {
  ...StyleSheet.absoluteFill,
  backgroundColor: 'rgba(0,0,0,0.45)',
  },
  historyModal: {
    height: '82%',
    borderTopLeftRadius: 24,
    borderTopRightRadius: 24,
    paddingHorizontal: 18,
    paddingTop: 20,
    paddingBottom: 20,
  },
  modalHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingBottom: 16,
    borderBottomWidth: 1,
  },
  modalTitle: {
    fontSize: 19,
    fontWeight: '800',
  },
  modalSubtitle: {
    fontSize: 12,
    marginTop: 4,
  },
  closeButton: {
    width: 36,
    height: 36,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
  },
  historyNewButton: {
    marginTop: 16,
    paddingVertical: 13,
    borderRadius: 12,
    alignItems: 'center',
  },
  historyNewButtonText: {
    color: '#FFFFFF',
    fontSize: 13,
    fontWeight: '700',
  },
  emptyHistory: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 10,
  },
  emptyHistoryTitle: {
    fontSize: 15,
    fontWeight: '700',
  },
  emptyHistoryText: {
    fontSize: 12,
    textAlign: 'center',
  },
  historyList: {
    paddingTop: 14,
    paddingBottom: 30,
    gap: 10,
  },
  historyItem: {
    minHeight: 72,
    paddingHorizontal: 14,
    paddingVertical: 12,
    borderRadius: 13,
    borderWidth: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  historyItemContent: {
    flex: 1,
    gap: 6,
  },
  historyItemTitle: {
    fontSize: 13,
    fontWeight: '600',
    lineHeight: 19,
  },
  historyItemDate: {
    fontSize: 11,
  },
});
