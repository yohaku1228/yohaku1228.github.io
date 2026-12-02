import test from 'node:test'
import assert from 'node:assert/strict'
import { weatherSummary, weatherResponse } from './weather.mjs'
test('morning/afternoon changes and low/high temperatures are explicit', () => {
  assert.deepEqual(weatherSummary({ daily: { time: ['2026-12-02'], temperature_2m_min: [-1.4], temperature_2m_max: [8.2], weather_code: [3] }, hourly: { time: ['2026-12-02T09:00', '2026-12-02T15:00'], weather_code: [0, 3] } }),
    { date: '2026-12-02', min: -1, max: 8, icon: 'sun', nextIcon: 'cloud', text: '晴れのち曇り' })
})
test('invalid positions do not fetch and forecast failures are not fake weather', async () => {
  const fetcher = async () => { throw Error('offline') }
  assert.equal((await weatherResponse(new Request('https://test/api/weather'), fetcher)).status, 400)
  assert.equal((await weatherResponse(new Request('https://test/api/weather?lat=400&lon=140'), fetcher)).status, 400)
  const failure = await weatherResponse(new Request('https://test/api/weather?lat=38.35&lon=140.37'), fetcher)
  assert.equal(failure.status, 503)
  assert.ok((await failure.json()).error)
})
