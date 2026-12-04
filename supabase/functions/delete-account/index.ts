import { withSupabase } from 'npm:@supabase/server@1'
import { deleteAccountData } from './deleteAccountData.mjs'

export default {
  fetch: withSupabase({ auth: 'user' }, async (request, ctx) => {
    if (request.method !== 'POST') return Response.json({ error: 'Method not allowed.' }, { status: 405 })

    const userId = ctx.userClaims?.id || ctx.jwtClaims?.sub
    const email = ctx.userClaims?.email
    if (!userId || !email) return Response.json({ error: 'Sign in again before deleting your account.' }, { status: 401 })

    const body = await request.json().catch(() => null)
    if (body?.confirmation !== `DELETE ${email}` || typeof body.password !== 'string' || !body.password) {
      return Response.json({ error: 'Enter your current password and confirm account deletion.' }, { status: 400 })
    }

    const { data, error: passwordError } = await ctx.supabase.auth.signInWithPassword({ email, password: body.password })
    if (passwordError || data?.user?.id !== userId) {
      return Response.json({ error: 'Current password is incorrect.' }, { status: 403 })
    }

    try {
      await deleteAccountData(ctx.supabaseAdmin, userId)
      return Response.json({ deleted: true })
    } catch (error) {
      console.error('Account deletion failed', error)
      return Response.json({ error: 'Account deletion could not be completed. Some saved images may already have been removed; please retry or contact support.' }, { status: 500 })
    }
  }),
}
