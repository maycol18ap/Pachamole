import assert from 'node:assert/strict'
import { test } from 'node:test'
import { fetchUniversities } from '../src/services/universities.js'

const udi = { universityId: 'udi', name: 'UDI' }

test('solicita los destinos a Express y acepta un catálogo vacío', async (context) => {
  const signal = new AbortController().signal
  const body = { universities: [udi] }
  const request = context.mock.method(globalThis, 'fetch', async () => Response.json(body))

  assert.deepEqual(await fetchUniversities(signal), body.universities)
  assert.deepEqual(request.mock.calls[0].arguments, [
    'http://localhost:3000/api/universities',
    { headers: { Accept: 'application/json' }, signal },
  ])

  body.universities = []
  assert.deepEqual(await fetchUniversities(signal), [])
})

test('rechaza slugs desconocidos, duplicados y filas sin nombre', async (context) => {
  const body = { universities: [] }
  context.mock.method(globalThis, 'fetch', async () => Response.json(body))

  for (const universities of [[{ ...udi, universityId: 'otra' }], [udi, udi], [{ universityId: 'udi' }]]) {
    body.universities = universities
    await assert.rejects(fetchUniversities(), /No se pudieron cargar las universidades/)
  }
})
