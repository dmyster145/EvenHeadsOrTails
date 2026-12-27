import { fakeBridge } from './bridge'
import { expect, it, vi } from 'vitest'
import { createFlipController } from '../src/flip'
import { createRollController } from '../src/roll'
import { createMenuController, sendBanner } from '../src/menu'

const picture = new Uint8Array([1])
const frame = new Uint8Array([2])
const coin = {
  heads: picture,
  tails: picture,
  headsHalf: frame,
  tailsHalf: frame,
  headsHalfRotated: frame,
  tailsHalfRotated: frame,
}
const die = {
  faces: 6,
  poseCount: 2,
  largePoses: [0, 1],
  tumble: async () => frame,
  faceSettle: async () => frame,
  face: async () => picture,
}

it.each(['flip', 'roll'])('%s retries only landing picture, result and idle status', async mode => {
  const bridge = fakeBridge()
  const { textContainerUpgrade: text, updateImageRawData: image } = bridge
  image.mockResolvedValue('refused')
  text.mockResolvedValue(false)
  const deps = { bridge, setPhase: vi.fn(), onResult: vi.fn() }
  const game = mode === 'flip'
    ? createFlipController({ ...deps, getAssets: async () => coin })
    : createRollController({ ...deps, getAssets: async () => die })
  vi.stubGlobal('crypto', { getRandomValues: bytes => bytes })
  try {
    game.trigger()
    await vi.advanceTimersByTimeAsync(20000)
    expect(game.isResultShowing()).toBe(true)
    const moving = mode === 'flip' ? 2 : 4
    expect(image.mock.calls.map(([payload]) => payload.imageData)).toEqual([
      ...Array(moving).fill(frame), picture, picture, picture, picture,
    ])
    const [blank, result, ...retries] = text.mock.calls.map(([payload]) => payload.content)
    expect(blank).toBe(' ')
    expect(result).not.toBe(blank)
    expect(retries).toEqual([result, result, result])
    await game.dismissResult()
    await vi.advanceTimersByTimeAsync(1000)
    const idle = text.mock.calls[5][0].content
    expect(idle).toContain('Swipe up')
    expect(text.mock.calls[6][0].content).toBe(idle)
  } finally {
    vi.unstubAllGlobals()
  }
})

it.each(['load', 'send'])('banner %s rejection still draws and retries rows', async failure => {
  const bridge = fakeBridge()
  const load = vi.fn(async () => picture)
  if (failure === 'load') load.mockRejectedValue(new Error('missing'))
  else bridge.updateImageRawData.mockRejectedValueOnce(new Error('offline'))
  bridge.textContainerUpgrade.mockResolvedValueOnce(false)
  const home = createMenuController({
    bridge,
    title: '',
    target: 'homeMenu',
    items: [{ label: 'Coin Flip', onSelect: vi.fn() }],
    onOpen: vi.fn(),
    onClose: vi.fn(),
    prepare: () => sendBanner(bridge, load),
  })
  home.open()
  await vi.advanceTimersByTimeAsync(0)
  expect(console.error).toHaveBeenCalled()
  expect(bridge.textContainerUpgrade).toHaveBeenCalledTimes(1)
  await vi.advanceTimersByTimeAsync(1000)
  expect(bridge.textContainerUpgrade).toHaveBeenCalledTimes(2)
  expect(bridge.updateImageRawData).toHaveBeenCalledTimes(failure === 'load' ? 0 : 2)
})
