import { wget } from './wget'
import { tmpdir } from 'node:os'
import { mkdir } from 'node:fs/promises'
import { posixpath } from './posixpath'
import { stat } from 'fs-extra'
import { vi } from 'vitest'
import { join } from 'node:path'

describe('wget', () => {
  const dest = posixpath(join(tmpdir(), 'dcs-dropzone', 'wget.test'))
  const baseUrl = `https://eternallybored.org/misc/wget/1.21.4/64`
  const file = 'wget.exe'

  let result: string
  const progressCalls: { progress: number; summary?: string }[] = []
  const onProgress = vi.fn((value: { progress: number; summary?: string }) => {
    progressCalls.push(value)
  })

  beforeAll(async () => {
    await mkdir(dest, { recursive: true })

    const exePath = join(__dirname, '../../../resources', 'wget.exe')

    result = await wget({
      exePath,
      baseUrl,
      file,
      targetDir: dest,
      onProgress
    })
  }, 60000)

  it('successfully downloads file', async () => {
    expect(result).toEqual(`${dest}/${file}`)
    await expect(stat(result)).resolves.toBeDefined()
  })

  it('should call onProgress', () => {
    expect(progressCalls.length).toBeGreaterThan(0)
    expect(progressCalls[0]).toHaveProperty('progress', expect.any(Number))
  })
})
