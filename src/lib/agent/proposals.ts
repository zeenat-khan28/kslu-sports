import 'server-only'
import { createHmac, randomUUID, timingSafeEqual } from 'crypto'
import { createAdminClient } from '@/lib/supabase/admin'
import type { AdminIdentity } from './auth'
import type { Change, ProposalDraft, ProposalKind } from './tools'

/**
 * Proposals are stateless signed tokens: the server signs exactly what will be
 * written, the browser only carries the token back. Tokens are bound to the admin,
 * expire after 15 minutes and are single-use (nonce recorded in audit_log).
 */

const TTL_MS = 15 * 60 * 1000

type SignedPayload = {
  v: 1
  nonce: string
  kind: ProposalKind
  title: string
  params: Record<string, unknown>
  adminId: string
  exp: number
  prompt: string
}

export type ProposalCard = {
  id: string
  kind: ProposalKind
  title: string
  changes: Change[]
  warnings: string[]
  token: string
}

function secret(): string {
  const s = process.env.AGENT_SIGNING_SECRET || process.env.SUPABASE_SERVICE_ROLE_KEY
  if (!s) throw new Error('No signing secret: set AGENT_SIGNING_SECRET or SUPABASE_SERVICE_ROLE_KEY.')
  return s
}

function hmac(data: string): string {
  return createHmac('sha256', secret()).update(data).digest('base64url')
}

export function signProposal(draft: ProposalDraft, admin: AdminIdentity, prompt: string): ProposalCard {
  const payload: SignedPayload = {
    v: 1,
    nonce: randomUUID(),
    kind: draft.kind,
    title: draft.title,
    params: draft.params,
    adminId: admin.adminId,
    exp: Date.now() + TTL_MS,
    prompt: prompt.slice(0, 500),
  }
  const body = Buffer.from(JSON.stringify(payload)).toString('base64url')
  return {
    id: payload.nonce,
    kind: draft.kind,
    title: draft.title,
    changes: draft.changes,
    warnings: draft.warnings,
    token: `${body}.${hmac(body)}`,
  }
}

export class ProposalError extends Error {
  constructor(message: string, public status = 400) {
    super(message)
  }
}

function verify(token: unknown, admin: AdminIdentity): SignedPayload {
  if (typeof token !== 'string' || token.length > 20_000) throw new ProposalError('Invalid confirmation token.')
  const [body, sig] = token.split('.')
  if (!body || !sig) throw new ProposalError('Invalid confirmation token.')
  const expected = Buffer.from(hmac(body))
  const given = Buffer.from(sig)
  if (expected.length !== given.length || !timingSafeEqual(expected, given)) {
    throw new ProposalError('This confirmation card has been tampered with or is invalid.', 403)
  }
  const payload = JSON.parse(Buffer.from(body, 'base64url').toString('utf8')) as SignedPayload
  if (payload.v !== 1) throw new ProposalError('Unsupported confirmation card.')
  if (payload.adminId !== admin.adminId) throw new ProposalError('This card was prepared for a different admin.', 403)
  if (Date.now() > payload.exp) throw new ProposalError('This card has expired (15 minutes). Ask the assistant again.', 410)
  return payload
}

function sameTimestamp(a: unknown, b: unknown): boolean {
  if (!a && !b) return true
  if (!a || !b) return false
  return Date.parse(String(a)) === Date.parse(String(b))
}

const CONFLICT =
  'This record was changed by someone else after the card was prepared. Ask the assistant again to see the latest values.'

export async function executeProposal(token: unknown, admin: AdminIdentity): Promise<{ message: string }> {
  const p = verify(token, admin)
  const db = createAdminClient()
  const action = `agent.${p.kind}`

  // Single use: the nonce is stored in the audit entry of the executed action.
  const { data: used, error: usedErr } = await db
    .from('audit_log')
    .select('id')
    .eq('action', action)
    .eq('after->>agent_nonce', p.nonce)
    .limit(1)
  if (usedErr) throw new Error(usedErr.message)
  if (used && used.length > 0) throw new ProposalError('This card was already confirmed.', 409)

  const params = p.params as Record<string, unknown>
  let entity = ''
  let entityId: string | null = null
  let collegeId: string | null = null
  let before: unknown = null
  let after: Record<string, unknown> = {}
  let message = ''

  switch (p.kind) {
    case 'schedule_event': {
      const eventId = String(params.sport_event_id)
      const { data: current, error } = await db.from('event_venues').select('*').eq('sport_event_id', eventId).maybeSingle()
      if (error) throw new Error(error.message)
      if (!sameTimestamp(current?.updated_at, params.expected_updated_at)) throw new ProposalError(CONFLICT, 409)
      const values = params.values as Record<string, unknown>
      const { data: saved, error: saveErr } = await db
        .from('event_venues')
        .upsert({ sport_event_id: eventId, ...values, updated_by: admin.adminId }, { onConflict: 'sport_event_id' })
        .select('*')
        .single()
      if (saveErr) throw new Error(saveErr.message)
      entity = 'event_venues'
      entityId = saved.id
      before = current
      after = saved
      message = `${String(params.event_name)} has been updated.`
      break
    }

    case 'update_portal_window': {
      const phase = String(params.phase)
      const { data: current, error } = await db.from('portal_windows').select('*').eq('phase', phase).maybeSingle()
      if (error) throw new Error(error.message)
      if (!sameTimestamp(current?.updated_at, params.expected_updated_at)) throw new ProposalError(CONFLICT, 409)
      const values = params.values as Record<string, unknown>
      const { data: saved, error: saveErr } = await db
        .from('portal_windows')
        .upsert({ phase, ...values, updated_by: admin.adminId }, { onConflict: 'phase' })
        .select('*')
        .single()
      if (saveErr) throw new Error(saveErr.message)
      entity = 'portal_windows'
      before = current
      after = saved
      message = `The ${phase} window has been updated.`
      break
    }

    case 'extend_college_deadline': {
      collegeId = String(params.college_id)
      const phase = String(params.phase)
      const { data: current, error } = await db
        .from('college_window_extensions')
        .select('*')
        .eq('college_id', collegeId)
        .eq('phase', phase)
      if (error) throw new Error(error.message)
      const values = { extended_until: params.extended_until, reason: params.reason, granted_by: admin.adminId }
      let saved: Record<string, unknown>
      if (current && current.length > 0) {
        // Update in place: the college pages read a single extension row per phase.
        const { data, error: upErr } = await db
          .from('college_window_extensions')
          .update(values)
          .eq('college_id', collegeId)
          .eq('phase', phase)
          .select('*')
        if (upErr) throw new Error(upErr.message)
        saved = data?.[0] ?? {}
      } else {
        const { data, error: insErr } = await db
          .from('college_window_extensions')
          .insert({ college_id: collegeId, phase, ...values })
          .select('*')
          .single()
        if (insErr) throw new Error(insErr.message)
        saved = data
      }
      entity = 'college_window_extensions'
      entityId = (saved.id as string) ?? null
      before = current
      after = saved
      message = `${String(params.college_name)} now has until the new ${phase} deadline.`
      break
    }

    case 'post_announcement': {
      const values = params.values as Record<string, unknown>
      const { data: saved, error } = await db
        .from('notifications')
        .insert({ ...values, created_by: admin.adminId })
        .select('*')
        .single()
      if (error) throw new Error(error.message)
      entity = 'notifications'
      entityId = saved.id
      collegeId = (values.college_id as string | null) ?? null
      after = saved
      message = 'The announcement has been published.'
      break
    }

    default:
      throw new ProposalError('Unknown action type.')
  }

  const { error: auditErr } = await db.from('audit_log').insert({
    actor_type: 'admin',
    actor_id: admin.adminId,
    college_id: collegeId,
    action,
    entity,
    entity_id: entityId,
    before,
    after: { ...after, agent_nonce: p.nonce },
    reason: `Via AI assistant (${admin.email}): "${p.prompt}"`,
  })
  if (auditErr) console.error('Agent audit log insert failed', auditErr)

  return { message }
}
