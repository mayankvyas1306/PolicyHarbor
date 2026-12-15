import axios, { AxiosError, type AxiosRequestConfig } from 'axios'
import { ApiError, type ApiErrorShape, type Tokens } from './types'

const baseURL = import.meta.env.VITE_API_BASE_URL || 'http://localhost:8000'
let accessToken: string | null = null
let refreshToken: string | null = localStorage.getItem('refresh_token')
let refreshPromise: Promise<Tokens> | null = null
let onLogout: (() => void) | null = null
let sessionVersion = 0
export const setLogoutHandler = (handler: (() => void) | null) => { onLogout = handler }
function storeTokens(tokens: Tokens) {
  accessToken = tokens.access_token
  refreshToken = tokens.refresh_token
  localStorage.setItem('refresh_token', tokens.refresh_token)
}
export const setTokens = (tokens: Tokens) => { sessionVersion++; refreshPromise = null; storeTokens(tokens) }
export const clearTokens = () => { sessionVersion++; refreshPromise = null; accessToken = null; refreshToken = null; localStorage.removeItem('refresh_token') }
export const hasRefreshToken = () => Boolean(refreshToken)

const raw = axios.create({ baseURL, headers: { 'Content-Type': 'application/json' } })
const parseError = (error: AxiosError<ApiErrorShape>) => {
  const status = error.response?.status ?? 0
  const payload = error.response?.data?.error
  return new ApiError(status, payload?.message || (status === 0 ? 'Could not reach PolicyHarbor. Check your connection and try again.' : 'Something went wrong'), payload?.code || 'request_error')
}
async function refresh(): Promise<Tokens> {
  if (!refreshToken) throw new ApiError(401, 'Invalid or expired credentials')
  if (!refreshPromise) {
    const version = sessionVersion
    const pending = raw.post<Tokens>('/auth/refresh', { refresh_token: refreshToken })
      .then(({ data }) => {
        if (version !== sessionVersion) throw new ApiError(401, 'Session changed')
        storeTokens(data)
        return data
      })
      .catch(error => { throw error instanceof AxiosError ? parseError(error) : error })
      .finally(() => { if (refreshPromise === pending) refreshPromise = null })
    refreshPromise = pending
  }
  return refreshPromise
}
export async function request<T>(config: AxiosRequestConfig, retried = false): Promise<T> {
  const version = sessionVersion
  const sentToken = accessToken
  const canRefresh = !/^\/auth\/(login|register|refresh)$/.test(config.url || '')
  try {
    const response = await raw.request<T>({ ...config, headers: { ...config.headers, ...(canRefresh && sentToken ? { Authorization: `Bearer ${sentToken}` } : {}) } })
    if (canRefresh && sessionVersion !== version) throw new ApiError(401, 'Session changed')
    return response.data
  } catch (caught) {
    const error = caught instanceof AxiosError ? parseError(caught) : caught
    if (error instanceof ApiError && error.status === 401 && !retried && refreshToken && canRefresh && sessionVersion === version) {
      try {
        if (sentToken === accessToken) await refresh()
      } catch (refreshError) {
        if (sessionVersion === version && refreshError instanceof ApiError && refreshError.status === 401) {
          if (onLogout) onLogout()
          else clearTokens()
          throw new ApiError(401, 'Session expired')
        }
        throw refreshError
      }
      return request<T>(config, true)
    }
    throw error
  }
}
export const api = {
  get: <T>(url: string, config?: AxiosRequestConfig) => request<T>({ method: 'GET', url, ...config }),
  post: <T>(url: string, data?: unknown, config?: AxiosRequestConfig) => request<T>({ method: 'POST', url, data, ...config }),
  put: <T>(url: string, data?: unknown, config?: AxiosRequestConfig) => request<T>({ method: 'PUT', url, data, ...config }),
  patch: <T>(url: string, data?: unknown) => request<T>({ method: 'PATCH', url, data }),
  delete: <T = void>(url: string) => request<T>({ method: 'DELETE', url }),
}
