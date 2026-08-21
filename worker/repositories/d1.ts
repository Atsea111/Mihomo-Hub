import type {
  AnalyticsData,
  CustomRuleInput,
  ProfileDetail,
  ProfileStatus,
  ProfileSummary,
  SiteSettings,
  SubscriptionInput,
} from '../../shared/contracts'
import type { ProfileRepository, ProfileRow, PublishedProfile, StoredProfileInput } from '../types'
import { decryptText, encryptText, signValue } from '../lib/crypto'
import { DEFAULT_SITE_TITLE } from '../../shared/site-config'

const OWNER_ID = 'local-admin'

interface ProfileListRow extends ProfileRow {
  subscription_count: number
  total_requests: number
  total_bytes: number
  last_accessed_at: string | null
}

interface SubscriptionRow {
  name: string
  url_ciphertext: string
  update_proxy: string
}

interface RuleRow {
  rule_type: CustomRuleInput['type']
  value: string
  policy: string
}

function getStatus(enabled: number | boolean, expiresAt: string | null): ProfileStatus {
  if (!enabled) return 'disabled'
  if (expiresAt && new Date(expiresAt).getTime() <= Date.now()) return 'expired'
  return 'active'
}

function nowIso(): string {
  return new Date().toISOString()
}

export class D1ProfileRepository implements ProfileRepository {
  constructor(
    private readonly db: D1Database,
    private readonly appSecret: string,
  ) {}

  private async toSummary(row: ProfileListRow): Promise<ProfileSummary> {
    const token = row.token_ciphertext ? await decryptText(this.appSecret, row.token_ciphertext) : ''
    return {
      id: row.id,
      configName: row.config_name,
      outputFilename: row.output_filename,
      remark: row.remark,
      slug: row.slug,
      templateId: row.template_id,
      tokenEnabled: Boolean(row.token_enabled),
      token,
      expirationMode: row.expiration_mode,
      expiresAt: row.expires_at,
      enabled: Boolean(row.enabled),
      status: getStatus(row.enabled, row.expires_at),
      subscriptionCount: Number(row.subscription_count ?? 0),
      totalRequests: Number(row.total_requests ?? 0),
      totalBytes: Number(row.total_bytes ?? 0),
      lastAccessedAt: row.last_accessed_at,
      createdAt: row.created_at,
      updatedAt: row.updated_at,
    }
  }

  private profileSelect(): string {
    return `
      SELECT p.*,
        (SELECT COUNT(*) FROM subscriptions s WHERE s.profile_id = p.id) AS subscription_count,
        COALESCE((SELECT SUM(ds.successful_requests) FROM daily_stats ds WHERE ds.profile_id = p.id), 0) AS total_requests,
        COALESCE((SELECT SUM(ds.response_bytes) FROM daily_stats ds WHERE ds.profile_id = p.id), 0) AS total_bytes,
        (SELECT MAX(ds.last_accessed_at) FROM daily_stats ds WHERE ds.profile_id = p.id) AS last_accessed_at
      FROM profiles p
    `
  }

  async list(ownerId: string): Promise<ProfileSummary[]> {
    const result = await this.db
      .prepare(`${this.profileSelect()} WHERE p.owner_id = ? AND p.deleted_at IS NULL ORDER BY p.updated_at DESC`)
      .bind(ownerId)
      .all<ProfileListRow>()
    return Promise.all((result.results ?? []).map((row) => this.toSummary(row)))
  }

  async get(ownerId: string, id: string): Promise<ProfileDetail | null> {
    const row = await this.db
      .prepare(`${this.profileSelect()} WHERE p.owner_id = ? AND p.id = ? AND p.deleted_at IS NULL`)
      .bind(ownerId, id)
      .first<ProfileListRow>()
    if (!row) return null

    const [summary, subscriptionsResult, rulesResult] = await Promise.all([
      this.toSummary(row),
      this.db
        .prepare('SELECT name, url_ciphertext, update_proxy FROM subscriptions WHERE profile_id = ? ORDER BY position ASC')
        .bind(id)
        .all<SubscriptionRow>(),
      this.db
        .prepare('SELECT rule_type, value, policy FROM custom_rules WHERE profile_id = ? ORDER BY position ASC')
        .bind(id)
        .all<RuleRow>(),
    ])

    const subscriptions: SubscriptionInput[] = await Promise.all(
      (subscriptionsResult.results ?? []).map(async (subscription) => ({
        name: subscription.name,
        url: await decryptText(this.appSecret, subscription.url_ciphertext),
        updateProxy: subscription.update_proxy,
      })),
    )
    const customRules: CustomRuleInput[] = (rulesResult.results ?? []).map((rule) => ({
      type: rule.rule_type,
      value: rule.value,
      policy: rule.policy,
    }))

    return { ...summary, subscriptions, customRules, templateHash: row.template_hash }
  }

  async slugExists(slug: string, excludeId?: string): Promise<boolean> {
    const query = excludeId
      ? 'SELECT 1 FROM profiles WHERE slug = ? COLLATE NOCASE AND id != ? LIMIT 1'
      : 'SELECT 1 FROM profiles WHERE slug = ? COLLATE NOCASE LIMIT 1'
    const row = excludeId
      ? await this.db.prepare(query).bind(slug, excludeId).first()
      : await this.db.prepare(query).bind(slug).first()
    return row !== null
  }

  async create(ownerId: string, input: StoredProfileInput): Promise<string> {
    const id = crypto.randomUUID()
    const now = nowIso()
    const [renderedYamlCiphertext, tokenDigest, tokenCiphertext, encryptedUrls] = await Promise.all([
      encryptText(this.appSecret, input.renderedYaml),
      input.tokenEnabled ? signValue(this.appSecret, 'link-token', input.token) : Promise.resolve(null),
      input.tokenEnabled ? encryptText(this.appSecret, input.token) : Promise.resolve(null),
      Promise.all(input.subscriptions.map((subscription) => encryptText(this.appSecret, subscription.url))),
    ])

    const statements: D1PreparedStatement[] = [
      this.db
        .prepare(
          `INSERT INTO profiles (
            id, owner_id, config_name, output_filename, remark, slug, template_id, template_hash,
            token_enabled, token_digest, token_ciphertext, credential_version, expiration_mode, expires_at, enabled,
            rendered_yaml_ciphertext, created_at, updated_at
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1, ?, ?, 1, ?, ?, ?)`,
        )
        .bind(
          id,
          ownerId,
          input.configName,
          input.outputFilename,
          input.remark,
          input.slug,
          input.templateId,
          input.templateHash,
          input.tokenEnabled ? 1 : 0,
          tokenDigest,
          tokenCiphertext,
          input.expirationMode,
          input.expiresAt,
          renderedYamlCiphertext,
          now,
          now,
        ),
    ]

    input.subscriptions.forEach((subscription, position) => {
      statements.push(
        this.db
          .prepare('INSERT INTO subscriptions (id, profile_id, name, url_ciphertext, update_proxy, position) VALUES (?, ?, ?, ?, ?, ?)')
          .bind(crypto.randomUUID(), id, subscription.name, encryptedUrls[position], subscription.updateProxy, position),
      )
    })
    input.customRules.forEach((rule, position) => {
      statements.push(
        this.db
          .prepare('INSERT INTO custom_rules (id, profile_id, rule_type, value, policy, position) VALUES (?, ?, ?, ?, ?, ?)')
          .bind(crypto.randomUUID(), id, rule.type, rule.value, rule.policy, position),
      )
    })

    await this.db.batch(statements)
    return id
  }

  async update(ownerId: string, id: string, input: StoredProfileInput): Promise<boolean> {
    const existing = await this.db
      .prepare('SELECT id FROM profiles WHERE id = ? AND owner_id = ? AND deleted_at IS NULL')
      .bind(id, ownerId)
      .first()
    if (!existing) return false

    const now = nowIso()
    const [renderedYamlCiphertext, tokenDigest, tokenCiphertext, encryptedUrls] = await Promise.all([
      encryptText(this.appSecret, input.renderedYaml),
      input.tokenEnabled ? signValue(this.appSecret, 'link-token', input.token) : Promise.resolve(null),
      input.tokenEnabled ? encryptText(this.appSecret, input.token) : Promise.resolve(null),
      Promise.all(input.subscriptions.map((subscription) => encryptText(this.appSecret, subscription.url))),
    ])

    const statements: D1PreparedStatement[] = [
      this.db
        .prepare(
          `UPDATE profiles SET
            config_name = ?, output_filename = ?, remark = ?, slug = ?, template_id = ?, template_hash = ?,
            token_enabled = ?, token_digest = ?, token_ciphertext = ?, credential_version = 1, expiration_mode = ?, expires_at = ?,
            rendered_yaml_ciphertext = ?, updated_at = ?
          WHERE id = ? AND owner_id = ? AND deleted_at IS NULL`,
        )
        .bind(
          input.configName,
          input.outputFilename,
          input.remark,
          input.slug,
          input.templateId,
          input.templateHash,
          input.tokenEnabled ? 1 : 0,
          tokenDigest,
          tokenCiphertext,
          input.expirationMode,
          input.expiresAt,
          renderedYamlCiphertext,
          now,
          id,
          ownerId,
        ),
      this.db.prepare('DELETE FROM subscriptions WHERE profile_id = ?').bind(id),
      this.db.prepare('DELETE FROM custom_rules WHERE profile_id = ?').bind(id),
    ]

    input.subscriptions.forEach((subscription, position) => {
      statements.push(
        this.db
          .prepare('INSERT INTO subscriptions (id, profile_id, name, url_ciphertext, update_proxy, position) VALUES (?, ?, ?, ?, ?, ?)')
          .bind(crypto.randomUUID(), id, subscription.name, encryptedUrls[position], subscription.updateProxy, position),
      )
    })
    input.customRules.forEach((rule, position) => {
      statements.push(
        this.db
          .prepare('INSERT INTO custom_rules (id, profile_id, rule_type, value, policy, position) VALUES (?, ?, ?, ?, ?, ?)')
          .bind(crypto.randomUUID(), id, rule.type, rule.value, rule.policy, position),
      )
    })

    await this.db.batch(statements)
    return true
  }

  async setEnabled(ownerId: string, id: string, enabled: boolean): Promise<boolean> {
    const result = await this.db
      .prepare(
        `UPDATE profiles SET enabled = ?, updated_at = ?
         WHERE id = ? AND owner_id = ? AND deleted_at IS NULL
           AND (? = 0 OR credential_version = 1)`,
      )
      .bind(enabled ? 1 : 0, nowIso(), id, ownerId, enabled ? 1 : 0)
      .run()
    return (result.meta.changes ?? 0) > 0
  }

  async remove(ownerId: string, id: string): Promise<boolean> {
    const now = nowIso()
    const result = await this.db
      .prepare('UPDATE profiles SET enabled = 0, deleted_at = ?, updated_at = ? WHERE id = ? AND owner_id = ? AND deleted_at IS NULL')
      .bind(now, now, id, ownerId)
      .run()
    return (result.meta.changes ?? 0) > 0
  }

  async getPublished(slug: string): Promise<PublishedProfile | null> {
    const row = await this.db
      .prepare(
        `SELECT id, config_name, output_filename, token_enabled, token_digest, credential_version, expires_at, enabled, rendered_yaml_ciphertext
         FROM profiles WHERE slug = ? COLLATE NOCASE AND deleted_at IS NULL LIMIT 1`,
      )
      .bind(slug)
      .first<{
        id: string
        config_name: string
        output_filename: string
        token_enabled: number
        token_digest: string | null
        credential_version: number
        expires_at: string | null
        enabled: number
        rendered_yaml_ciphertext: string
      }>()
    if (!row) return null
    return {
      id: row.id,
      configName: row.config_name,
      outputFilename: row.output_filename,
      tokenEnabled: Boolean(row.token_enabled),
      tokenDigest: row.token_digest,
      credentialVersion: row.credential_version,
      expiresAt: row.expires_at,
      enabled: Boolean(row.enabled),
      renderedYamlCiphertext: row.rendered_yaml_ciphertext,
    }
  }

  decryptRenderedYaml(ciphertext: string): Promise<string> {
    return decryptText(this.appSecret, ciphertext)
  }

  async recordAccess(
    profileId: string,
    kind: 'success' | 'token_failure' | 'expired',
    bytes = 0,
  ): Promise<void> {
    const now = nowIso()
    const day = now.slice(0, 10)
    const increments = {
      success: [1, bytes, 0, 0],
      token_failure: [0, 0, 1, 0],
      expired: [0, 0, 0, 1],
    } as const
    const [successfulRequests, responseBytes, tokenFailures, expiredRequests] = increments[kind]
    await this.db
      .prepare(
        `INSERT INTO daily_stats (
          profile_id, day, successful_requests, response_bytes, token_failures, expired_requests, last_accessed_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?)
        ON CONFLICT(profile_id, day) DO UPDATE SET
          successful_requests = successful_requests + excluded.successful_requests,
          response_bytes = response_bytes + excluded.response_bytes,
          token_failures = token_failures + excluded.token_failures,
          expired_requests = expired_requests + excluded.expired_requests,
          last_accessed_at = excluded.last_accessed_at`,
      )
      .bind(profileId, day, successfulRequests, responseBytes, tokenFailures, expiredRequests, now)
      .run()
  }

  async getAnalytics(ownerId: string): Promise<AnalyticsData> {
    const [profileTotals, accessTotals, daysResult, topResult] = await Promise.all([
      this.db
        .prepare(
          `SELECT
            COUNT(*) AS profiles,
            SUM(CASE WHEN enabled = 1 AND (expires_at IS NULL OR expires_at > ?) THEN 1 ELSE 0 END) AS active_profiles,
            SUM(CASE WHEN enabled = 1 AND expires_at IS NOT NULL AND expires_at <= ? THEN 1 ELSE 0 END) AS expired_profiles
          FROM profiles WHERE owner_id = ? AND deleted_at IS NULL`,
        )
        .bind(nowIso(), nowIso(), ownerId)
        .first<{ profiles: number; active_profiles: number; expired_profiles: number }>(),
      this.db
        .prepare(
          `SELECT
            COALESCE(SUM(ds.successful_requests), 0) AS successful_requests,
            COALESCE(SUM(ds.response_bytes), 0) AS response_bytes,
            COALESCE(SUM(ds.token_failures), 0) AS token_failures,
            COALESCE(SUM(ds.expired_requests), 0) AS expired_requests
          FROM daily_stats ds JOIN profiles p ON p.id = ds.profile_id
          WHERE p.owner_id = ? AND p.deleted_at IS NULL`,
        )
        .bind(ownerId)
        .first<{ successful_requests: number; response_bytes: number; token_failures: number; expired_requests: number }>(),
      this.db
        .prepare(
          `SELECT ds.day,
            SUM(ds.successful_requests) AS successful_requests,
            SUM(ds.response_bytes) AS response_bytes,
            SUM(ds.token_failures) AS token_failures,
            SUM(ds.expired_requests) AS expired_requests
          FROM daily_stats ds JOIN profiles p ON p.id = ds.profile_id
          WHERE p.owner_id = ? AND p.deleted_at IS NULL AND ds.day >= date('now', '-29 day')
          GROUP BY ds.day ORDER BY ds.day ASC`,
        )
        .bind(ownerId)
        .all<{ day: string; successful_requests: number; response_bytes: number; token_failures: number; expired_requests: number }>(),
      this.db
        .prepare(
          `SELECT p.id, p.config_name, p.remark, COALESCE(SUM(ds.successful_requests), 0) AS successful_requests
          FROM profiles p LEFT JOIN daily_stats ds ON ds.profile_id = p.id
          WHERE p.owner_id = ? AND p.deleted_at IS NULL
          GROUP BY p.id ORDER BY successful_requests DESC, p.updated_at DESC LIMIT 5`,
        )
        .bind(ownerId)
        .all<{ id: string; config_name: string; remark: string; successful_requests: number }>(),
    ])

    return {
      totals: {
        profiles: Number(profileTotals?.profiles ?? 0),
        activeProfiles: Number(profileTotals?.active_profiles ?? 0),
        expiredProfiles: Number(profileTotals?.expired_profiles ?? 0),
        successfulRequests: Number(accessTotals?.successful_requests ?? 0),
        responseBytes: Number(accessTotals?.response_bytes ?? 0),
        tokenFailures: Number(accessTotals?.token_failures ?? 0),
        expiredRequests: Number(accessTotals?.expired_requests ?? 0),
      },
      days: (daysResult.results ?? []).map((day) => ({
        day: day.day,
        successfulRequests: Number(day.successful_requests),
        responseBytes: Number(day.response_bytes),
        tokenFailures: Number(day.token_failures),
        expiredRequests: Number(day.expired_requests),
      })),
      topProfiles: (topResult.results ?? []).map((profile) => ({
        id: profile.id,
        configName: profile.config_name,
        remark: profile.remark,
        successfulRequests: Number(profile.successful_requests),
      })),
    }
  }

  async getSettings(ownerId: string): Promise<SiteSettings> {
    const row = await this.db
      .prepare('SELECT decoy_url, site_title FROM site_settings WHERE owner_id = ?')
      .bind(ownerId)
      .first<{ decoy_url: string | null; site_title: string }>()
    return {
      decoyUrl: row?.decoy_url ?? '',
      siteTitle: row?.site_title || DEFAULT_SITE_TITLE,
    }
  }

  async saveSettings(ownerId: string, settings: SiteSettings): Promise<void> {
    const now = nowIso()
    await this.db.batch([
      this.db
        .prepare('INSERT OR IGNORE INTO users (id, role, created_at) VALUES (?, ?, ?)')
        .bind(ownerId, 'admin', now),
      this.db
        .prepare(
          `INSERT INTO site_settings (owner_id, decoy_url, site_title, updated_at) VALUES (?, ?, ?, ?)
           ON CONFLICT(owner_id) DO UPDATE SET
             decoy_url = excluded.decoy_url,
             site_title = excluded.site_title,
             updated_at = excluded.updated_at`,
        )
        .bind(ownerId, settings.decoyUrl || null, settings.siteTitle, now),
    ])
  }
}

export { OWNER_ID }
