import { test } from 'node:test'
import assert from 'node:assert/strict'
import { bindRoomStream } from '../src/live-events.mjs'

function setup() {
  let current = true
  const calls = []
  const stream = {
    addEventListener(name, listener) {
      this[name] = listener
    },
  }
  bindRoomStream(stream, {
    isCurrent: () => current,
    onActivity: () => calls.push('activity'),
    refresh: () => calls.push('refresh'),
    markOffline: () => calls.push('offline'),
  })
  return {
    stream,
    calls,
    retire: () => {
      current = false
    },
  }
}

test('opening and reopening the stream immediately resyncs after missed updates', () => {
  const { stream, calls } = setup()
  stream.onopen()
  stream.onerror()
  stream.onopen()
  assert.deepEqual(calls, ['activity', 'refresh', 'offline', 'activity', 'refresh'])
})

test('changes refresh while heartbeat pings only keep the stream alive', () => {
  const { stream, calls } = setup()
  stream.onmessage()
  stream.ping()
  assert.deepEqual(calls, ['activity', 'refresh', 'activity'])
})

test('closed or superseded streams cannot change the live status', () => {
  const { stream, calls, retire } = setup()
  retire()
  stream.onopen()
  stream.onmessage()
  stream.ping()
  stream.onerror()
  assert.deepEqual(calls, [])
})
