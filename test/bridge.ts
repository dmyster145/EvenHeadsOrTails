import { afterEach, beforeEach, vi } from 'vitest'

vi.mock('@evenrealities/even_hub_sdk', () => {
  class Payload {
    constructor(fields: object) {
      Object.assign(this, fields)
    }
  }
  return {
    CreateStartUpPageContainer: Payload,
    RebuildPageContainer: Payload,
    TextContainerProperty: Payload,
    ImageContainerProperty: Payload,
    TextContainerUpgrade: Payload,
    ImageRawDataUpdate: Payload,
    ImageRawDataUpdateResult: { isSuccess: (value: string) => value === 'accepted' },
    OsEventTypeList: {
      FOREGROUND_ENTER_EVENT: 1,
      FOREGROUND_EXIT_EVENT: 2,
      SYSTEM_EXIT_EVENT: 3,
      ABNORMAL_EXIT_EVENT: 4,
      DOUBLE_CLICK_EVENT: 5,
      SCROLL_TOP_EVENT: 6,
      SCROLL_BOTTOM_EVENT: 7,
    },
  }
})
vi.mock('@evenrealities/pretext', () => ({ getTextWidth: () => 5 }))

export function fakeBridge() {
  return {
    createStartUpPageContainer: vi.fn(async () => 0),
    rebuildPageContainer: vi.fn(async () => true),
    textContainerUpgrade: vi.fn(async () => true),
    updateImageRawData: vi.fn(async () => 'accepted'),
    shutDownPageContainer: vi.fn(async (_mode: number) => true),
  }
}

beforeEach(() => {
  vi.useFakeTimers({ now: 0 })
  vi.spyOn(console, 'error').mockImplementation(() => {})
  vi.spyOn(console, 'warn').mockImplementation(() => {})
})

afterEach(() => {
  vi.useRealTimers()
  vi.restoreAllMocks()
})
