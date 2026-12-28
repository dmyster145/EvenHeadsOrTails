import { fakeBridge } from './bridge'
import { expect, it, vi } from 'vitest'
import { OsEventTypeList as events } from '@evenrealities/even_hub_sdk'
import { createForeground } from '../src/foreground'
import { createInputRouter } from '../src/input'

function setup(screen: 'startup' | 'home' | 'game' | 'settings') {
  const bridge = fakeBridge()
  const home = { isOpen: () => screen === 'home', close: vi.fn() }
  const menu = {
    isOpen: () => screen === 'settings',
    open: vi.fn(),
    close: vi.fn(),
  }
  const surface = { isBusy: () => false }
  const openExitDialog = vi.fn(() => bridge.shutDownPageContainer(1))
  const router = createInputRouter({
    getControls: () => screen === 'startup' ? null : { home, menu, surface },
    foreground: createForeground(Date.now, vi.fn(), vi.fn()),
    openExitDialog,
    onAppExit: vi.fn(),
  })
  vi.advanceTimersByTime(250)
  const doubleTap = () =>
    router.handleEvent({ sysEvent: { eventType: events.DOUBLE_CLICK_EVENT } })
  return { doubleTap, home, menu, openExitDialog, bridge }
}

it('home stays open and requests one exit dialog per double-tap', () => {
  const { doubleTap, home, menu, bridge } = setup('home')
  doubleTap()
  expect(bridge.shutDownPageContainer).toHaveBeenCalledTimes(1)
  expect(bridge.shutDownPageContainer).toHaveBeenCalledWith(1)
  vi.advanceTimersByTime(110)
  doubleTap()
  expect(bridge.shutDownPageContainer).toHaveBeenCalledTimes(1)
  vi.advanceTimersByTime(140)
  doubleTap()
  expect(bridge.shutDownPageContainer).toHaveBeenCalledTimes(2)
  expect(home.close).not.toHaveBeenCalled()
  expect(menu.open).not.toHaveBeenCalled()
})

it('double-tap in a game opens settings without an exit dialog', () => {
  const { doubleTap, menu, openExitDialog } = setup('game')
  doubleTap()
  expect(menu.open).toHaveBeenCalledTimes(1)
  expect(openExitDialog).not.toHaveBeenCalled()
})

it('double-tap in settings closes them without an exit dialog', () => {
  const { doubleTap, menu, openExitDialog } = setup('settings')
  doubleTap()
  expect(menu.close).toHaveBeenCalledTimes(1)
  expect(openExitDialog).not.toHaveBeenCalled()
})

it('double-tap before home is ready does nothing', () => {
  const { doubleTap, menu, openExitDialog } = setup('startup')
  doubleTap()
  expect(openExitDialog).not.toHaveBeenCalled()
  expect(menu.open).not.toHaveBeenCalled()
  expect(menu.close).not.toHaveBeenCalled()
})
