import { fakeBridge } from './bridge'
import { beforeEach, expect, it, vi } from 'vitest'
import { delay } from '../src/surface'

const tick = vi.advanceTimersByTimeAsync
let createPageManager: typeof import('../src/pageContainer').createPageManager

// A fresh bridge queue for every test: a stalled call must not reach the next one.
beforeEach(async () => {
  vi.resetModules()
  ;({ createPageManager } = await import('../src/pageContainer'))
})

it('create answers 0 without rebuilding', async () => {
  const bridge = fakeBridge()
  await expect(createPageManager(bridge).createInitial()).resolves.toBeUndefined()
  expect(bridge.createStartUpPageContainer).toHaveBeenCalledTimes(1)
  expect(bridge.rebuildPageContainer).not.toHaveBeenCalled()
})

it.each(['answers 1', 'rejects', 'throws'])('create %s, rebuild home once', async failure => {
  const bridge = fakeBridge()
  const create = bridge.createStartUpPageContainer
  if (failure === 'answers 1') create.mockResolvedValue(1)
  if (failure === 'rejects') create.mockRejectedValue(new Error('offline'))
  if (failure === 'throws') create.mockImplementation(() => { throw new Error('offline') })
  await expect(createPageManager(bridge).createInitial()).resolves.toBeUndefined()
  expect(bridge.rebuildPageContainer).toHaveBeenCalledTimes(1)
  const [page] = bridge.rebuildPageContainer.mock.calls[0]
  expect(page.imageObject[0].containerName).toBe('banner')
})

it.each([8000, 13999])('slow create at %i ms succeeds without recovery', async ms => {
  const bridge = fakeBridge()
  bridge.createStartUpPageContainer.mockImplementation(async () => {
    await delay(ms)
    return 0
  })
  const done = vi.fn()
  const ready = createPageManager(bridge).createInitial().then(done)
  await tick(ms - 1)
  expect(done).not.toHaveBeenCalled()
  await tick(1)
  await ready
  expect(bridge.rebuildPageContainer).not.toHaveBeenCalled()
})

it('never settles: caller times out at 14 s, rebuild follows after the 3 s grace', async () => {
  const bridge = fakeBridge()
  bridge.createStartUpPageContainer.mockReturnValue(new Promise(() => {}))
  const ready = createPageManager(bridge).createInitial()
  await tick(13999)
  expect(console.error).not.toHaveBeenCalled()
  await tick(1)
  expect(console.error).toHaveBeenCalledWith(expect.any(String), expect.any(Error))
  await tick(2999)
  expect(bridge.rebuildPageContainer).not.toHaveBeenCalled()
  await tick(1)
  await expect(ready).resolves.toBeUndefined()
  expect(bridge.rebuildPageContainer).toHaveBeenCalledTimes(1)
})

it.each([true, false])('two failures, third rebuild succeeds = %s', async success => {
  const bridge = fakeBridge()
  bridge.createStartUpPageContainer.mockResolvedValue(1)
  const rebuild = bridge.rebuildPageContainer
  rebuild.mockResolvedValueOnce(false).mockRejectedValueOnce(new Error('offline'))
  rebuild.mockResolvedValue(success)
  const ready = createPageManager(bridge).createInitial()
  await tick(999)
  expect(rebuild).toHaveBeenCalledTimes(1)
  await tick(1)
  expect(rebuild).toHaveBeenCalledTimes(2)
  await tick(2999)
  expect(rebuild).toHaveBeenCalledTimes(2)
  await tick(1)
  await expect(ready).resolves.toBeUndefined()
  await tick(30000)
  expect(rebuild).toHaveBeenCalledTimes(3)
})
