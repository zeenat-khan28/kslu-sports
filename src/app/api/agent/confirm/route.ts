import { revalidatePath } from 'next/cache'
import { requireAdmin } from '@/lib/agent/auth'
import { ProposalError, executeProposal } from '@/lib/agent/proposals'

export const dynamic = 'force-dynamic'

export async function POST(request: Request) {
  const admin = await requireAdmin()
  if (!admin) return Response.json({ error: 'Only active admins can confirm changes.' }, { status: 403 })

  let token: unknown
  try {
    token = (await request.json())?.token
  } catch {
    return Response.json({ error: 'Invalid request body.' }, { status: 400 })
  }

  try {
    const result = await executeProposal(token, admin)
    // Refresh pages that show the changed data.
    for (const path of ['/admin/venues', '/admin/windows', '/admin/announcements', '/admin/dashboard', '/venues', '/']) {
      revalidatePath(path)
    }
    return Response.json({ ok: true, message: result.message })
  } catch (err) {
    if (err instanceof ProposalError) return Response.json({ error: err.message }, { status: err.status })
    console.error('Agent confirm failed', err)
    return Response.json(
      { error: `Could not save the change: ${err instanceof Error ? err.message : 'unknown error'}` },
      { status: 500 },
    )
  }
}
