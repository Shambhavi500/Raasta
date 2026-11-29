import assert from 'node:assert/strict'
import http from 'node:http'
import test from 'node:test'
import { createSafetyHttpHandler, createSafetyServerState } from './index.mjs'

async function withServer(fn) {
  const state = createSafetyServerState()
  const server = http.createServer(createSafetyHttpHandler(state))
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve))
  const { port } = server.address()
  try {
    await fn(`http://127.0.0.1:${port}`)
  } finally {
    await new Promise(resolve => server.close(resolve))
  }
}

test('health, viewport map query, area assessment, and emergency lookup', async () => {
  await withServer(async base => {
    const health = await (await fetch(`${base}/api/health`)).json()
    assert.equal(health.status, 'ok')
    assert.ok(health.segments > 100)
    assert.equal(health.crimeDatasetStatus, 'EXTERNAL_DATASET_REQUIRED')

    const mapData = await (await fetch(`${base}/api/safety/map?bbox=18.54,73.93,18.56,73.96&time=NIGHT`)).json()
    assert.ok(mapData.segments.length > 0)
    assert.ok(mapData.segments.every(s => s.assessment.timeBucket === 'NIGHT'))
    assert.equal(mapData.segments[0].assessment.factors.historicalCrime.status, 'UNAVAILABLE')

    const firstId = mapData.segments[0].id
    const areaDetail = await (await fetch(`${base}/api/safety/areas/${encodeURIComponent(firstId)}`)).json()
    assert.equal(areaDetail.segment.id, firstId)
    assert.ok(areaDetail.nearbyFacilities.length > 0)

    const emergency = await (await fetch(`${base}/api/safety/emergency?lat=18.5529&lon=73.9478&radiusM=3000`)).json()
    assert.ok(emergency.items.length > 0)
    assert.ok(emergency.emergencyContacts.some(c => c.number === '112'))
  })
})

test('community observation submission masks sensitive coordinates, detects duplicates, and supports moderation', async () => {
  await withServer(async base => {
    const submit1 = await fetch(`${base}/api/safety/reports`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        category: 'HARASSMENT_CONCERN',
        areaId: 'kharadi-gaon',
        approxLat: 18.548,
        approxLon: 73.945,
        hasPhotoAttachment: true,
        description: 'Poorly lit stop near bypass.',
      }),
    })
    assert.equal(submit1.status, 201)
    const body1 = await submit1.json()
    assert.equal(body1.report.approxLat, null)
    assert.equal(body1.report.hasPhotoAttachment, false)
    assert.equal(body1.report.locationMasked, true)
    assert.equal(body1.report.status, 'AWAITING_REVIEW')

    const submit2 = await fetch(`${base}/api/safety/reports`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        category: 'HARASSMENT_CONCERN',
        areaId: 'kharadi-gaon',
        description: 'Same concern reported again.',
      }),
    })
    assert.equal(submit2.status, 201)
    const body2 = await submit2.json()
    assert.equal(body2.report.status, 'CORROBORATION_REQUESTED')
    assert.equal(body2.duplicateOf, body1.report.id)

    const mod = await fetch(`${base}/api/safety/moderation/${body1.report.id}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ status: 'MODERATED', note: 'Verified by moderator' }),
    })
    assert.equal(mod.status, 200)
    const modBody = await mod.json()
    assert.equal(modBody.report.status, 'MODERATED')

    const aiRes = await fetch(`${base}/api/safety/ai/extract`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ text: 'Broken streetlight near Kharadi Gaon bus stop' }),
    })
    const aiBody = await aiRes.json()
    assert.equal(aiBody.category, 'POOR_LIGHTING')
    assert.equal(aiBody.coordinatesManufactured, false)
  })
})
