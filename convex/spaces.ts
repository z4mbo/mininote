import { v } from 'convex/values'
import { mutation, query, type MutationCtx, type QueryCtx } from './_generated/server'
import type { Id } from './_generated/dataModel'
import { components } from './_generated/api'
import { getAuthUserId } from '@convex-dev/auth/server'
import {
  access,
  documents,
  fail,
  identity,
  label,
  limit,
  membership,
  presence,
  token,
} from './access'
import { collection } from '../src/core/catalog'
import { initialDocument } from './document'

const spaceId = v.id('spaces'),
  userId = v.id('users'),
  pageId = v.id('pages')
const info = { id: spaceId, name: v.string(), owner: userId }
const pageSummary = v.object({
  id: pageId,
  title: v.string(),
  author: userId,
  cover: v.optional(v.string()),
})
function artwork(id?: string) {
  if (id && !collection.some((item) => item.id === id)) fail('Choose a built-in cover.')
  return id || undefined
}
const maxSpaces = 32,
  maxMembers = 24,
  maxPages = 100

function byUser(ctx: QueryCtx, user: Id<'users'>) {
  return ctx.db
    .query('memberships')
    .withIndex('by_user', (q) => q.eq('user', user))
    .take(maxSpaces)
}
function members(ctx: QueryCtx, space: Id<'spaces'>) {
  return ctx.db
    .query('memberships')
    .withIndex('by_space_user', (q) => q.eq('space', space))
    .take(maxMembers)
}
function pages(ctx: QueryCtx, space: Id<'spaces'>) {
  return ctx.db
    .query('pages')
    .withIndex('by_space', (q) => q.eq('space', space))
    .take(maxPages)
}
async function enroll(ctx: MutationCtx, space: Id<'spaces'>, user: Id<'users'>) {
  if ((await byUser(ctx, user)).length >= maxSpaces) fail('You already belong to 32 workspaces.')
  if ((await members(ctx, space)).length >= maxMembers) fail('This workspace is full.')
  await ctx.db.insert('memberships', { space, user })
}
async function addPage(
  ctx: MutationCtx,
  space: Id<'spaces'>,
  author: Id<'users'>,
  value: string,
  json?: string,
  cover?: string,
) {
  const list = await pages(ctx, space)
  if (list.length >= maxPages) fail('You can have up to 100 pages in a workspace.')
  const original = label(value)
  let title = original
  for (let n = 2; list.some((p) => p.title.toLowerCase() === title.toLowerCase()); n++)
    title = original.slice(0, 114) + ' ' + n
  const page = await ctx.db.insert('pages', { space, author, title, cover: artwork(cover) })
  await documents.create(ctx, page, initialDocument(json))
  return page
}

export const mine = query({
  args: {},
  returns: v.array(v.object(info)),
  handler: async (ctx) => {
    const user = await identity(ctx)
    const list = await byUser(ctx, user)
    const result = await Promise.all(list.map((row) => ctx.db.get('spaces', row.space)))
    return result.flatMap((s) => (s ? [{ id: s._id, name: s.name, owner: s.owner }] : []))
  },
})

export const view = query({
  args: { space: spaceId },
  returns: v.union(
    v.null(),
    v.object({
      ...info,
      invite: v.optional(v.string()),
      members: v.array(v.object({ id: userId, name: v.string() })),
      pages: v.array(pageSummary),
    }),
  ),
  handler: async (ctx, { space }) => {
    const user = await getAuthUserId(ctx)
    if (!user || !(await membership(ctx, space, user))) return null
    const s = await ctx.db.get('spaces', space)
    if (!s) return null
    const team = await members(ctx, space)
    const people = await Promise.all(
      team.map(async (m) => ({
        id: m.user,
        name:
          (await ctx.runQuery(components.authUsername.public.getUsername, { userId: m.user })) ??
          'Member',
      })),
    )
    const list = await pages(ctx, space)
    return {
      id: space,
      name: s.name,
      owner: s.owner,
      invite: s.owner === user ? s.invite : undefined,
      members: people,
      pages: list.map((p) => ({ id: p._id, title: p.title, author: p.author, cover: p.cover })),
    }
  },
})

export const create = mutation({
  args: {
    name: v.string(),
    firstTitle: v.optional(v.string()),
    initial: v.optional(v.string()),
    cover: v.optional(v.string()),
  },
  returns: spaceId,
  handler: async (ctx, { name, firstTitle, initial, cover }) => {
    const owner = await identity(ctx)
    await limit(ctx, owner)
    const space = await ctx.db.insert('spaces', { name: label(name, 64), owner })
    await enroll(ctx, space, owner)
    await addPage(ctx, space, owner, firstTitle ?? 'Untitled', initial, cover)
    return space
  },
})
export const setInvite = mutation({
  args: { space: spaceId, enabled: v.boolean() },
  returns: v.union(v.null(), v.string()),
  handler: async (ctx, { space, enabled }) => {
    const { user } = await access(ctx, space, true)
    await limit(ctx, user)
    const invite = enabled ? token() : undefined
    await ctx.db.patch('spaces', space, { invite })
    return invite ?? null
  },
})
export const join = mutation({
  args: { invite: v.string() },
  returns: spaceId,
  handler: async (ctx, { invite }) => {
    const user = await identity(ctx)
    await limit(ctx, user)
    if (!/^[a-f0-9]{64}$/.test(invite)) fail('This invitation is unavailable.')
    const space = await ctx.db
      .query('spaces')
      .withIndex('by_invite', (q) => q.eq('invite', invite))
      .unique()
    if (!space) fail('This invitation has been turned off. Ask the owner for a new one.')
    if (!(await membership(ctx, space._id, user))) await enroll(ctx, space._id, user)
    return space._id
  },
})
export const remove = mutation({
  args: { space: spaceId, member: userId },
  returns: v.null(),
  handler: async (ctx, { space, member }) => {
    const { user, space: s } = await access(ctx, space)
    await limit(ctx, user)
    if (member === s.owner || (user !== s.owner && user !== member))
      fail('Only the owner can remove members.')
    const row = await membership(ctx, space, member)
    if (row) {
      await ctx.db.delete('memberships', row._id)
      await presence.removeRoomUser(ctx, space, member)
      // A removed member must not be able to rejoin using a previous link.
      if (user === s.owner) await ctx.db.patch('spaces', space, { invite: undefined })
    }
    return null
  },
})
export const add = mutation({
  args: {
    space: spaceId,
    title: v.string(),
    initial: v.optional(v.string()),
    cover: v.optional(v.string()),
  },
  returns: pageId,
  handler: async (ctx, { space, title, initial, cover }) => {
    const { user } = await access(ctx, space)
    await limit(ctx, user)
    return addPage(ctx, space, user, title, initial, cover)
  },
})
export const setCover = mutation({
  args: { page: pageId, cover: v.optional(v.string()) },
  returns: v.null(),
  handler: async (ctx, { page, cover }) => {
    const row = await ctx.db.get('pages', page)
    if (!row) fail('This page is unavailable.')
    const { user } = await access(ctx, row.space)
    await limit(ctx, user)
    await ctx.db.patch('pages', page, { cover: artwork(cover) })
    return null
  },
})
export const rename = mutation({
  args: { page: pageId, title: v.string(), previous: v.string() },
  returns: v.null(),
  handler: async (ctx, { page, title: raw, previous }) => {
    const row = await ctx.db.get('pages', page)
    if (!row) fail('This page is unavailable.')
    const { user } = await access(ctx, row.space)
    await limit(ctx, user)
    if (row.title !== previous) fail('Someone already changed this title. Please try again.')
    const title = label(raw)
    const list = await pages(ctx, row.space)
    if (list.some((p) => p._id !== page && p.title.toLowerCase() === title.toLowerCase()))
      fail('That title is already in use.')
    await ctx.db.patch('pages', page, { title })
    return null
  },
})
async function removePage(ctx: MutationCtx, page: Id<'pages'>) {
  await ctx.db.delete('pages', page)
  await ctx.scheduler.runAfter(0, components.prosemirrorSync.lib.deleteDocument, { id: page })
}
export const discard = mutation({
  args: { page: pageId },
  returns: v.null(),
  handler: async (ctx, { page }) => {
    const row = await ctx.db.get('pages', page)
    if (!row) fail('This page is unavailable.')
    const { user, space } = await access(ctx, row.space)
    await limit(ctx, user)
    if (user !== space.owner && user !== row.author)
      fail('Only the owner or creator can delete this page.')
    await removePage(ctx, page)
    return null
  },
})
export const destroy = mutation({
  args: { space: spaceId },
  returns: v.null(),
  handler: async (ctx, { space }) => {
    const { user } = await access(ctx, space, true)
    await limit(ctx, user)
    for (const page of await pages(ctx, space)) await removePage(ctx, page._id)
    for (const m of await members(ctx, space)) await ctx.db.delete('memberships', m._id)
    await ctx.db.delete('spaces', space)
    await presence.removeRoom(ctx, space)
    return null
  },
})
