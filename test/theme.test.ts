import { readFileSync } from 'node:fs'
import { expect, it, vi } from 'vitest'
import { bindThemeButton, createThemeController } from '../src/theme'
import { createThemeStorage } from '../src/theme-storage'

function setup(theme?: string) {
  const root = { dataset: { theme } }
  const system = Object.assign(new EventTarget(), { matches: false })
  const save = vi.fn()
  const load = vi.fn()
  const controller = createThemeController({ root, system, save, load })
  const button = Object.assign(new EventTarget(), { setAttribute: vi.fn() })
  bindThemeButton(button, controller)
  return { root, system, save, load, controller, button }
}

it('follows system changes without setting a choice and updates the switch', () => {
  const { root, system, controller, button, save } = setup()
  expect(button.setAttribute).toHaveBeenLastCalledWith('aria-checked', 'false')
  system.matches = true
  system.dispatchEvent(new Event('change'))
  expect(controller.isDark()).toBe(true)
  expect(button.setAttribute).toHaveBeenLastCalledWith('aria-checked', 'true')
  expect(root.dataset.theme).toBeUndefined()
  expect(save).not.toHaveBeenCalled()
})

it('toggles and saves both choices, ignoring later system changes', () => {
  const { root, system, controller, button, save } = setup()
  button.dispatchEvent(new Event('click'))
  expect(root.dataset.theme).toBe('dark')
  expect(save).toHaveBeenLastCalledWith('dark')
  button.dispatchEvent(new Event('click'))
  expect(root.dataset.theme).toBe('light')
  expect(save).toHaveBeenLastCalledWith('light')
  system.matches = true
  system.dispatchEvent(new Event('change'))
  expect(controller.isDark()).toBe(false)
  expect(button.setAttribute).toHaveBeenLastCalledWith('aria-checked', 'false')
})

it('initializes the switch from the theme applied before startup', () => {
  const { button } = setup('dark')
  expect(button.setAttribute).toHaveBeenCalledWith('aria-checked', 'true')
})

it('restores a valid theme and ignores an invalid value', async () => {
  const { root, controller, load, button } = setup()
  load.mockResolvedValueOnce('auto').mockResolvedValueOnce('dark')
  await controller.restore()
  expect(root.dataset.theme).toBeUndefined()
  await controller.restore()
  expect(root.dataset.theme).toBe('dark')
  expect(button.setAttribute).toHaveBeenLastCalledWith('aria-checked', 'true')
})

it('keeps a toggle made while restore is pending', async () => {
  const { controller, load, root } = setup()
  load.mockResolvedValue('light')
  const restoring = controller.restore()
  controller.toggle()
  await restoring
  expect(root.dataset.theme).toBe('dark')
})

const key = 'headsortails-theme'

function stores(value: string | null = null) {
  const local = {
    getItem: vi.fn(() => value),
    setItem: vi.fn(),
  }
  const sdk = { get: vi.fn(), set: vi.fn() }
  const storage = createThemeStorage(key, () => local)
  return { local, sdk, storage }
}

it('prefers a valid local choice to the SDK', async () => {
  const { sdk, storage } = stores('light')
  storage.connect(sdk)
  expect(await storage.load()).toBe('light')
  expect(sdk.get).not.toHaveBeenCalled()
})

it('copies a valid SDK choice over an invalid local value', async () => {
  const { local, sdk, storage } = stores('auto')
  sdk.get.mockResolvedValue('dark')
  storage.connect(sdk)
  expect(await storage.load()).toBe('dark')
  expect(local.setItem).toHaveBeenCalledWith(key, 'dark')
})

it('ignores invalid values in both stores', async () => {
  const { local, sdk, storage } = stores('auto')
  sdk.get.mockResolvedValue('other')
  storage.connect(sdk)
  expect(await storage.load()).toBeUndefined()
  expect(local.setItem).not.toHaveBeenCalled()
})

it('saves locally at once and sends the latest choice on connect', () => {
  const { local, sdk, storage } = stores()
  void storage.save('light')
  void storage.save('dark')
  expect(local.setItem).toHaveBeenLastCalledWith(key, 'dark')
  storage.connect(sdk)
  expect(sdk.set).toHaveBeenCalledTimes(1)
  expect(sdk.set).toHaveBeenCalledWith(key, 'dark')
})

it('keeps a concurrent save in memory and localStorage during an SDK read', async () => {
  const { local, sdk, storage } = stores()
  sdk.get.mockResolvedValue('light')
  storage.connect(sdk)
  const reading = storage.load()
  await storage.save('dark')
  expect(await reading).toBe('dark')
  expect(local.setItem).toHaveBeenCalledTimes(1)
  expect(local.setItem).toHaveBeenCalledWith(key, 'dark')
  expect(sdk.set).toHaveBeenCalledWith(key, 'dark')
})

it('respects a local choice that arrives during an SDK read', async () => {
  const { local, sdk, storage } = stores()
  sdk.get.mockResolvedValue('light')
  storage.connect(sdk)
  const reading = storage.load()
  local.getItem.mockReturnValue('dark')
  expect(await reading).toBe('dark')
  expect(local.setItem).not.toHaveBeenCalled()
})

it('survives blocked localStorage and rejected SDK reads and writes', async () => {
  const storage = createThemeStorage(key, () => { throw new Error('blocked') })
  const sdk = {
    get: vi.fn().mockRejectedValue(new Error('offline')),
    set: vi.fn().mockRejectedValue(new Error('offline')),
  }
  storage.connect(sdk)
  expect(await storage.load()).toBeUndefined()
  await storage.save('light')
  expect(await storage.load()).toBe('light')
})

it('uses identical dark declarations for system and manual choices', () => {
  const page = readFileSync(new URL('../index.html', import.meta.url), 'utf8')
  const system = page.match(/@media \(prefers-color-scheme: dark\)\s*{\s*:root:not\(\[data-theme="light"\]\)\s*{([^}]+)}/)
  const manual = page.match(/:root\[data-theme="dark"\]\s*{([^}]+)}/)
  expect(system?.[1]).toContain('color-scheme: dark;')
  expect(system?.[1].replace(/\s+/g, '')).toBe(manual?.[1].replace(/\s+/g, ''))
})
