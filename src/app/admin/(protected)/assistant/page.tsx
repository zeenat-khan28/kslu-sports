import { geminiConfigured } from '@/lib/agent/gemini'
import AssistantChat from './AssistantChat'

export const dynamic = 'force-dynamic'

export default function AssistantPage() {
  return (
    <div className="max-w-4xl mx-auto h-[calc(100vh-4rem)] flex flex-col">
      <div className="mb-4">
        <h1 className="text-2xl font-bold text-[var(--color-text)]">AI Assistant</h1>
        <p className="text-[var(--color-muted)] mt-1 text-sm">
          Ask about schedules and submissions, or tell it what to change. Every change waits for your Confirm.
        </p>
      </div>
      <AssistantChat configured={geminiConfigured()} />
    </div>
  )
}
