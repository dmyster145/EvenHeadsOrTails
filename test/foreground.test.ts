import './bridge'
import { expect, it, vi } from 'vitest'
import { OsEventTypeList as events } from '@evenrealities/even_hub_sdk'
import { createForeground } from '../src/foreground'
import { createInputRouter } from '../src/input'

function setup() {
  const pause = vi.fn()
  const resume = vi.fn()
  const foreground = createForeground(Date.now, pause, resume)
  const trigger = vi.fn()
  const onAppExit = vi.fn()
  const controls = {
    home: { isOpen: () => false },
    menu: { isOpen: () => false },
    surface: { isResultShowing: () => false, trigger },
  }
  const getControls = vi.fn(() => controls)
  const router = createInputRouter({ foreground, getControls, onAppExit, openExitDialog: vi.fn() })
  const sys = eventType => router.handleEvent({ sysEvent: { eventType } })
  const swipe = () => router.handleEvent({ textEvent: { eventType: events.SCROLL_TOP_EVENT } })
  const enter = () => sys(events.FOREGROUND_ENTER_EVENT)
  const exit = () => sys(events.FOREGROUND_EXIT_EVENT)
  return { foreground, pause, resume, trigger, onAppExit, getControls, sys, swipe, enter, exit }
}

function twice(event: () => void) {
  event()
  vi.advanceTimersByTime(110)
  event()
}

it.each(['system message', 'exit prompt with No'])('%s: doubled cover and dismissal', () => {
  const { foreground, enter, exit, pause, resume } = setup()
  foreground.pageReady()
  vi.advanceTimersByTime(3000)
  twice(enter)
  expect(foreground.isShowing()).toBe(true)
  expect(resume).not.toHaveBeenCalled()
  expect(pause).not.toHaveBeenCalled()
  twice(exit)
  expect(resume).toHaveBeenCalledTimes(1)
  expect(pause).not.toHaveBeenCalled()
  expect(foreground.isShowing()).toBe(true)
  vi.advanceTimersByTime(600)
  exit()
  expect(pause).toHaveBeenCalledTimes(1)
})

it('doubled departure and return during startup', () => {
  const { foreground, enter, exit, pause, resume } = setup()
  twice(exit)
  expect(foreground.isShowing()).toBe(false)
  expect(pause).toHaveBeenCalledTimes(1)
  expect(resume).not.toHaveBeenCalled()
  twice(enter)
  expect(foreground.isShowing()).toBe(true)
  expect(resume).toHaveBeenCalledTimes(1)
  expect(pause).toHaveBeenCalledTimes(1)
})

it.each([0, 8000])('ignore ENTER before and 2 s after readiness at %i ms', duration => {
  const { foreground, enter, exit, pause, resume } = setup()
  vi.advanceTimersByTime(duration)
  enter()
  expect(resume).not.toHaveBeenCalled()
  foreground.pageReady()
  vi.advanceTimersByTime(2000)
  twice(enter)
  expect(resume).not.toHaveBeenCalled()
  exit()
  expect(pause).toHaveBeenCalledTimes(1)
})

it('ignored ENTER counts, and only the immediately preceding event matters', () => {
  const { foreground, enter, exit, pause, resume } = setup()
  foreground.pageReady()
  vi.advanceTimersByTime(2999)
  enter()
  vi.advanceTimersByTime(599)
  enter()
  vi.advanceTimersByTime(599)
  enter()
  exit()
  expect(pause).toHaveBeenCalledTimes(1)
  enter()
  expect(resume).toHaveBeenCalledTimes(1)
})

it('gesture while away resumes and still triggers the game', () => {
  const { foreground, exit, swipe, resume, trigger } = setup()
  exit()
  swipe()
  expect(foreground.isShowing()).toBe(true)
  expect(resume).toHaveBeenCalledTimes(1)
  expect(trigger).toHaveBeenCalledTimes(1)
  swipe()
  expect(resume).toHaveBeenCalledTimes(1)
})

it.each([events.SYSTEM_EXIT_EVENT, events.ABNORMAL_EXIT_EVENT])(
  'before home ignore gestures but handle exit %i', event => {
    const { getControls, swipe, sys, trigger, onAppExit } = setup()
    getControls.mockReturnValue(null)
    swipe()
    sys(events.DOUBLE_CLICK_EVENT)
    expect(trigger).not.toHaveBeenCalled()
    sys(event)
    expect(onAppExit).toHaveBeenCalledTimes(1)
  },
)
