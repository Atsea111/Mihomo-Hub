import { describe, expect, it } from 'vitest'
import { parse } from 'yaml'
import { generateConfig } from '../worker/lib/generator'
import { getTemplate, listTemplates } from '../worker/lib/templates'

describe('Mihomo config generator', () => {
  it('discovers the compatible config template', () => {
    expect(listTemplates()).toEqual(expect.arrayContaining([
      expect.objectContaining({ id: 'config.yaml', compatible: true }),
    ]))
  })

  it('generates one provider and matching provider group', () => {
    const output = generateConfig({
      template: getTemplate('config.yaml'),
      subscriptions: [{ name: '机场甲', url: 'https://example.com/subscription?a=1', updateProxy: '直连' }],
      customRules: [],
    })
    const config = parse(output)

    expect(Object.keys(config['proxy-providers'])).toEqual(['机场甲'])
    expect(config['proxy-providers']['机场甲'].url).toBe('https://example.com/subscription?a=1')
    expect(config['proxy-providers']['机场甲'].proxy).toBe('直连')
    expect(config['proxy-providers']['机场甲'].override['additional-prefix']).toBe('[机场甲] ')
    expect(config['proxy-groups']).toEqual(expect.arrayContaining([
      expect.objectContaining({ name: '🏢 机场甲', use: ['机场甲'] }),
      expect.objectContaining({ name: '🏢 机场切换', proxies: expect.arrayContaining(['🏢 机场甲']) }),
    ]))
  })

  it('supports multiple providers and inserts custom rules first', () => {
    const output = generateConfig({
      template: getTemplate('config.yaml'),
      subscriptions: [
        { name: '机场甲', url: 'https://one.example/sub', updateProxy: '直连' },
        { name: '机场乙', url: 'https://two.example/sub', updateProxy: '♻️ 自动选择' },
      ],
      customRules: [
        { type: 'DOMAIN-SUFFIX', value: 'example.com', policy: '直连' },
        { type: 'IP-CIDR', value: '192.0.2.0/24', policy: 'REJECT' },
      ],
    })
    const config = parse(output)

    expect(Object.keys(config['proxy-providers'])).toEqual(['机场甲', '机场乙'])
    expect(config['proxy-providers']['机场乙'].proxy).toBe('♻️ 自动选择')
    expect(config.rules.slice(0, 2)).toEqual([
      'DOMAIN-SUFFIX,example.com,直连',
      'IP-CIDR,192.0.2.0/24,REJECT,no-resolve',
    ])
  })

  it('rejects a rule policy that is absent from the template', () => {
    expect(() => generateConfig({
      template: getTemplate('config.yaml'),
      subscriptions: [{ name: '机场甲', url: 'https://example.com/sub', updateProxy: '直连' }],
      customRules: [{ type: 'DOMAIN', value: 'example.com', policy: '不存在的策略' }],
    })).toThrow('模板中不存在分流策略')
  })

  it('rejects a provider update group that is absent from the template', () => {
    expect(() => generateConfig({
      template: getTemplate('config.yaml'),
      subscriptions: [{ name: '机场甲', url: 'https://example.com/sub', updateProxy: '不存在的分流组' }],
      customRules: [],
    })).toThrow('模板中不存在订阅更新分流组')
  })
})
