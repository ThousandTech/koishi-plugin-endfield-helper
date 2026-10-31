import { execFile } from 'node:child_process'
import { promisify } from 'node:util'
import { resolve } from 'node:path'
import { describe, expect, it } from 'vitest'

const exec = promisify(execFile)
const run = (...args: string[]) => exec(process.execPath, [resolve('node_modules/tsx/dist/cli.mjs'), 'scripts/cli.ts', '--mock', ...args], { cwd: process.cwd(), timeout: 15000 })

describe('CLI command sequences', () => {
  it('keeps single-command output compatible', async () => {
    const { stdout } = await run('--command', '公告最新')
    expect(stdout).toContain('【新干员加入寻访】')
    expect(stdout).not.toContain('Command 1/')
    expect(stdout).toContain('[固定样例测试；未请求真实后端]')
  })

  it('reuses the viewed list for later commands in the same process', async () => {
    const { stdout } = await run('--command', '公告', '--command', '公告 2')
    expect(stdout).toContain('Command 1/2: 公告')
    expect(stdout).toContain('Command 2/2: 公告 2')
    expect(stdout).toContain('【版本更新与活动通知】')
    expect(stdout).not.toContain('请先在当前会话')
  })

  it('does not carry an earlier process list into a new invocation', async () => {
    await run('--command', '公告')
    const { stdout } = await run('--command', '公告 2')
    expect(stdout).toContain('请先在当前会话')
    expect(stdout).not.toContain('【版本更新与活动通知】')
  })

  it('validates all commands before executing any request', async () => {
    await expect(run('--command', '公告', '--command', '公告列表 0')).rejects.toMatchObject({
      code: 1, stdout: '', stderr: expect.stringContaining('序号/页码必须是正整数'),
    })
  })
})
