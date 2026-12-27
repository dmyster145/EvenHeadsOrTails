// The one place that knows what a container write looks like. Every text and
// image update goes through these, so the SDK payload shape (and the serial
// enqueue that all BLE calls must ride) lives in exactly one spot.

import {
  EvenAppBridge,
  ImageRawDataUpdate,
  ImageRawDataUpdateResult,
  TextContainerUpgrade,
} from '@evenrealities/even_hub_sdk'
import { IDS, NAMES } from './layout'
import { enqueue } from './bridgeQueue'

// IDS and NAMES share keys, so a single key names a container everywhere.
export type ContainerKey = keyof typeof IDS

// With `resend`, a refused or failed write goes out again, but only while it is
// still the newest one for its container on the page it was made for. Otherwise
// an old picture could replace a newer one.
let generation = 0
let closed = false
const versions = new Map<ContainerKey, number>()
const timers = new Map<ContainerKey, ReturnType<typeof setTimeout>>()
const waits = [1000, 3000, 6000]

export function newPage() {
  generation++
}

export function closeSends() {
  closed = true
}

function send<T>(
  key: ContainerKey,
  write: () => Promise<T>,
  success: (result: T) => boolean,
  resend: boolean,
): Promise<T> {
  const page = generation
  const version = (versions.get(key) ?? 0) + 1
  versions.set(key, version)
  clearTimeout(timers.get(key))
  timers.delete(key)
  const current = () =>
    !closed && page === generation && versions.get(key) === version

  function retry(index: number) {
    if (!current() || index >= waits.length) return
    const timer = setTimeout(() => {
      timers.delete(key)
      if (!current()) return
      enqueue(async () => current() && success(await write())).then(
        ok => { if (!ok) retry(index + 1) },
        () => retry(index + 1),
      )
    }, waits[index])
    timers.set(key, timer)
  }

  const first = enqueue(write)
  if (resend) {
    first.then(
      result => { if (!success(result)) retry(0) },
      () => retry(0),
    )
  }
  return first
}

export function sendText(
  bridge: EvenAppBridge,
  key: ContainerKey,
  content: string,
  resend = false,
): Promise<boolean> {
  const write = async () =>
    bridge.textContainerUpgrade(
      new TextContainerUpgrade({
        containerID: IDS[key],
        containerName: NAMES[key],
        content,
        // 0/0 — full content replacement, the only update mode the app uses.
        contentOffset: 0,
        contentLength: 0,
      }),
    )
  return send(key, write, result => result, resend)
}

export function sendImage(
  bridge: EvenAppBridge,
  key: ContainerKey,
  imageData: Uint8Array,
  resend = false,
): Promise<string> {
  const write = async () =>
    bridge.updateImageRawData(
      new ImageRawDataUpdate({
        containerID: IDS[key],
        containerName: NAMES[key],
        imageData,
      }),
    )
  return send(key, write, result => ImageRawDataUpdateResult.isSuccess(result), resend)
}
