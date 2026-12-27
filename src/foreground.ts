// Tells a system message (or the exit prompt) from really leaving the app. The
// glasses report both with the same two events, in opposite order: a message
// fires ENTER when it appears and EXIT when it goes, leaving fires EXIT first.
// One change can arrive twice, 50 to 110 ms apart, and ENTER also fires while
// the app is coming up.
export function createForeground(now: () => number, pause: () => void, resume: () => void) {
  let state: 'showing' | 'covered' | 'away' = 'showing'
  let readyAt = Infinity
  let last: 'enter' | 'exit' | undefined
  let lastAt = 0

  function show() {
    state = 'showing'
    resume()
  }

  return {
    pageReady() {
      readyAt = now()
    },
    isShowing: () => state !== 'away',
    gesture() {
      if (state === 'away') show()
    },
    event(kind: 'enter' | 'exit') {
      const time = now()
      const duplicate = kind === last && time - lastAt < 600
      last = kind
      lastAt = time
      if (duplicate) return

      if (kind === 'enter') {
        if (state === 'away') show()
        else if (time - readyAt >= 3000) state = 'covered'
      } else if (state === 'covered') {
        show()
      } else if (state === 'showing') {
        state = 'away'
        pause()
      }
    },
  }
}
