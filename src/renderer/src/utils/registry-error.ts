import { DEFAULT_REGISTRY_URL } from '../../../lib/registry'

export interface RegistryErrorLike {
  name?: string
  message?: string
  config?: { baseURL?: string; url?: string }
  cause?: { code?: string; message?: string }
}

/**
 * Turns the raw error thrown by a registry request into a short, human-readable
 * message. Network/TLS/server failures (e.g. Cloudflare 525) come back from
 * tRPC as a `TRPCClientError` with a raw message like
 * "Request failed with status code 525" — show a useful explanation instead.
 */
export function describeRegistryError(error: RegistryErrorLike | undefined | null): string {
  const raw = [error?.cause?.message, error?.message].filter(Boolean).join(' ')
  const status = matchStatus(raw)

  if (status === 525 || /ssl handshake/i.test(raw)) {
    return 'The community mod registry is temporarily unavailable (SSL error). This is a problem with the registry server, not your mods. Please try again later.'
  }

  if (status && status >= 500) {
    return `The community mod registry is temporarily unavailable (server error ${status}). Please try again later.`
  }

  if (status === 404) {
    return 'The requested mod was not found in the registry. It may have been removed.'
  }

  if (/network error|failed to fetch|econnrefused|enotfound|etimedout|timeout|offline/i.test(raw)) {
    return 'Could not reach the community mod registry. Check your internet connection and try again.'
  }

  if (raw) {
    return `Could not load the community mod registry: ${raw}`
  }

  return `Could not load the community mod registry. Please check your connection and try again.`
}

function matchStatus(text: string): number | undefined {
  const match = text.match(/status code (\d{3})|\b(4\d{2}|5\d{2})\b/)
  return match ? Number(match[1] ?? match[2]) : undefined
}

/** The registry URL currently in use, for display alongside the friendly error. */
export function registryBaseUrl(error?: RegistryErrorLike | null): string {
  return error?.config?.baseURL ?? DEFAULT_REGISTRY_URL
}
