/**
 * Unit tests for the palette/CSS generator — the plugin's core pure logic.
 */

import { describe, expect, it } from 'vitest'
import {
  buildCss, DEFAULT_COLORS, isCssColor, PROCESS_ACTIVITIES, resolveColors, TOOL_ALIAS_GROUPS, TOOL_CATEGORIES,
} from '../src/client/palette.ts'

describe('isCssColor', () => {
  it('accepts hex colors', () => {
    expect(isCssColor('#3b82f6')).toBe(true)
    expect(isCssColor('#abc')).toBe(true)
    expect(isCssColor('#a1b2c3dd')).toBe(true)
  })

  it('accepts color functions', () => {
    expect(isCssColor('rgb(1, 2, 3)')).toBe(true)
    expect(isCssColor('hsl(120 50% 50%)')).toBe(true)
    expect(isCssColor('oklch(0.7 0.1 250)')).toBe(true)
  })

  it('rejects empty and malformed values', () => {
    expect(isCssColor('')).toBe(false)
    expect(isCssColor('  ')).toBe(false)
    expect(isCssColor('not-a-color')).toBe(false)
    expect(isCssColor('#zzz')).toBe(false)
  })
})

describe('resolveColors', () => {
  it('returns defaults for an empty settings object', () => {
    expect(resolveColors({})).toEqual(DEFAULT_COLORS)
  })

  it('merges configured colors over defaults', () => {
    const colors = resolveColors({ colors: { search: '#ff0000' } })
    expect(colors.search).toBe('#ff0000')
    expect(colors.agent).toBe(DEFAULT_COLORS.agent)
  })

  it('ignores invalid configured colors', () => {
    const colors = resolveColors({ colors: { file: 'banana' as never } })
    expect(colors.file).toBe(DEFAULT_COLORS.file)
  })

  it('ignores a non-object colors field', () => {
    expect(resolveColors({ colors: 'red' as never }).search).toBe(DEFAULT_COLORS.search)
  })
})

describe('buildCss', () => {
  it('paints every shipped tool with its category color', () => {
    const css = buildCss({})
    for (const [category, tools] of Object.entries(TOOL_CATEGORIES)) {
      for (const tool of tools) {
        expect(css).toContain(`[data-tool="${tool}"] { --ncolor-accent: ${DEFAULT_COLORS[category as keyof typeof DEFAULT_COLORS]}; }`)
      }
    }
  })

  it('gives the presented-files row its own deliver accent', () => {
    // 交付行有独立类别：与 file（read/write）共用绿色时，本轮生成的文件与交付的文件同屏分不清。
    expect(TOOL_CATEGORIES.deliver).toEqual(['present'])
    expect(TOOL_CATEGORIES.file).not.toContain('present')
    expect(buildCss({})).toContain(`[data-tool="present"] { --ncolor-accent: ${DEFAULT_COLORS.deliver}; }`)
    expect(DEFAULT_COLORS.deliver).not.toBe(DEFAULT_COLORS.file)
  })

  it('paints command nodes, Think rows, and context rows', () => {
    const css = buildCss({})
    expect(css).toContain(`[data-chat-flow-kind="command"] { --ncolor-accent: ${DEFAULT_COLORS.command}; }`)
    expect(css).toContain(`[data-variant="think"] { --ncolor-accent: ${DEFAULT_COLORS.thinking}; }`)
    expect(css).toContain(`[data-chat-flow-kind="context"] { --ncolor-accent: ${DEFAULT_COLORS.context}; }`)
  })

  it('paints the compaction marker and carries the shared rail', () => {
    // 压缩标记走自己的类别色（比 context / summary 深一级），并与其它块状行共用
    // 同一套 3px rail + 8% wash —— 少了后一条它就只有颜色没有形。
    // 自动压缩（compaction）与 `/compact`（manual-compaction）共用同一个色。
    const css = buildCss({})
    expect(css).toContain(
      `[data-chat-flow-kind="compaction"], [data-chat-flow-kind="manual-compaction"] { --ncolor-accent: ${DEFAULT_COLORS.compaction}; }`,
    )
    const paintTargets = css.match(/([^}]*?)\{\s*box-shadow: inset 3px 0 0 var\(--ncolor-accent\);/)
    expect(paintTargets?.[1]).toContain('[data-chat-flow-kind="compaction"]')
    expect(paintTargets?.[1]).toContain('[data-chat-flow-kind="manual-compaction"]')
  })

  it('paints a collapsed Turn summary bar on its hairline, not with a rail', () => {
    // Turn 级摘要条（「已完成工作 · 用时 35 秒」）在内核里是**整行宽的分节线**
    // （`padding: 0` + 底部发丝线），不是块状行。套块状行的 rail 会紧贴文字，
    // 而补偿用的 3px 内缩又让它与上下所有行错位（2026-09-29 用户反馈）。
    // 所以它把类别色取在**内核本来就画的那条底线上**，不加轨、不内缩。
    const css = buildCss({})
    expect(css).toContain(`[data-turn-process]:not([data-open]) { --ncolor-accent: ${DEFAULT_COLORS.summary}; }`)
    const rule = css.match(/\[data-turn-process\]:not\(\[data-open\]\) \{\n([^}]*)\}/)
    expect(rule).not.toBeNull()
    expect(rule?.[1]).toContain('border-bottom-color: var(--ncolor-accent);')
    expect(rule?.[1]).toContain('color-mix(in srgb, var(--ncolor-accent) 8%, transparent)')
    expect(rule?.[1]).not.toContain('box-shadow')
    expect(rule?.[1]).not.toContain('padding-left')
    // 成员展开时不涂：它们各自带色，容器再涂就是两层色块叠在一起。
    expect(css).not.toContain('[data-turn-process] {')
  })

  it('follows a configured summary color', () => {
    const css = buildCss({ colors: { summary: '#010203' } })
    expect(css).toContain(`[data-turn-process]:not([data-open]) { --ncolor-accent: #010203; }`)
  })

  it('emits the shared rail + wash paint rule with icon-safe padding', () => {
    const css = buildCss({})
    expect(css).toContain('box-shadow: inset 3px 0 0 var(--ncolor-accent);')
    expect(css).toContain('color-mix(in srgb, var(--ncolor-accent) 8%, transparent)')
    expect(css).toContain('padding-left: 3px;')
    // The paint targets the ToolRow root only, never its wrapper callRow.
    expect(css).toContain('[data-chat-flow-kind="tool-call"] [data-tool][data-variant]')
  })

  it('hides Think rows only when showThinking is false', () => {
    expect(buildCss({})).not.toContain('display: none')
    expect(buildCss({ showThinking: true })).not.toContain('display: none')
    // !important outranks the module stylesheet's same-specificity .root rule.
    expect(buildCss({ showThinking: false })).toContain(`[data-variant="think"] { display: none !important; }`)
  })

  it('hides the injection rows only when showContextInjection is false', () => {
    // 0.2.2 起官方自己画出这些行，开关直接命中官方 kind。
    expect(buildCss({})).not.toContain('display: none')
    expect(buildCss({ showContextInjection: true })).not.toContain('display: none')
    expect(buildCss({ showContextInjection: false }))
      .toContain(`[data-chat-flow-kind="context"] { display: none !important; }`)
  })

  it('paints the injection rows on the official kind alone', () => {
    // 插件不再另造 `context-injection` 节点（那会让同一行出现两份），配色与开关
    // 全部落在官方 `context` 上。
    const css = buildCss({})
    expect(css).toContain(`[data-chat-flow-kind="context"] { --ncolor-accent: ${DEFAULT_COLORS.context}; }`)
    expect(css).not.toContain('context-injection')
  })

  it('gives explicit tool overrides priority over category colors', () => {
    const css = buildCss({ toolColors: { web_search: '#123456' } })
    expect(css).toContain(`[data-tool="web_search"] { --ncolor-accent: #123456; }`)
    expect(css).not.toContain(`[data-tool="web_search"] { --ncolor-accent: ${DEFAULT_COLORS.search}; }`)
  })

  it('ignores an invalid tool override and keeps the category color', () => {
    const css = buildCss({ toolColors: { web_search: 'oops' } })
    expect(css).toContain(`[data-tool="web_search"] { --ncolor-accent: ${DEFAULT_COLORS.search}; }`)
  })

  it('lets one shell override reach both platform spellings of the row', () => {
    // `tool-bash` 与 `tool-pwsh` 在 bundle 里按 `process.platform` 二选一注册
    // （`bundle/base/cordis.patch.yml`），所以同一个 shell 行在两个平台上分别叫
    // `data-tool="bash"` 与 `data-tool="pwsh"`。只认字面名的覆盖会让用户在另一
    // 个平台上配完毫无反应，且 `querySelector('[data-tool="bash"]')` 返回 null
    // —— 这就是 issue #1。
    const css = buildCss({ toolColors: { bash: '#4b5fe1' } })
    expect(css).toContain('[data-tool="bash"] { --ncolor-accent: #4b5fe1; }')
    expect(css).toContain('[data-tool="pwsh"] { --ncolor-accent: #4b5fe1; }')
  })

  it('lets the other spelling drive the shell row too', () => {
    const css = buildCss({ toolColors: { pwsh: '#4b5fe1' } })
    expect(css).toContain('[data-tool="bash"] { --ncolor-accent: #4b5fe1; }')
    expect(css).toContain('[data-tool="pwsh"] { --ncolor-accent: #4b5fe1; }')
  })

  it('keeps each spelling independent when both are configured', () => {
    const css = buildCss({ toolColors: { bash: '#111111', pwsh: '#222222' } })
    expect(css).toContain('[data-tool="bash"] { --ncolor-accent: #111111; }')
    expect(css).toContain('[data-tool="pwsh"] { --ncolor-accent: #222222; }')
  })

  it('keeps the alias pairs symmetric and inside one category', () => {
    // 单向的别名会让「配 A 影响 B、配 B 不影响 A」这种半截行为悄悄上线。
    const categoryOf = (tool: string): string | undefined =>
      Object.entries(TOOL_CATEGORIES).find(([, tools]) => tools.includes(tool))?.[0]
    for (const [tool, twins] of Object.entries(TOOL_ALIAS_GROUPS)) {
      expect(twins.length).toBeGreaterThan(0)
      for (const twin of twins) {
        expect(TOOL_ALIAS_GROUPS[twin]).toContain(tool)
        expect(categoryOf(tool)).toBeDefined()
        expect(categoryOf(twin)).toBe(categoryOf(tool))
      }
    }
  })

  it('paints an explicit override for a tool the shipped table does not list', () => {
    // 设置项承诺的是「按 wire 工具名覆盖」，类别表只是出厂默认。表外的名字
    // 之前连规则都不生成 —— 用户配了、界面不报错、也没有任何效果。
    const css = buildCss({ toolColors: { cordis_define: '#abcdef' } })
    expect(css).toContain('[data-tool="cordis_define"] { --ncolor-accent: #abcdef; }')
  })

  it('ignores an invalid override on an unlisted tool', () => {
    expect(buildCss({ toolColors: { cordis_define: 'oops' } })).not.toContain('[data-tool="cordis_define"]')
  })

  it('declares unlisted-tool overrides after the fallback so they win the cascade', () => {
    // 与类别规则同一机制：`[data-tool]` 和 `[data-tool="x"]` 特异性相等，
    // 后声明的赢。挪到兜底前面就会被兜底的 other 色盖回去。
    const css = buildCss({ toolColors: { cordis_define: '#abcdef' } })
    const fallbackAt = css.indexOf('[data-chat-flow-kind="tool-call"] [data-tool] {')
    const overrideAt = css.indexOf('[data-tool="cordis_define"] {')
    expect(fallbackAt).toBeGreaterThanOrEqual(0)
    expect(overrideAt).toBeGreaterThan(fallbackAt)
  })

  it('paints unlisted tools with the other color', () => {
    const css = buildCss({})
    expect(css).toContain(`[data-chat-flow-kind="tool-call"] [data-tool] { --ncolor-accent: ${DEFAULT_COLORS.other}; }`)
  })

  it('declares the unlisted-tool fallback before category rules so categories win the cascade', () => {
    // The fallback `[data-chat-flow-kind="tool-call"] [data-tool]` and a
    // category rule `… [data-tool="web_search"]` carry equal specificity (two
    // attribute selectors each); of two conflicting declarations the later
    // one wins. A fallback emitted after the category rules would override
    // every category color, which shipped in v0.1.0 as "everything gray".
    const css = buildCss({})
    const fallbackAt = css.indexOf('[data-chat-flow-kind="tool-call"] [data-tool] {')
    const categoryAt = css.indexOf('[data-tool="web_search"] {')
    expect(categoryAt).toBeGreaterThan(fallbackAt)
    expect(fallbackAt).toBeGreaterThanOrEqual(0)
  })

  it('resolves a missing context color from defaults (old stored sections)', () => {
    const colors = resolveColors({ colors: { search: '#111111' } })
    expect(colors.context).toBe(DEFAULT_COLORS.context)
  })

  it('handles undefined settings', () => {
    expect(buildCss(undefined)).toContain(`--ncolor-accent: ${DEFAULT_COLORS.search}`)
  })
})

describe('step-process group headers', () => {
  // 收起态的组头（「已读取文件并执行了命令」）是内核把一串工具调用折成的一行，
  // 颜色取自内核在 data-process-activity 上给出的类别，而不是解析标题文本。
  const collapsed = (activity?: string): string =>
    `[data-step-process] [data-process-activity${activity === undefined ? '' : `="${activity}"`}][aria-expanded="false"]`

  it('paints a collapsed header with its activity category color', () => {
    const css = buildCss({})
    for (const [activity, category] of Object.entries(PROCESS_ACTIVITIES)) {
      expect(css).toContain(`${collapsed(activity)} { --ncolor-accent: ${DEFAULT_COLORS[category]}; }`)
    }
  })

  it('maps code search to the file category, not the web search category', () => {
    // 组头的 `search` 指 grep/glob（file 类别），`webSearch`/`webFetch` 才是联网。
    // 两者混同会让「已搜索代码」与「已搜索网页」同色。
    expect(PROCESS_ACTIVITIES.search).toBe('file')
    expect(PROCESS_ACTIVITIES.webSearch).toBe('search')
    expect(collapsed('search')).not.toBe(collapsed('webSearch'))
  })

  it('falls back to the other color for an activity this build does not know', () => {
    // 内核新增类别时映射表不会报错（TypeScript 只保证本表的 key 全覆盖），
    // 兜底让新类别仍有颜色，而不是让 --ncolor-accent 缺失、涂色声明整条失效。
    expect(buildCss({})).toContain(`${collapsed()} { --ncolor-accent: ${DEFAULT_COLORS.other}; }`)
  })

  it('declares the general fallback before the mappings so mappings win the cascade', () => {
    // `[attr]` 与 `[attr="value"]` 的特异性完全相等（各算一个属性选择器），
    // 所以具名规则不是"压过"兜底，而是"后声明"赢。兜底一旦挪到后面，
    // 所有组头都会变灰 —— 与 unlisted-tool 兜底同一机制、同一个坑。
    const css = buildCss({})
    const fallbackAt = css.indexOf(`${collapsed()} {`)
    const namedAt = css.indexOf(`${collapsed('read')} {`)
    expect(fallbackAt).toBeGreaterThanOrEqual(0)
    expect(namedAt).toBeGreaterThan(fallbackAt)
  })

  it('follows configured category colors', () => {
    // 组头复用既有 colors 配置，不引入新的设置字段。
    const css = buildCss({ colors: { file: '#ff0000' } })
    expect(css).toContain(`${collapsed('read')} { --ncolor-accent: #ff0000; }`)
    expect(css).toContain(`${collapsed('commands')} { --ncolor-accent: ${DEFAULT_COLORS.execute}; }`)
  })

  it('keeps the collapsed header inside the shared rail + wash paint rule', () => {
    const css = buildCss({})
    const paintAt = css.indexOf('box-shadow: inset 3px 0 0 var(--ncolor-accent);')
    expect(paintAt).toBeGreaterThanOrEqual(0)
    // 涂色规则的联合选择器里必须含组头，否则颜色赋了也没人读。
    const ruleHead = css.slice(0, paintAt)
    expect(ruleHead).toContain(collapsed())
  })

  it('does not paint an expanded header and holds its position', () => {
    const css = buildCss({})
    const open = '[data-step-process] [data-process-activity][aria-expanded="true"]'
    // 展开后成员行各自带色，组头让位；但内距要留着，否则开合时组头横移。
    expect(css).toContain(`${open} { padding-left: 8px; }`)
    // 只出现这一次：若它落进涂色联合选择器，就会出现第二次。
    expect(css.split(open).length - 1).toBe(1)
  })

  it('gives the group header rail more air than a tool row, declared after the shared rule', () => {
    // 组头以图标起头，共享的 3px 会让轨贴住图标（看着像一道杂线）。
    // 覆盖必须排在共享涂色规则**之后** —— 两者同特异性，后写的赢；
    // 挪到前面就会被共享规则的 3px 盖回去，且不会有任何报错。
    const css = buildCss({})
    const sharedAt = css.indexOf('box-shadow: inset 3px 0 0 var(--ncolor-accent);')
    const headerPadAt = css.indexOf(`${collapsed()} { padding-left: 8px; }`)
    expect(sharedAt).toBeGreaterThanOrEqual(0)
    expect(headerPadAt).toBeGreaterThan(sharedAt)
  })
})

describe('Timeline and computer-use rows (DSH 0.3.0-rc.2)', () => {
  const flow = '[data-chat-flow-kind="tool-call"]'
  const task = `${flow} .timeline-tool-update > [data-disclosure-header]`
  const program = (tool: string) => `${flow} [data-program-call="${tool}"] > div > [data-disclosure-header]`
  const action = `${flow} [data-tool="cua"][data-state]`

  it('reuses the task and execute palettes without reclassifying file reads', () => {
    expect(TOOL_CATEGORIES.task).toEqual(expect.arrayContaining([
      'timeline_tree', 'timeline_tasks', 'timeline_read', 'timeline_pull', 'timeline_reply',
    ]))
    expect(TOOL_CATEGORIES.task).not.toContain('read')
    expect(TOOL_CATEGORIES.execute).toEqual(expect.arrayContaining(['cua_run_code', 'cua', 'run_code']))
  })

  it('paints only the direct headers and action row, not the outer containers', () => {
    const shared = buildCss({}).match(/([^}]+)\{\s*box-shadow: inset 3px 0 0 var\(--ncolor-accent\);/)
    const targets = shared?.[1]?.split(',').map(selector => selector.trim()) ?? []
    expect(targets).toContain(`${flow} [data-tool][data-variant]`)
    expect(targets.filter(target => /data-program-call|timeline-|data-tool="cua"/.test(target)).sort())
      .toEqual([task, program('run_code'), program('cua_run_code'), action].sort())
  })

  it('applies category colors to headers even when an override is invalid', () => {
    const css = buildCss({ colors: { task: '#112233', execute: '#445566' }, toolColors: { timeline_tasks: 'oops' } })
    expect(css).toContain(`${task} { --ncolor-accent: #112233; }`)
    expect(css).toContain(`${program('cua_run_code')} { --ncolor-accent: #445566; }`)
    expect(css).toContain('[data-tool="cua"] { --ncolor-accent: #445566; }')
  })

  it('shares overrides between a program and its source, not with nested actions', () => {
    const toolColors = { timeline_tasks: '#111111', run_code: '#222222', cua_run_code: '#333333', cua: '#444444' }
    const css = buildCss({ toolColors })
    for (const [tool, color] of Object.entries(toolColors)) {
      expect(css).toContain(`[data-tool="${tool}"] { --ncolor-accent: ${color}; }`)
    }
    expect(css).toContain(`${task} { --ncolor-accent: #111111; }`)
    expect(css).toContain(`${program('run_code')} { --ncolor-accent: #222222; }`)
    expect(css).toContain(`${program('cua_run_code')} { --ncolor-accent: #333333; }`)
    expect(css).toContain(`[data-tool="read"] { --ncolor-accent: ${DEFAULT_COLORS.file}; }`)
  })
})

describe('workflow-run progress block', () => {
  const root = '[data-chat-flow-kind="workflow-run"] [data-workflow-run]'
  const tool = '[data-chat-flow-kind="tool-call"] [data-tool="workflow"]'

  it.each([
    [{}, DEFAULT_COLORS.agent],
    [{ colors: { agent: '#010203' } }, '#010203'],
    [{ colors: { agent: '#010203' }, toolColors: { workflow: '#abcdef' } }, '#abcdef'],
    [{ colors: { agent: '#010203' }, toolColors: { workflow: 'oops' } }, '#010203'],
  ] as const)('keeps the run and its tool row in sync for %j', (settings, color) => {
    const css = buildCss(settings)
    for (const selector of [tool, root]) expect(css).toContain(`${selector} { --ncolor-accent: ${color}; }`)
  })

  it('paints one rail on the full-width panel without indenting phases and members again', () => {
    const css = buildCss({})
    const shared = css.match(/([^}]+)\{\s*box-shadow: inset 3px 0 0 var\(--ncolor-accent\);/)
    const targets = shared?.[1]?.split(',').map(selector => selector.trim()) ?? []
    expect(targets.filter(target => /workflow|data-phase-|data-member-/.test(target))).toEqual([root])
    expect(css).toContain(`${root} { box-sizing: border-box; }`)
  })
})
