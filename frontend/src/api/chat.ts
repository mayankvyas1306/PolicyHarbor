import { api } from './client'
import type { ChatResponse, Topic } from './types'

export const sendMessage = (message: string, conversation_id?: string, topic?: Topic) =>
  api.post<ChatResponse>('/chat', { message, conversation_id, topic })
