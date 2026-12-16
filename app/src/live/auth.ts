// Browser-only sign-in with MSAL: the user's own token for Foundry (https://ai.azure.com), requested by this app's
// single-page registration and sent only to the app's own server, which passes it to Foundry for this user's turns.
// It's the only token the app requests: Foundry asks each user once for consent to Work IQ, as for Fabric IQ, through
// the link the app shows. live/client.ts loads it dynamically outside mock mode, so Node tests and the mock build never
// include it.
import { InteractionRequiredAuthError, PublicClientApplication } from '@azure/msal-browser'
import type { PublicConfig } from './protocol.ts'
import type { Identity } from './types.ts'

let session: { app: PublicClientApplication; scopes: string[] } | undefined

// Resolves once signed in. Without an account in this tab it starts the redirect to Microsoft Entra sign-in,
// and never resolves: the page navigates away and comes back signed in.
export async function signIn(config: PublicConfig): Promise<Identity> {
  const app = new PublicClientApplication({
    auth: {
      clientId: config.clientId,
      authority: `https://login.microsoftonline.com/${config.tenantId}`,
      redirectUri: `${window.location.origin}/`,
    },
    cache: { cacheLocation: 'sessionStorage' },
  })
  await app.initialize()
  const redirected = await app.handleRedirectPromise()
  const account = redirected?.account ?? app.getActiveAccount()
    ?? app.getAllAccounts().find((candidate) => candidate.tenantId === config.tenantId)
  if (!account) {
    await app.loginRedirect({ scopes: config.scopes })
    return new Promise<Identity>(() => {})
  }
  app.setActiveAccount(account)
  session = { app, scopes: config.scopes }
  return { objectId: account.localAccountId, tenantId: account.tenantId, fullName: account.name ?? account.username }
}

// A fresh Foundry token for the signed-in user. MSAL refreshes it silently; when Entra needs the user again,
// such as for a new consent, the page redirects to sign-in and the question can be asked again afterwards.
export async function accessToken(): Promise<string> {
  const app = session?.app
  const account = app?.getActiveAccount()
  if (!session || !app || !account) throw new Error('Sign in first: reload the page.')
  try {
    return (await app.acquireTokenSilent({ scopes: session.scopes, account })).accessToken
  } catch (error) {
    if (error instanceof InteractionRequiredAuthError) {
      await app.acquireTokenRedirect({ scopes: session.scopes, account })
      throw new Error('Microsoft Entra needs you to sign in again; the page is redirecting.', { cause: error })
    }
    throw error
  }
}
