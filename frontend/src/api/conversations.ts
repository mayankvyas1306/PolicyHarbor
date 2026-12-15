import { api } from './client'
import type { Conversation, Message } from './types'
export const listConversations = (limit: number, offset: number) => api.get<Conversation[]>('/conversations', { params: { limit, offset } })
export const getMessages = (id: string) => api.get<Message[]>(`/conversations/${id}/messages`)
export const deleteConversation = (id: string) => api.delete(`/conversations/${id}`)
