import { v, type Infer } from 'convex/values'
import { getAuthUserId } from '@convex-dev/auth/server'
import { query, mutation } from './_generated/server'
import { access, fail, limit, membership, pageAccess, presence } from './access'

const point = v.object({ page: v.id('pages'), anchor: v.number(), head: v.number() })
export const heartbeat = mutation({
  args: { space: v.id('spaces'), session: v.string() },
  returns: v.string(),
  handler: async (ctx, { space, session }) => {
    const { user, space: s } = await access(ctx, space)
    if (!/^[0-9a-f-]{36}$/.test(session)) fail('Invalid session.')
    await limit(ctx, user, 'cursor')
    const { roomToken, sessionToken } = await presence.heartbeat(
      ctx,
      space,
      user,
      space + ':' + user + ':' + session,
      12000,
    )
    if (s.roomToken !== roomToken) await ctx.db.patch('spaces', space, { roomToken })
    return sessionToken
  },
})
// A session token only permits disconnection of the tab which received it.
export const disconnect = mutation({
  args: { sessionToken: v.string() },
  returns: v.null(),
  handler: async (ctx, { sessionToken }) => presence.disconnect(ctx, sessionToken),
})
export const pointAt = mutation({
  args: point,
  returns: v.null(),
  handler: async (ctx, data) => {
    const { user, space } = await pageAccess(ctx, data.page)
    if (![data.anchor, data.head].every((v) => Number.isSafeInteger(v) && v >= 0 && v <= 300000))
      fail('Invalid selection.')
    await limit(ctx, user, 'cursor')
    await presence.updateRoomUser(ctx, space._id, user, data)
    return null
  },
})
export const active = query({
  args: { space: v.id('spaces') },
  returns: v.array(v.object({ id: v.id('users'), point: v.optional(point) })),
  handler: async (ctx, { space }) => {
    const user = await getAuthUserId(ctx)
    if (!user || !(await membership(ctx, space, user))) return []
    const s = await ctx.db.get('spaces', space)
    if (!s?.roomToken) return []
    const all = await presence.list(ctx, s.roomToken, 24)
    return all.flatMap((row) =>
      row.online ? [{ id: row.userId, point: row.data as Infer<typeof point> | undefined }] : [],
    )
  },
})
