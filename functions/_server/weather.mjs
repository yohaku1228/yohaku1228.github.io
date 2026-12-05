const headers = { 'Access-Control-Allow-Origin': '*', 'Cache-Control': 'public, max-age=600' }
export function weatherKind(code) {
  if (!Number.isInteger(code) || code < 0 || code > 99) return { icon: 'cloud', text: '天気不明' }
  if (code === 0) return { icon: 'sun', text: '晴れ' }
  if (code <= 2) return { icon: 'cloud-sun', text: '晴れ時々曇り' }
  if (code === 3) return { icon: 'cloud', text: '曇り' }
  if ([45, 48].includes(code)) return { icon: 'fog', text: '霧' }
  if ([71, 73, 75, 77, 85, 86].includes(code)) return { icon: 'snow', text: '雪' }
  if (code >= 95) return { icon: 'storm', text: '雷雨' }
  return { icon: 'rain', text: '雨' }
}
export function weatherSummary(data) {
  const day = data.daily?.time?.[0], min = data.daily?.temperature_2m_min?.[0], max = data.daily?.temperature_2m_max?.[0]
  if (!day || !Number.isFinite(min) || !Number.isFinite(max)) throw Error('Forecast unavailable')
  const morning = data.hourly?.time?.findIndex(time => time === day + 'T09:00') ?? -1
  const afternoon = data.hourly?.time?.findIndex(time => time === day + 'T15:00') ?? -1
  const first = weatherKind(data.hourly?.weather_code?.[morning] ?? data.daily.weather_code[0])
  const last = weatherKind(data.hourly?.weather_code?.[afternoon] ?? data.daily.weather_code[0])
  return { date: day, min: Math.round(min), max: Math.round(max), icon: first.icon, nextIcon: last.icon !== first.icon ? last.icon : null,
    text: first.icon !== last.icon ? first.text + 'のち' + last.text : first.text }
}
async function get(url, ttl, fetcher) {
  const response = await fetcher(url, { signal: AbortSignal.timeout(8000), cf: { cacheTtl: ttl, cacheEverything: true } })
  if (!response.ok) throw Error('Upstream unavailable')
  return response
}
export async function weatherResponse(request, fetcher = fetch) {
  if (request.method === 'OPTIONS') return new Response(null, { status: 204, headers: { ...headers, 'Access-Control-Allow-Methods': 'GET, OPTIONS' } })
  if (request.method !== 'GET') return Response.json({ error: 'GETのみ利用できます。' }, { status: 405, headers })
  const url = new URL(request.url), lat = Number(url.searchParams.get('lat')), lon = Number(url.searchParams.get('lon'))
  if (!url.searchParams.has('lat') || !url.searchParams.has('lon') || !Number.isFinite(lat) || !Number.isFinite(lon) || Math.abs(lat) > 90 || Math.abs(lon) > 180) return Response.json({ error: '地域を設定してください。' }, { status: 400, headers })
  const latitude = Math.round(lat * 100) / 100, longitude = Math.round(lon * 100) / 100
  try {
    const forecast = await (await get(`https://api.open-meteo.com/v1/forecast?latitude=${latitude}&longitude=${longitude}&daily=weather_code,temperature_2m_min,temperature_2m_max&hourly=weather_code&forecast_days=1&timezone=Asia%2FTokyo`, 600, fetcher)).json()
    let place = '現在地付近'
    if (latitude >= 20 && latitude <= 46 && longitude >= 122 && longitude <= 154) {
      try {
        const address = await (await get(`https://mreversegeocoder.gsi.go.jp/reverse-geocoder/LonLatToAddress?lat=${latitude}&lon=${longitude}`, 86400, fetcher)).json()
        const code = String(address.results?.muniCd ?? '')
        if (/^\d{5}$/.test(code)) {
          const cities = await (await get('https://maps.gsi.go.jp/js/muni.js', 86400, fetcher)).text()
          const row = cities.split('\n').find(line => line.includes('"' + Number(code) + '"') || line.includes("'" + Number(code) + "'"))
          const value = row?.match(/=\s*['"]([^'"]+)['"]/)?.[1]?.split(',')
          if (value?.[3]) place = value[3].replace(/　/g, ' ')
        }
      } catch { /* Weather remains useful if the place-name service is unavailable. */ }
    }
    return Response.json({ ...weatherSummary(forecast), place, fetchedAt: new Date().toISOString() }, { headers })
  } catch { return Response.json({ error: '天気を取得できませんでした。時間をおいて再試行してください。' }, { status: 503, headers: { ...headers, 'Cache-Control': 'no-store' } }) }
}
