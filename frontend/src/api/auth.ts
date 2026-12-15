import { api, setTokens } from './client'
import type { Tokens, User } from './types'
export async function login(data: { email: string; password: string }) {
  const { user, ...tokens } = await api.post<Tokens & { user: User }>('/auth/login', data)
  setTokens(tokens)
  return user
}
export const register = (data: { email: string; password: string }) => api.post<User>('/auth/register', data)
export const me = () => api.get<User>('/auth/me')
