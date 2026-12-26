import { createContext, useContext, useEffect, useState, type ReactNode } from 'react'
import type { Session, User } from '@supabase/supabase-js'
import { supabase } from '../services/supabase'
import type { Role } from '../types'

export type RoleStatus = 'none' | 'loading' | 'ready' | 'missing' | 'error'

interface AuthState {
  session: Session | null
  user: User | null
  role: Role | null
  roleStatus: RoleStatus
  loading: boolean
  signOut: () => Promise<void>
}

const AuthContext = createContext<AuthState | undefined>(undefined)

interface RoleRecord {
  userId: string
  role: Role | null
  status: Exclude<RoleStatus, 'none' | 'loading'>
}

export function AuthProvider({ children }: { children: ReactNode }) {
  const [session, setSession] = useState<Session | null>(null)
  const [loading, setLoading] = useState(true)
  const [roleRecord, setRoleRecord] = useState<RoleRecord | null>(null)

  useEffect(() => {
    let active = true
    supabase.auth.getSession().then(({ data }) => {
      if (!active) return
      setSession(data.session)
      setLoading(false)
    })
    const { data } = supabase.auth.onAuthStateChange((_event, nextSession) => {
      setSession(nextSession)
    })
    return () => {
      active = false
      data.subscription.unsubscribe()
    }
  }, [])

  const userId = session?.user.id ?? null

  useEffect(() => {
    if (!userId) return
    let active = true
    supabase
      .from('profiles')
      .select('role')
      .eq('id', userId)
      .maybeSingle()
      .then(({ data, error }) => {
        if (!active) return
        if (error) setRoleRecord({ userId, role: null, status: 'error' })
        else if (!data) setRoleRecord({ userId, role: null, status: 'missing' })
        else setRoleRecord({ userId, role: data.role === 'recruiter' ? 'recruiter' : 'applicant', status: 'ready' })
      })
    return () => {
      active = false
    }
  }, [userId])

  // Role is only trusted when it belongs to the current user. Signup metadata is never used.
  const current = roleRecord && roleRecord.userId === userId ? roleRecord : null
  const roleStatus: RoleStatus = !userId ? 'none' : current ? current.status : 'loading'

  const signOut = async () => {
    await supabase.auth.signOut()
  }

  return (
    <AuthContext.Provider
      value={{
        session,
        user: session?.user ?? null,
        role: current?.role ?? null,
        roleStatus,
        loading,
        signOut,
      }}
    >
      {children}
    </AuthContext.Provider>
  )
}

export function useAuth() {
  const context = useContext(AuthContext)
  if (!context) throw new Error('useAuth must be used within AuthProvider')
  return context
}
