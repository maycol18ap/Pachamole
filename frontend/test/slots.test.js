import assert from 'node:assert/strict'
import { test } from 'node:test'
import { fetchSlots } from '../src/services/slots.js'

const date = '2026-12-12'
const requestedFor = '2026-12-12T12:30:00-04:00'

test('consulta la fecha y conserva el valor de Express incluido el desfase', async (context) => {
  const body = { date, timeZone: 'America/La_Paz', slots: [{ requestedFor }] }
  const fetch = context.mock.method(globalThis, 'fetch', async () => Response.json(body))
  const signal = new AbortController().signal

  assert.deepEqual(await fetchSlots(date, signal), [requestedFor])
  assert.deepEqual(fetch.mock.calls[0].arguments, [
    'http://localhost:3000/api/slots?date=2026-12-12',
    { headers: { Accept: 'application/json' }, signal },
  ])

  body.slots = []
  assert.deepEqual(await fetchSlots(date, signal), [])
})

test('rechaza respuestas de otra fecha y horarios sin desfase o duplicados', async (context) => {
  const body = { date, timeZone: 'America/La_Paz', slots: [] }
  context.mock.method(globalThis, 'fetch', async () => Response.json(body))

  for (const slots of [
    [{ requestedFor: '2026-12-13T12:30:00-04:00' }],
    [{ requestedFor: '2026-12-12T12:30:00' }],
    [{ requestedFor }, { requestedFor }],
  ]) {
    body.slots = slots
    await assert.rejects(fetchSlots(date), /No se pudieron consultar los horarios/)
  }
})
