// Reconnects can miss updates while offline. Pull a fresh snapshot when the stream opens.
export function bindRoomStream(stream, { isCurrent, onActivity, refresh, markOffline }) {
  const sync = () => {
    if (!isCurrent()) return
    onActivity()
    refresh()
  }
  stream.onopen = sync
  stream.onmessage = sync
  stream.addEventListener('ping', () => {
    if (isCurrent()) onActivity()
  })
  stream.onerror = () => {
    if (isCurrent()) markOffline()
  }
}
