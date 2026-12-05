import { describe, expect, it } from 'vitest'
import { buildTree, escapeHtmlText, hunkSettled, liveEdits, pendingFiles, type ChangesState } from '@/lib/agent-lab/builder-code'
import type { BuilderItem } from '@/lib/agent-lab/builder'

const state = (over: Partial<ChangesState> = {}): ChangesState => ({
  turns: [
    { seq: 10, turn: 1, files: [{ path: 'out/a/index.html', added: 3, deleted: 1 }, { path: 'out/a/x.css', added: 1, deleted: 0 }] },
    { seq: 20, turn: 2, files: [{ path: 'out/a/index.html', added: 1, deleted: 1 }] },
  ],
  kept: [],
  undone: [],
  notes: 0,
  ...over,
})

describe('builder code mode helpers', () => {
  it('lists only the newest turn\'s files, each diffed against the version before that turn', () => {
    const p = pendingFiles(state())
    expect(p.map((f) => [f.path, f.seq])).toEqual([['out/a/index.html', 20]])
    expect(p[0].refs).toEqual([{ seq: 20, index: 0 }])
    expect([p[0].added, p[0].deleted]).toEqual([1, 1])
  })
  it('a small change to a file the agent created earlier shows only that change (the website-test style.css case)', () => {
    const s = state({ turns: [
      { seq: 482, turn: 1, files: [{ path: 'out/site/style.css', added: 250, deleted: 0 }] },
      { seq: 774, turn: 3, files: [{ path: 'out/site/style.css', added: 3, deleted: 2 }] },
    ] })
    const p = pendingFiles(s)
    expect(p.map((f) => [f.added, f.deleted, f.refs])).toEqual([[3, 2, [{ seq: 774, index: 0 }]]])
  })
  it('drops files kept or undone at file or turn level, but not for a single hunk', () => {
    expect(pendingFiles(state({ kept: [{ seq: 20, index: 0 }] }))).toEqual([])
    expect(pendingFiles(state({ undone: [{ seq: 20, index: null }] }))).toEqual([])
    expect(pendingFiles(state({ undone: [{ seq: 20, index: 0, hunk: 0 }] })).length).toBe(1)
  })
  it('reports hunk state', () => {
    const s = state({ undone: [{ seq: 20, index: 0, hunk: 1 }], kept: [{ seq: 10, index: null }] })
    expect(hunkSettled(s, 20, 0, 1)).toBe('undone')
    expect(hunkSettled(s, 20, 0, 0)).toBeNull()
    expect(hunkSettled(s, 10, 1, 3)).toBe('kept')
  })
  it('reads live edits from edit tool calls only', () => {
    const items = [
      { id: '1', ts: '', type: 'action', tool: 'bash', text: 'ls' },
      { id: '2', ts: '', type: 'action', tool: 'edit', text: JSON.stringify({ path: 'out/a/index.html', old_string: 'a', new_string: 'b' }) },
      { id: '3', ts: '', type: 'action', tool: 'write_file', text: JSON.stringify({ file_path: 'out/a/n.txt', content: 'hi' }) },
    ] as BuilderItem[]
    expect(liveEdits(items).map((e) => [e.path, e.old, e.new])).toEqual([['out/a/index.html', 'a', 'b'], ['out/a/n.txt', undefined, 'hi']])
  })
  it('escapes text written into HTML and builds a sorted tree', () => {
    expect(escapeHtmlText('a < b & c')).toBe('a &lt; b &amp; c')
    const t = buildTree(['out/a/z.html', 'out/a/css/s.css', 'out/b.txt'])
    expect(t[0].name).toBe('out')
    expect(t[0].children?.map((c) => c.name)).toEqual(['a', 'b.txt'])
    expect(t[0].children?.[0].children?.map((c) => c.name)).toEqual(['css', 'z.html'])
  })
})
