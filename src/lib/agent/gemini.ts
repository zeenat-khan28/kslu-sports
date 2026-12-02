import 'server-only'

/**
 * Minimal Gemini REST client with function calling.
 * Server-only: reads GEMINI_API_KEY, which must never reach the browser.
 */

export type GeminiPart = {
  text?: string
  functionCall?: { name: string; args?: Record<string, unknown> }
  functionResponse?: { name: string; response: Record<string, unknown> }
  // Thinking models attach signatures to parts; they are passed back untouched.
  thoughtSignature?: string
  thought?: boolean
}

export type GeminiContent = { role: 'user' | 'model'; parts: GeminiPart[] }

export type FunctionDeclaration = {
  name: string
  description: string
  parameters?: {
    type: 'object'
    properties: Record<string, unknown>
    required?: string[]
  }
}

export class GeminiError extends Error {
  constructor(message: string, public status: number) {
    super(message)
  }
}

const API_BASE = 'https://generativelanguage.googleapis.com/v1beta/models'

export function geminiConfigured() {
  return Boolean(process.env.GEMINI_API_KEY)
}

// Tried in order when GEMINI_MODEL is unset or its models fail. Pinned versions get
// retired (gemini-2.5-flash is closed to new keys), so a fast "lite" alias is the backstop.
const DEFAULT_MODELS = ['gemini-3.5-flash-lite', 'gemini-flash-lite-latest']
const TIMEOUT_MS = 25_000

function modelList(): string[] {
  const configured = (process.env.GEMINI_MODEL || '')
    .split(',')
    .map((m) => m.trim())
    .filter(Boolean)
  return [...new Set([...configured, ...DEFAULT_MODELS])]
}

// Remembers which model worked, so later requests skip retired ones.
let workingModel: string | null = null

export async function generate(opts: {
  system: string
  contents: GeminiContent[]
  tools: FunctionDeclaration[]
}): Promise<GeminiContent> {
  const models = modelList()
  if (workingModel && models.includes(workingModel)) {
    models.splice(models.indexOf(workingModel), 1)
    models.unshift(workingModel)
  }
  let lastError: GeminiError | null = null
  for (const model of models) {
    try {
      const result = await generateWith(model, opts)
      workingModel = model
      return result
    } catch (err) {
      // A missing/retired model (404) or one that does not answer (504) falls through.
      if (err instanceof GeminiError && (err.status === 404 || err.status === 504)) {
        console.warn(`Gemini model "${model}" unavailable, trying the next one.`)
        lastError = err
        continue
      }
      throw err
    }
  }
  if (lastError) console.warn(lastError.message)
  throw new GeminiError(
    `None of these Gemini models are available to your API key: ${models.join(', ')}. Set GEMINI_MODEL in .env.local.`,
    404,
  )
}

async function generateWith(
  model: string,
  opts: { system: string; contents: GeminiContent[]; tools: FunctionDeclaration[] },
): Promise<GeminiContent> {
  const key = process.env.GEMINI_API_KEY
  if (!key) throw new GeminiError('GEMINI_API_KEY is not set in .env.local.', 503)

  let res: Response
  try {
    res = await fetch(`${API_BASE}/${encodeURIComponent(model)}:generateContent`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'x-goog-api-key': key },
      body: JSON.stringify({
        systemInstruction: { parts: [{ text: opts.system }] },
        contents: opts.contents,
        tools: [{ functionDeclarations: opts.tools }],
        toolConfig: { functionCallingConfig: { mode: 'AUTO' } },
        generationConfig: { temperature: 0.2 },
      }),
      signal: AbortSignal.timeout(TIMEOUT_MS),
    })
  } catch (err) {
    if (err instanceof Error && (err.name === 'TimeoutError' || err.name === 'AbortError')) {
      throw new GeminiError(`Gemini model "${model}" did not answer in time.`, 504)
    }
    console.error('Gemini network error', err)
    throw new GeminiError('Could not reach Gemini. Check your internet connection and try again.', 502)
  }

  if (!res.ok) {
    const body = await res.text()
    if (res.status === 429) {
      throw new GeminiError('Gemini free-tier rate limit reached. Wait a minute and try again.', 429)
    }
    if ((res.status === 400 || res.status === 403) && /api key|API_KEY/i.test(body)) {
      throw new GeminiError('Gemini rejected the API key. Check GEMINI_API_KEY in .env.local.', 401)
    }
    if (res.status === 404) {
      throw new GeminiError(`Gemini model "${model}" was not found. Set GEMINI_MODEL in .env.local.`, 404)
    }
    console.error('Gemini error', res.status, body.slice(0, 800))
    throw new GeminiError(`Gemini request failed (${res.status}).`, 502)
  }

  const data = await res.json()
  const candidate = data?.candidates?.[0]
  const parts = candidate?.content?.parts as GeminiPart[] | undefined
  if (!parts?.length) {
    const reason = candidate?.finishReason || data?.promptFeedback?.blockReason
    return {
      role: 'model',
      parts: [{ text: `I could not produce an answer${reason ? ` (${reason})` : ''}. Please rephrase.` }],
    }
  }
  return { role: 'model', parts }
}
