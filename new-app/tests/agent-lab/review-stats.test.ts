import { describe, expect, it } from 'vitest'
import { pendingFiles, reviewStats, type ChangesState } from '@/lib/agent-lab/builder-code'

const f = (path: string) => ({ path, display: path, added: 1, deleted: 0 })
const base: ChangesState = { turns: [{ seq: 5, turn: 1, files: [f('out/a/x.js')] }, { seq: 9, turn: 2, files: [f('out/a/x.js'), f('out/a/y.css'), f('out/a/z.html')] }], kept: [], undone: [], notes: 0 }

describe('reviewStats (item 11: kept / total)', () => {
  it('counts the newest file-changing turn only', () => {
    expect(reviewStats(base)).toEqual({ total: 3, kept: 0, undone: 0, pending: 3 })
  })
  it('counts kept and undone files; hunk-level keys alone do not settle a file', () => {
    const s = { ...base, kept: [{ seq: 9, index: 0, hunk: null }, { seq: 9, index: 2, hunk: 0 }], undone: [{ seq: 9, index: 1, hunk: null }] }
    expect(reviewStats(s)).toEqual({ total: 3, kept: 1, undone: 1, pending: 1 })
    expect(pendingFiles(s).map((p) => p.index)).toEqual([2])
  })
  it('a whole-turn undo (restore) settles every file of it', () => {
    expect(reviewStats({ ...base, undone: [{ seq: 9, index: null, hunk: null }] })).toEqual({ total: 3, kept: 0, undone: 3, pending: 0 })
  })
  it('is empty without changes', () => {
    expect(reviewStats(null)).toEqual({ total: 0, kept: 0, undone: 0, pending: 0 })
  })
})
