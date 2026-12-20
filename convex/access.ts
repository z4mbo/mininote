import { ConvexError } from 'convex/values'
import { getAuthUserId } from '@convex-dev/auth/server'
import { RateLimiter, MINUTE } from '@convex-dev/rate-limiter'
import { Presence } from '@convex-dev/presence'
import { ProsemirrorSync } from '@convex-dev/prosemirror-sync'
import { components } from './_generated/api'
import type { Id } from './_generated/dataModel'
import type { QueryCtx, MutationCtx } from './_generated/server'

const limits = new RateLimiter(components.rateLimiter, {
  change: { kind: 'token bucket', period: MINUTE, rate: 24, capacity: 16 },
  cursor: { kind: 'token bucket', period: MINUTE, rate: 480, capacity: 30 },
  edit: { kind: 'token bucket', period: MINUTE, rate: 900, capacity: 80 },
})
export const presence = new Presence<Id<'spaces'>, Id<'users'>>(components.presence)
export const documents = new ProsemirrorSync(components.prosemirrorSync)

export function fail(message: string): never {
  throw new ConvexError(message)
}
export function label(value: string, limit = 120) {
  const clean = value.replace(/[\u0000-\u001f\u007f\u202a-\u202e\u2066-\u2069]/g, ' ').trim()
  if (!clean || clean.length > limit) fail('Choose a name up to ' + limit + ' characters.')
  return clean
}
export function token() {
  return crypto.randomUUID().replaceAll('-', '') + crypto.randomUUID().replaceAll('-', '')
}
export async function identity(ctx: QueryCtx) {
  const id = await getAuthUserId(ctx)
  if (!id) fail('Sign in to continue.')
  return id
}
export async function limit(
  ctx: MutationCtx,
  user: Id<'users'>,
  kind: 'change' | 'cursor' | 'edit' = 'change',
) {
  const result = await limits.limit(ctx, kind, { key: user })
  if (!result.ok) fail('Please wait a moment before trying again.')
}
export function membership(ctx: QueryCtx, space: Id<'spaces'>, user: Id<'users'>) {
  return ctx.db
    .query('memberships')
    .withIndex('by_space_user', (q) => q.eq('space', space).eq('user', user))
    .unique()
}
export async function access(ctx: QueryCtx, id: Id<'spaces'>, ownerOnly = false) {
  const user = await identity(ctx)
  const space = await ctx.db.get('spaces', id)
  if (!space || (space.owner !== user && (ownerOnly || !(await membership(ctx, id, user)))))
    fail('This workspace is unavailable.')
  return { space, user }
}
export async function pageAccess(ctx: QueryCtx, id: string) {
  const pageId = ctx.db.normalizeId('pages', id)
  const page = pageId && (await ctx.db.get('pages', pageId))
  if (!page) fail('This page is unavailable.')
  return { ...(await access(ctx, page.space)), page }
}
