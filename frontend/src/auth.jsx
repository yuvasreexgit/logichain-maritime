import { createContext, useContext, useState, useCallback } from 'react'
import api, { storeSession, clearSession, getStoredUser, getToken } from './api'

const AuthContext = createContext(null)

export function AuthProvider({ children }) {
  const [user, setUser] = useState(() => (getToken() ? getStoredUser() : null))

  const acceptSession = useCallback((data) => {
    storeSession(data.access_token, data.user)
    setUser(data.user)
    return data.user
  }, [])

  const login = useCallback(async (username, password) => {
    const { data } = await api.post('/auth/login', { username: username.trim(), password })
    return acceptSession(data)
  }, [acceptSession])

  /** Self-service sign-up: { full_name, email, password, organisation, role } */
  const register = useCallback(async (payload) => {
    const { data } = await api.post('/auth/register', payload)
    return acceptSession(data)
  }, [acceptSession])

  /** Exchange a Google Identity Services ID token for a LogiChain session. */
  const loginWithGoogle = useCallback(async (credential) => {
    const { data } = await api.post('/auth/google', { credential })
    return acceptSession(data)
  }, [acceptSession])

  const logout = useCallback(() => {
    clearSession()
    setUser(null)
  }, [])

  return <AuthContext.Provider value={{ user, login, register, loginWithGoogle, logout }}>{children}</AuthContext.Provider>
}

export function useAuth() {
  return useContext(AuthContext)
}
