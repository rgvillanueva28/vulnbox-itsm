const TOKEN_KEY = 'itsm_token'
const API_BASE = '/api/v1'

export const getToken = (): string | null => localStorage.getItem(TOKEN_KEY)
export const setToken = (token: string): void => localStorage.setItem(TOKEN_KEY, token)
export const clearToken = (): void => localStorage.removeItem(TOKEN_KEY)

export class ApiError extends Error {
  status: number

  constructor(message: string, status: number) {
    super(message)
    this.name = 'ApiError'
    this.status = status
  }
}

export interface RequestOptions extends Omit<RequestInit, 'body'> {
  json?: unknown
  body?: BodyInit | null
}

export function request(path: string, opts: RequestOptions = {}): Promise<Response> {
  const { json, body, ...init } = opts
  const headers = new Headers(init.headers)
  const token = getToken()
  if (token) headers.set('Authorization', `Bearer ${token}`)

  let payload: BodyInit | null | undefined = body
  if (json !== undefined) {
    headers.set('Content-Type', 'application/json')
    payload = JSON.stringify(json)
  }
  return fetch(API_BASE + path, { ...init, headers, body: payload })
}

async function failure(res: Response): Promise<ApiError> {
  let message = res.statusText || `HTTP ${res.status}`
  try {
    const data: unknown = await res.json()
    if (data && typeof data === 'object' && 'error' in data) message = String(data.error)
  } catch {
    // body was not JSON; keep the status-based message
  }
  return new ApiError(message, res.status)
}

export async function api<T>(path: string, opts: RequestOptions = {}): Promise<T> {
  const res = await request(path, opts)
  if (!res.ok) throw await failure(res)
  const text = await res.text()
  return (text ? JSON.parse(text) : null) as T
}

export async function apiText(path: string, opts: RequestOptions = {}): Promise<string> {
  const res = await request(path, opts)
  if (!res.ok) throw await failure(res)
  return res.text()
}

export async function fetchBlobUrl(path: string): Promise<string> {
  const res = await request(path)
  if (!res.ok) throw await failure(res)
  return URL.createObjectURL(await res.blob())
}

export async function downloadFile(path: string, filename: string): Promise<void> {
  const url = await fetchBlobUrl(path)
  const a = document.createElement('a')
  a.href = url
  a.download = filename
  a.click()
  window.setTimeout(() => URL.revokeObjectURL(url), 1000)
}

export function errorMessage(err: unknown): string {
  return err instanceof Error ? err.message : 'Something went wrong'
}
