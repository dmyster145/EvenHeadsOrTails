import { isThemeChoice, type ThemeChoice } from './theme'

interface ThemeSdk {
  get(key: string): Promise<unknown>
  set(key: string, value: ThemeChoice): Promise<unknown>
}

export function createThemeStorage(
  key: string,
  local: () => Pick<Storage, 'getItem' | 'setItem'>,
) {
  let sdk: ThemeSdk | undefined
  let saved: ThemeChoice | undefined

  function readLocal(): ThemeChoice | undefined {
    try {
      const value = local().getItem(key)
      if (isThemeChoice(value)) return value
    } catch {
      // The WebView may block localStorage.
    }
  }

  function writeLocal(choice: ThemeChoice): void {
    try {
      local().setItem(key, choice)
    } catch {
      // The SDK can still persist the choice.
    }
  }

  async function load(): Promise<ThemeChoice | undefined> {
    const current = saved ?? readLocal()
    if (current || !sdk) return current

    let value: unknown
    try {
      value = await sdk.get(key)
    } catch {
      // A local choice may still have arrived during the read.
    }
    const latest = saved ?? readLocal()
    if (latest) return latest
    if (isThemeChoice(value)) {
      writeLocal(value)
      return value
    }
  }

  async function writeSdk(choice: ThemeChoice): Promise<void> {
    try {
      await sdk?.set(key, choice)
    } catch {
      // Keep the local choice even if the bridge is unavailable.
    }
  }

  function save(choice: ThemeChoice): Promise<void> {
    saved = choice
    writeLocal(choice)
    return writeSdk(choice)
  }

  function connect(bridge: ThemeSdk): void {
    sdk = bridge
    if (saved) void writeSdk(saved)
  }

  return { load, save, connect }
}
