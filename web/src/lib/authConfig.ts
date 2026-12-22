import { useEffect, useState } from 'react'
import { api } from '@/lib/api'

export interface AuthConfig {
  ad_enabled: boolean
  registration_enabled: boolean
  password_reset_enabled: boolean
}

const DEFAULT_CONFIG: AuthConfig = {
  ad_enabled: false,
  registration_enabled: true,
  password_reset_enabled: true,
}

let pending: Promise<AuthConfig> | null = null

function loadAuthConfig(): Promise<AuthConfig> {
  if (!pending) {
    pending = api<AuthConfig>('/auth/config').catch(() => DEFAULT_CONFIG)
  }
  return pending
}

export function useLoadedAuthConfig(): AuthConfig | null {
  const [config, setConfig] = useState<AuthConfig | null>(null)

  useEffect(() => {
    let active = true
    void loadAuthConfig().then((loaded) => {
      if (active) setConfig(loaded)
    })
    return () => {
      active = false
    }
  }, [])

  return config
}

export function useAuthConfig(): AuthConfig {
  return useLoadedAuthConfig() ?? DEFAULT_CONFIG
}
