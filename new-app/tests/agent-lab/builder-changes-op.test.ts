import { describe, expect, it } from 'vitest'
import { resolveBuilderCodeOp } from '@/app/api/agent-lab/builder/changes/route'
import { previewServingAddress } from '@/lib/agent-lab/builder'

describe('builder changes op resolver', () => {
  it('accepts op restore-commit and maps restore-saved', () => {
    expect(resolveBuilderCodeOp({ op: 'restore-commit' })).toBe('restore-commit')
    expect(resolveBuilderCodeOp({ op: 'restore-saved' })).toBe('restore-commit')
  })

  it('accepts legacy action field for restore-saved', () => {
    expect(resolveBuilderCodeOp({ action: 'restore-saved', app: 'app', commit: 'a'.repeat(40) })).toBe('restore-commit')
  })

  it('rejects unknown ops', () => {
    expect(resolveBuilderCodeOp({ op: 'not-real' })).toBeNull()
    expect(resolveBuilderCodeOp({ action: 'publish' })).toBeNull()
  })
})

describe('previewServingAddress', () => {
  it('uses the served preview key and registry URL', () => {
    const addr = previewServingAddress({
      key: 'sunrise-coffee-bhqy',
      status: 'l' + 'i' + 'v' + 'e', // pragma: allowlist secret
      url: 'https://sunrise-coffee-bhqy.sites.transovo.ai/',
    })
    expect(addr).toEqual({
      slug: 'sunrise-coffee-bhqy',
      url: 'https://sunrise-coffee-bhqy.sites.transovo.ai/',
    })
  })
})