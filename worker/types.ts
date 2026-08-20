import type {
  CustomRuleInput,
  ExpirationMode,
  ProfileDetail,
  ProfileInput,
  ProfileSummary,
  SiteSettings,
  SubscriptionInput,
} from '../shared/contracts'

export interface Env {
  DB: D1Database
  ASSETS: Fetcher
  ADMIN_PASSWORD?: string
  APP_SECRET?: string
  ALLOW_INSECURE_LAN_DEV?: string
  LOGIN_RATE_LIMIT: RateLimit
  LOGIN_GLOBAL_RATE_LIMIT: RateLimit
  PUBLIC_RATE_LIMIT: RateLimit
  PUBLIC_GLOBAL_RATE_LIMIT: RateLimit
  HOME_GLOBAL_RATE_LIMIT: RateLimit
  STATS_WRITE_RATE_LIMIT: RateLimit
  STATS_FAILURE_RATE_LIMIT: RateLimit
  STATS_GLOBAL_RATE_LIMIT: RateLimit
}

export interface ProfileRow {
  id: string
  owner_id: string
  config_name: string
  output_filename: string
  remark: string
  slug: string
  template_id: string
  template_hash: string
  token_enabled: number
  token_digest: string | null
  token_ciphertext: string | null
  credential_version: number
  expiration_mode: ExpirationMode
  expires_at: string | null
  enabled: number
  rendered_yaml_ciphertext: string
  created_at: string
  updated_at: string
  deleted_at: string | null
}

export interface PublishedProfile {
  id: string
  configName: string
  outputFilename: string
  tokenEnabled: boolean
  tokenDigest: string | null
  credentialVersion: number
  expiresAt: string | null
  enabled: boolean
  renderedYamlCiphertext: string
}

export interface StoredProfileInput extends ProfileInput {
  templateHash: string
  outputFilename: string
  expiresAt: string | null
  renderedYaml: string
}

export interface ProfileRepository {
  list(ownerId: string): Promise<ProfileSummary[]>
  get(ownerId: string, id: string): Promise<ProfileDetail | null>
  slugExists(slug: string, excludeId?: string): Promise<boolean>
  create(ownerId: string, input: StoredProfileInput): Promise<string>
  update(ownerId: string, id: string, input: StoredProfileInput): Promise<boolean>
  setEnabled(ownerId: string, id: string, enabled: boolean): Promise<boolean>
  remove(ownerId: string, id: string): Promise<boolean>
  getPublished(slug: string): Promise<PublishedProfile | null>
  decryptRenderedYaml(ciphertext: string): Promise<string>
  recordAccess(profileId: string, kind: 'success' | 'token_failure' | 'expired', bytes?: number): Promise<void>
  getAnalytics(ownerId: string): Promise<import('../shared/contracts').AnalyticsData>
  getSettings(ownerId: string): Promise<SiteSettings>
  saveSettings(ownerId: string, settings: SiteSettings): Promise<void>
}

export type { CustomRuleInput, ProfileDetail, ProfileInput, ProfileSummary, SiteSettings, SubscriptionInput }
