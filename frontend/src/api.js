import axios from 'axios'

const TOKEN_KEY = 'lc_token'
const USER_KEY = 'lc_user'

export function getToken() {
  try { return localStorage.getItem(TOKEN_KEY) } catch { return null }
}
export function getStoredUser() {
  try {
    const raw = localStorage.getItem(USER_KEY)
    return raw ? JSON.parse(raw) : null
  } catch { return null }
}
export function storeSession(token, user) {
  try {
    localStorage.setItem(TOKEN_KEY, token)
    localStorage.setItem(USER_KEY, JSON.stringify(user))
  } catch { /* storage unavailable */ }
}
export function clearSession() {
  try {
    localStorage.removeItem(TOKEN_KEY)
    localStorage.removeItem(USER_KEY)
  } catch { /* storage unavailable */ }
}

const api = axios.create({ baseURL: '/api', timeout: 20000 })

api.interceptors.request.use((config) => {
  const token = getToken()
  if (token) config.headers.Authorization = `Bearer ${token}`
  return config
})

api.interceptors.response.use(
  (r) => r,
  (error) => {
    const status = error?.response?.status
    const method = (error?.config?.method || 'get').toLowerCase()
    if (status === 401 && method !== 'get' && !String(error?.config?.url).includes('/auth/')) {
      clearSession()
      const here = window.location.pathname
      window.location.href = `/login?next=${encodeURIComponent(here)}`
    }
    return Promise.reject(error)
  }
)

/** True when the error means we couldn't reach the backend at all. */
export function isOffline(err) {
  if (!err) return false
  if (!err.response) return true
  return [502, 503, 504].includes(err.response.status)
}

export function errorMessage(err) {
  if (!err) return ''
  if (isOffline(err)) return 'Backend offline — start it with: cd backend, then uv run task dev'
  const d = err.response?.data?.detail
  if (typeof d === 'string') return d
  if (Array.isArray(d)) return d.map((x) => x.msg || JSON.stringify(x)).join('; ')
  return err.message || 'Request failed'
}

export default api
