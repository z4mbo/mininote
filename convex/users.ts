import { internalMutation, query } from './_generated/server'
import { v } from 'convex/values'
import { getAuthUserId } from '@convex-dev/auth/server'
import { components } from './_generated/api'

export const createUser = internalMutation({
  args: { method: v.object({ name: v.literal('usernamePasskey'), profile: v.object({}) }) },
  returns: v.id('users'),
  handler: async (ctx) => ctx.db.insert('users', {}),
})

export const current = query({
  args: {},
  returns: v.union(v.null(), v.object({ id: v.id('users'), name: v.string() })),
  handler: async (ctx) => {
    const userId = await getAuthUserId(ctx)
    if (!userId) return null
    const name = await ctx.runQuery(components.authUsername.public.getUsername, { userId })
    return name ? { id: userId, name } : null
  },
})
