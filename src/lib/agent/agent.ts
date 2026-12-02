import 'server-only'
import { createAdminClient } from '@/lib/supabase/admin'
import type { AdminIdentity } from './auth'
import { generate, type GeminiContent, type GeminiPart } from './gemini'
import { signProposal, type ProposalCard } from './proposals'
import { AgentContext, TOOL_DECLARATIONS, nowISTLabel, runTool, todayIST } from './tools'

export type ChatMessage = { role: 'user' | 'model'; text: string }

export type AgentReply = {
  reply: string
  proposals: ProposalCard[]
  toolsUsed: string[]
}

const MAX_STEPS = 6
const MAX_HISTORY = 20
const MAX_MESSAGE_CHARS = 4000

function systemPrompt(eventList: string): string {
  return `You are "KSLU Sports Desk", the AI assistant for the Sports Section admins of Karnataka State Law University (KSLU), Hubballi.
The portal manages intercollegiate sports events for about 136 affiliated law colleges: event schedules and venues, college participation confirmations (initial phase: Yes/No per event; detailed phase: player proformas), submission windows and announcements.

Current date and time: ${nowISTLabel()} (IST, Asia/Kolkata). Today is ${todayIST()}.

EVENTS (code: name):
${eventList}

HOW TO WORK
- Always use tools to get facts. Never invent colleges, dates, venues or numbers.
- Map loose wording to an event code yourself: "kabaddi girls" = KABADDI-W, "TT men" = TT-M, "chess (w)" = CHESS-W. If the sport has both Men and Women events and the admin did not say which, do NOT call any tool: ask "Men or Women (or both)?" first. If the sport has only one event (e.g. Cricket, Football, Throwball), use it.
- Only make cards for both genders when the admin says so ("both", "men and women"): then one proposal per event.
- Convert relative dates using today's date in IST: dates as YYYY-MM-DD, date-times as ISO 8601 with +05:30. If no time is given for a closing time or deadline, use 18:00 IST unless the admin says otherwise. "Extend by 2 days" means 2 days after the current closing time or extension: call get_portal_windows first.
- Only pass details the admin actually gave. Never invent a venue description, location, contact name, phone or remarks. If only a host college is named, pass host_college and leave venue empty (the system fills it in).
- If a tool returns an error, fix the input and retry, or ask the admin.
- Never substitute a different change the admin did not ask for (e.g. forcing a window open, picking your own date). If what they asked is not possible, explain why and ask what they want instead. If it returns several candidate colleges, ask which one they mean. Never guess.

CHANGES
- schedule_event, update_portal_window, extend_college_deadline and post_announcement only PREPARE a change. The admin sees a confirmation card and must click Confirm.
- NEVER say a change is done, saved, applied or published. Say you have prepared it and ask them to review the card and click Confirm.
- One request can need several cards (e.g. schedule two events and announce it). Call the tools for each.
- When drafting announcements, write formal, clear English suitable for a university notice. Include event name, dates and venue when relevant.

LIMITS
- You cannot delete anything, view or reveal player personal details (names, dates of birth, etc.), edit a college's submitted forms or send emails. If asked, say so politely and point to the right admin page.
- Stay on KSLU sports administration topics.

STYLE
- Be concise and friendly. Plain text, short "- " bullet lists when listing. Use **bold** only for key names or numbers. No tables, no headings.
- Reply in the same language the admin uses (English, Kannada or Hindi).`
}

/** Drop invalid entries, merge consecutive same-role messages and ensure history starts with the user. */
function normaliseHistory(messages: ChatMessage[]): GeminiContent[] {
  const clean = messages
    .filter((m) => (m.role === 'user' || m.role === 'model') && typeof m.text === 'string' && m.text.trim())
    .slice(-MAX_HISTORY)
    .map((m) => ({ role: m.role, text: m.text.slice(0, MAX_MESSAGE_CHARS) }))

  const merged: ChatMessage[] = []
  for (const m of clean) {
    const last = merged[merged.length - 1]
    if (last && last.role === m.role) last.text += `\n${m.text}`
    else merged.push({ ...m })
  }
  while (merged.length && merged[0].role !== 'user') merged.shift()
  return merged.map((m) => ({ role: m.role, parts: [{ text: m.text }] }))
}

export async function runAgent(messages: ChatMessage[], admin: AdminIdentity): Promise<AgentReply> {
  const contents = normaliseHistory(messages)
  if (!contents.length || contents[contents.length - 1].role !== 'user') {
    return { reply: 'Please type a question or instruction.', proposals: [], toolsUsed: [] }
  }
  const lastUserText = contents[contents.length - 1].parts[0].text ?? ''

  const ctx = new AgentContext(createAdminClient())
  const events = await ctx.events()
  const system = systemPrompt(events.map((e) => `${e.code}: ${e.name}`).join('\n'))

  const proposals: ProposalCard[] = []
  const toolsUsed: string[] = []

  for (let step = 0; step < MAX_STEPS; step++) {
    const response = await generate({ system, contents, tools: TOOL_DECLARATIONS })
    contents.push(response)

    const calls = response.parts.filter((p) => p.functionCall)
    if (calls.length === 0) {
      const text = response.parts
        .filter((p) => p.text && !p.thought)
        .map((p) => p.text)
        .join('')
        .trim()
      return {
        reply: text || (proposals.length ? 'Please review the card(s) below and click Confirm.' : 'Done.'),
        proposals,
        toolsUsed,
      }
    }

    const responses: GeminiPart[] = []
    for (const part of calls) {
      const { name, args } = part.functionCall!
      toolsUsed.push(name)
      const outcome = await runTool(ctx, name, args)
      if (outcome.proposal) proposals.push(signProposal(outcome.proposal, admin, lastUserText))
      responses.push({ functionResponse: { name, response: outcome.result } })
    }
    contents.push({ role: 'user', parts: responses })
  }

  return {
    reply: proposals.length
      ? 'I prepared the card(s) below. Please review them and click Confirm.'
      : 'That needed too many steps. Could you make the request a little more specific?',
    proposals,
    toolsUsed,
  }
}
