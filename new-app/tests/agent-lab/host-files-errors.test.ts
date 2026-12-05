import { describe, expect, it } from 'vitest'
import { HostFileError, streamChatFile, type WorkspaceFilesRemote } from '@/lib/server/agent-lab-host-files'

const failing = (code: string): WorkspaceFilesRemote => ({
  workspaceFiles: {
    list: async () => ({ ok: false, error: { code } }),
    stat: async () => ({ ok: false, error: { code, message: 'x' } }),
    readBytes: async () => ({ ok: false, error: { code } }),
  },
})
const status = async (code: string) => {
  try {
    await streamChatFile(failing(code), 's', '/a/b')
  } catch (e) {
    return e instanceof HostFileError ? [e.status, e.message] : ['other']
  }
  return null
}

describe('host file errors', () => {
  it('a folder, a missing file and an outside link are client errors, not 502', async () => {
    expect(await status('workspace-file/not-regular-file')).toEqual([404, 'That is a folder, not a file'])
    expect(await status('workspace-file/not-found')).toEqual([404, 'File not found'])
    expect(await status('workspace-file/outside-workspace')).toEqual([404, 'File not found'])
    expect(await status('workspace-file/too-large')).toEqual([413, 'File too large to preview'])
  })
  it('a real host fault stays 502 and carries the host code', async () => {
    expect(await status('gateway/internal')).toEqual([502, 'Reading the file failed (gateway/internal)'])
  })
})
