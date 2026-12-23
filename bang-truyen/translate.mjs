// Dịch bằng Google Cloud Translation (bản Basic). Trả về các đoạn đã dịch theo đúng thứ tự.
const CODES = { zh: 'zh-CN' }
export function googleTranslate(key) {
  return async (texts, from, to) => {
    const res = await fetch('https://translation.googleapis.com/language/translate/v2', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'X-goog-api-key': key },
      body: JSON.stringify({ q: texts, target: CODES[to] ?? to, ...from !== 'other' && { source: CODES[from] ?? from }, format: 'text' }),
      signal: AbortSignal.timeout(15_000)
    })
    const data = await res.json().catch(() => ({}))
    if (!res.ok) throw Error(`Google từ chối dịch (${res.status}): ${data.error?.message ?? 'không rõ lý do'}`)
    return data.data.translations.map(t => t.translatedText)
  }
}
