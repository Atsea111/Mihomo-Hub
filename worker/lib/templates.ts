import { parseDocument } from 'yaml'
import type { TemplateInfo } from '../../shared/contracts'

const REQUIRED_MARKERS = [
  'providers',
  'provider-groups',
  'custom-rules',
] as const

const templateModules = import.meta.glob('../../templates/mihomo/*.yaml', {
  query: '?raw',
  import: 'default',
  eager: true,
}) as Record<string, string>

export interface TemplateDefinition extends TemplateInfo {
  source: string
}

function hasRequiredMarkers(source: string): boolean {
  return REQUIRED_MARKERS.every(
    (marker) =>
      source.includes(`# @mihomo-hub:${marker}:start`) && source.includes(`# @mihomo-hub:${marker}:end`),
  )
}

function extractPolicies(source: string): string[] {
  try {
    const document = parseDocument(source)
    if (document.errors.length > 0) return ['直连', 'REJECT']
    const data = document.toJS() as { 'proxy-groups'?: Array<{ name?: unknown }> } | null
    const names = (data?.['proxy-groups'] ?? [])
      .map((group) => group?.name)
      .filter((name): name is string => typeof name === 'string' && name.length > 0)
    return [...new Set(['直连', 'REJECT', ...names])]
  } catch {
    return ['直连', 'REJECT']
  }
}

function loadDefinitions(): TemplateDefinition[] {
  return Object.entries(templateModules)
    .map(([path, source]) => {
      const name = path.split('/').at(-1) ?? path
      return {
        id: name,
        name,
        source,
        policies: extractPolicies(source),
        compatible: hasRequiredMarkers(source),
      }
    })
    .sort((left, right) => left.name.localeCompare(right.name, 'zh-CN'))
}

const definitions = loadDefinitions()

export function listTemplates(): TemplateInfo[] {
  return definitions.map(({ source: _source, ...template }) => template)
}

export function getTemplate(id: string): TemplateDefinition {
  const template = definitions.find((candidate) => candidate.id === id)
  if (!template) throw new Error('所选模板不存在')
  if (!template.compatible) throw new Error('所选模板缺少 Mihomo Hub 生成标记')
  return template
}

export async function getTemplateHash(source: string): Promise<string> {
  const bytes = new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(source)))
  return [...bytes].map((byte) => byte.toString(16).padStart(2, '0')).join('')
}

