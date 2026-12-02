import 'server-only'
import { createClient } from '@/lib/supabase/server'
import { createAdminClient } from '@/lib/supabase/admin'

export type AdminIdentity = {
  userId: string
  adminId: string
  email: string
  role: string
}

/**
 * Returns the signed-in admin, or null when the caller is not an active admin.
 * The session comes from the cookie-bound client; the admins lookup uses the
 * service-role client so it works regardless of RLS (same pattern as the admin pages).
 */
export async function requireAdmin(): Promise<AdminIdentity | null> {
  const supabase = await createClient()
  const {
    data: { user },
  } = await supabase.auth.getUser()
  if (!user) return null

  const db = createAdminClient()
  const { data: admin } = await db
    .from('admins')
    .select('id, email, role, is_active')
    .eq('auth_user_id', user.id)
    .maybeSingle()

  if (!admin || admin.is_active === false) return null
  return { userId: user.id, adminId: admin.id, email: admin.email ?? user.email ?? '', role: admin.role }
}
