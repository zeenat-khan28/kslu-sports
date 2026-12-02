import { requireAdmin } from '@/lib/agent/auth'
import { runAgent, type ChatMessage } from '@/lib/agent/agent'
import { GeminiError, geminiConfigured } from '@/lib/agent/gemini'

export const dynamic = 'force-dynamic'
export const maxDuration = 60

export async function POST(request: Request) {
  const admin = await requireAdmin()
  if (!admin) return Response.json({ error: 'Only active admins can use the assistant.' }, { status: 403 })

  if (!geminiConfigured()) {
    return Response.json(
      { error: 'The AI assistant is not set up yet. Add GEMINI_API_KEY to .env.local and restart the server.' },
      { status: 503 },
    )
  }

  let messages: ChatMessage[]
  try {
    const body = await request.json()
    messages = Array.isArray(body?.messages) ? body.messages : []
  } catch {
    return Response.json({ error: 'Invalid request body.' }, { status: 400 })
  }

  try {
    return Response.json(await runAgent(messages, admin))
  } catch (err) {
    if (err instanceof GeminiError) return Response.json({ error: err.message }, { status: err.status })
    console.error('Agent chat failed', err)
    return Response.json({ error: 'Something went wrong while answering. Please try again.' }, { status: 500 })
  }
}
