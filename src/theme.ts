// Phone page theme: the stylesheet follows the system until the player presses the button, then
// data-theme on <html> keeps their choice. An inline script in index.html sets it before first paint.

export type ThemeChoice = 'light' | 'dark'

export function isThemeChoice(value: unknown): value is ThemeChoice {
  return value === 'light' || value === 'dark'
}

interface ThemeOptions {
  root: { dataset: { theme?: string } }
  system: Pick<MediaQueryList, 'matches' | 'addEventListener'>
  save(theme: ThemeChoice): void | Promise<void>
  load(): Promise<unknown>
}

export function createThemeController({ root, system, save, load }: ThemeOptions) {
  const listeners = new Set<() => void>()
  let toggled = false

  function isDark(): boolean {
    const choice = root.dataset.theme
    return isThemeChoice(choice) ? choice === 'dark' : system.matches
  }

  function notify(): void {
    for (const listener of listeners) listener()
  }

  system.addEventListener('change', notify)

  function subscribe(listener: () => void) {
    listeners.add(listener)
    return () => { listeners.delete(listener) }
  }

  function toggle(): void {
    const choice = isDark() ? 'light' : 'dark'
    toggled = true
    root.dataset.theme = choice
    notify()
    void save(choice)
  }

  async function restore(): Promise<void> {
    const choice = await load()
    if (!toggled && isThemeChoice(choice)) root.dataset.theme = choice
    notify()
  }

  return { isDark, toggle, subscribe, restore }
}

export function bindThemeButton(
  button: Pick<HTMLButtonElement, 'addEventListener' | 'setAttribute'> | null,
  controller: ReturnType<typeof createThemeController>,
): void {
  if (!button) return
  const update = () => button.setAttribute('aria-checked', String(controller.isDark()))
  button.addEventListener('click', controller.toggle)
  controller.subscribe(update)
  update()
}
