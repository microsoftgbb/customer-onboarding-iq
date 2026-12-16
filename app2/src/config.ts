// Build-time settings. Live sign-in settings come from the app server at runtime (GET /api/config), so one image
// serves any deployment; mock mode needs neither the server nor agents.
export const MOCK_LABEL = 'Offline mode: scripted answers from the demo guide, not live agents.'

export interface AppConfig {
  mock: boolean
}

export function resolveConfig(mode: string | undefined): AppConfig {
  return { mock: mode === 'mock' }
}

const env = (import.meta as ImportMeta & { env?: Record<string, string | undefined> }).env ?? {}

export const APP_CONFIG = resolveConfig(env.MODE)
