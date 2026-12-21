import assert from 'node:assert/strict'
import { test } from 'node:test'
import {
  eventFlyerPath,
  flyerUpdateDecision,
  isEventFlyerUuid,
  matchesEventFlyerObject,
  normalizeEventFlyerUrl,
} from '../lib/admin/event-flyer.ts'

const eventId = '52c4cbce-e900-4637-aab1-784f8a270e6f'
const userId = 'd506425f-51d9-4cec-82e4-3d8ed800abcd'
const file = { id: 'b07b2ea4-c5ce-4770-86c1-d93697dfe3ad', mimeType: 'image/png' as const, size: 1000 }

test('validates event identifiers', () => {
  assert.ok(isEventFlyerUuid(eventId))
  assert.equal(isEventFlyerUuid('../private'), false)
  assert.equal(isEventFlyerUuid(null), false)
})

test('storage path is stable for retries and scoped to event and user', () => {
  assert.equal(eventFlyerPath(eventId, userId, file), `events/flyers/${eventId}/${userId}/${file.id}.png`)
  assert.notEqual(eventFlyerPath(eventId, userId, file), eventFlyerPath(userId, eventId, file))
})

test('validates manual public image URLs without contacting hosts', () => {
  assert.equal(normalizeEventFlyerUrl(' https://example.com/flyer.png '), 'https://example.com/flyer.png')
  for (const url of ['javascript:alert(1)', 'data:image/png;base64,AA', 'file:///etc/passwd', '/flyer.png', '', 'https://user:pass@example.com']) {
    assert.equal(normalizeEventFlyerUrl(url), null)
  }
})

test('requires storage object size and MIME to match', () => {
  assert.ok(matchesEventFlyerObject({ size: 1000, mimetype: 'image/png' }, file))
  assert.equal(matchesEventFlyerObject({ size: 999, mimetype: 'image/png' }, file), false)
  assert.equal(matchesEventFlyerObject({ size: 1000, mimetype: 'image/jpeg' }, file), false)
  assert.equal(matchesEventFlyerObject(null, file), false)
})

test('update protects other administrators' + ' changes and supports retries', () => {
  const old = 'https://example.com/old.png'
  const next = 'https://example.com/new.png'
  assert.equal(flyerUpdateDecision(old, old, next), 'update')
  assert.equal(flyerUpdateDecision(old, old, null), 'update')
  assert.equal(flyerUpdateDecision(next, old, next), 'unchanged')
  assert.equal(flyerUpdateDecision(next, old, null), 'conflict')
  assert.equal(flyerUpdateDecision(null, null, next), 'update')
})
