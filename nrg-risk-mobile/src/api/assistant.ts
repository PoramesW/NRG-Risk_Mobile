import { apiRequest } from './client';

export type AssistantChatResponse = {
  conversation_id: number;
  message: string;
  title: string;
};

export type AssistantHistoryItem = {
  id: number;
  title: string;
  created_at: string;
  updated_at: string;
};

export type AssistantMessage = {
  id: number;
  role: 'user' | 'assistant';
  content: string;
  created_at: string;
};

export type AssistantConversation = {
  id: number;
  title: string;
  created_at: string;
  updated_at: string;
  messages: AssistantMessage[];
};

export function postAssistantChat(
  message: string,
  conversationId: number | null,
  token: string,
) {
  return apiRequest<AssistantChatResponse>('/assistant/chat', {
    method: 'POST',
    token,
    body: {
      message,
      conversation_id: conversationId,
    },
    timeoutMs: 90000,
  });
}

export function getAssistantHistory(token: string) {
  return apiRequest<AssistantHistoryItem[]>('/assistant/history', {
    token,
  });
}

export function getAssistantConversation(id: number, token: string) {
  return apiRequest<AssistantConversation>(
    `/assistant/history/${id}`,
    { token },
  );
}