import { fakeBridge } from './bridge'
import { beforeEach, expect, it, vi } from 'vitest'

const tick = vi.advanceTimersByTimeAsync
const picture = new Uint8Array([1])
const newer = new Uint8Array([2])
let bridge: ReturnType<typeof fakeBridge>
let send: typeof import('../src/send')
let queue: typeof import('../src/bridgeQueue')
let pages: ReturnType<typeof import('../src/pageContainer').createPageManager>

beforeEach(async () => {
  vi.resetModules()
  bridge = fakeBridge()
  queue = await import('../src/bridgeQueue')
  send = await import('../src/send')
  const { createPageManager } = await import('../src/pageContainer')
  pages = createPageManager(bridge)
})

it.each(['text false', 'text rejection', 'image refusal', 'image rejection'])(
  '%s: first promise, success on second attempt', async failure => {
    const text = failure.startsWith('text')
    const write = text ? bridge.textContainerUpgrade : bridge.updateImageRawData
    const error = new Error('offline')
    const refusal = text ? false : 'refused'
    const rejected = failure.endsWith('rejection')
    if (rejected) write.mockRejectedValueOnce(error)
    else write.mockResolvedValueOnce(refusal)

    const first = text
      ? send.sendText(bridge, 'statusBar', 'result', true)
      : send.sendImage(bridge, 'coinImage', picture, true)
    if (rejected) await expect(first).rejects.toBe(error)
    else await expect(first).resolves.toBe(refusal)
    await tick(999)
    expect(write).toHaveBeenCalledTimes(1)
    await tick(1)
    expect(write).toHaveBeenCalledTimes(2)
    expect(write.mock.calls[1]).toEqual(write.mock.calls[0])
    await tick(20000)
    expect(write).toHaveBeenCalledTimes(2)
  },
)

it('give up after three retries at 1, 3 and 6 s intervals', async () => {
  const write = bridge.updateImageRawData
  write.mockResolvedValue('refused').mockRejectedValueOnce(new Error('offline'))
  await expect(send.sendImage(bridge, 'coinImage', picture, true)).rejects.toThrow('offline')
  for (const [index, delay] of [1000, 3000, 6000].entries()) {
    await tick(delay - 1)
    expect(write).toHaveBeenCalledTimes(index + 1)
    await tick(1)
    expect(write).toHaveBeenCalledTimes(index + 2)
  }
  await tick(30000)
  expect(write).toHaveBeenCalledTimes(4)
})

it('ordinary animation and rain writes do not retry', async () => {
  bridge.updateImageRawData.mockResolvedValue('refused')
  bridge.textContainerUpgrade.mockResolvedValue(false)
  await send.sendImage(bridge, 'coinImage', picture)
  await send.sendText(bridge, 'bgDrizzle', 'rain')
  await tick(20000)
  expect(bridge.updateImageRawData).toHaveBeenCalledTimes(1)
  expect(bridge.textContainerUpgrade).toHaveBeenCalledTimes(1)
})

function blockQueue() {
  let release!: () => void
  queue.enqueue(() => new Promise<void>(resolve => { release = resolve }))
  return () => release()
}

const changes = [
  ['new write with resend', () => send.sendImage(bridge, 'coinImage', newer, true)],
  ['new write without resend', () => send.sendImage(bridge, 'coinImage', newer)],
  ['page switch', () => pages.switchTo('game')],
  ['exit', () => send.closeSends()],
] as const

for (const [name, change] of changes) {
  it.each(['before timer', 'before dispatch'])('%s cancels retry ' + name, async when => {
    const write = bridge.updateImageRawData
    write.mockResolvedValueOnce('refused')
    await send.sendImage(bridge, 'coinImage', picture, true)
    const release = blockQueue()
    const enqueue = vi.spyOn(queue, 'enqueue')
    if (when === 'before dispatch') {
      await tick(1000)
      expect(enqueue).toHaveBeenCalledTimes(1)
      expect(write).toHaveBeenCalledTimes(1)
    }
    change()
    enqueue.mockClear()
    await tick(1000)
    expect(enqueue).not.toHaveBeenCalled()
    release()
    await tick(20000)
    const expected = name.startsWith('new write') ? [picture, newer] : [picture]
    expect(write.mock.calls.map(([payload]) => payload.imageData)).toEqual(expected)
  })
}

it('in-flight failure after page switch schedules no retry', async () => {
  let refuse!: (value: string) => void
  bridge.updateImageRawData.mockReturnValueOnce(new Promise(resolve => { refuse = resolve }))
  const first = send.sendImage(bridge, 'coinImage', picture, true)
  await tick(0)
  pages.switchTo('game')
  refuse('refused')
  await first
  await tick(0)
  expect(vi.getTimerCount()).toBe(0)
  expect(bridge.updateImageRawData).toHaveBeenCalledTimes(1)
})

it('picture immediately after switchTo retries on the new page', async () => {
  bridge.updateImageRawData.mockResolvedValueOnce('refused')
  pages.switchTo('game')
  await send.sendImage(bridge, 'coinImage', picture, true)
  await tick(1000)
  expect(bridge.rebuildPageContainer).toHaveBeenCalledTimes(1)
  expect(bridge.updateImageRawData).toHaveBeenCalledTimes(2)
})

it('one waiting retry per container, independent of other containers', async () => {
  bridge.textContainerUpgrade.mockResolvedValueOnce(false).mockResolvedValueOnce(false)
  bridge.updateImageRawData.mockResolvedValueOnce('refused')
  await send.sendText(bridge, 'statusBar', 'old', true)
  await send.sendText(bridge, 'statusBar', 'new', true)
  await send.sendImage(bridge, 'coinImage', picture, true)
  await tick(0)
  expect(vi.getTimerCount()).toBe(2)
  await tick(1000)
  expect(bridge.textContainerUpgrade.mock.calls.map(([payload]) => payload.content))
    .toEqual(['old', 'new', 'new'])
  expect(bridge.updateImageRawData).toHaveBeenCalledTimes(2)
})
