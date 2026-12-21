import { v } from 'convex/values'
import { mutation, query } from './_generated/server'
import { fail, identity, label, limit, token } from './access'

const details = { title: v.string(), slug: v.string(), updated: v.number() }
const content = {
  markdown: v.string(),
  format: v.union(v.literal('md'), v.literal('tex')),
  cover: v.optional(v.string()),
  coverY: v.optional(v.number()),
}

export const mine = query({
  args: {},
  returns: v.array(v.object({ ...details, source: v.string() })),
  handler: async (ctx) => {
    const owner = await identity(ctx)
    const list = await ctx.db
      .query('publications')
      .withIndex('by_owner_source', (q) => q.eq('owner', owner))
      .take(100)
    return list.map(({ title, slug, updated, source }) => ({ title, slug, updated, source }))
  },
})

// Deliberately the only anonymous read. Never return the source, owner, or private record IDs.
export const read = query({
  args: { slug: v.string() },
  returns: v.union(v.null(), v.object({ ...details, ...content })),
  handler: async (ctx, { slug }) => {
    if (!/^[a-f0-9]{64}$/.test(slug)) return null
    const publication = await ctx.db
      .query('publications')
      .withIndex('by_slug', (q) => q.eq('slug', slug))
      .unique()
    if (!publication) return null
    const body = await ctx.db.get('publishedBodies', publication.body)
    if (!body) return null
    const { title, updated } = publication
    const { markdown, format, cover, coverY } = body
    return { title, updated, slug, markdown, format, cover, coverY }
  },
})

export const publish = mutation({
  args: {
    source: v.string(),
    title: v.string(),
    ...content,
    // Older clients omit this field. New clients name the exact public
    // version they reviewed, or null when creating the first copy.
    previous: v.optional(v.union(v.null(), v.object({ slug: v.string(), updated: v.number() }))),
  },
  returns: v.string(),
  handler: async (ctx, { source, title: raw, markdown, format, cover, coverY, previous }) => {
    const owner = await identity(ctx)
    await limit(ctx, owner)
    const title = label(raw, 240)
    if (!/^[\w-]{1,100}$/.test(source)) fail('Choose a saved note.')
    if (markdown.length > 180000)
      fail('This note is too long to publish. Split it into shorter notes.')
    if (cover !== undefined && !/^[a-z0-9_-]{1,60}$/i.test(cover)) fail('Select a built-in cover.')
    const snapshot = {
      markdown,
      format,
      cover,
      coverY:
        coverY !== undefined && Number.isFinite(coverY)
          ? Math.max(0, Math.min(100, coverY))
          : undefined,
    }
    const existing = await ctx.db
      .query('publications')
      .withIndex('by_owner_source', (q) => q.eq('owner', owner).eq('source', source))
      .unique()
    if (
      previous !== undefined &&
      (previous?.slug !== existing?.slug || previous?.updated !== existing?.updated)
    )
      fail('The published page changed while you were reviewing. Open a fresh copy and try again.')
    const updated = Math.max(Date.now(), (existing?.updated ?? 0) + 1)
    if (existing) {
      await ctx.db.replace('publishedBodies', existing.body, snapshot)
      await ctx.db.patch('publications', existing._id, { title, updated })
      return existing.slug
    }
    const list = await ctx.db
      .query('publications')
      .withIndex('by_owner_source', (q) => q.eq('owner', owner))
      .take(100)
    if (list.length === 100) fail('You can have up to 100 published notes. Unpublish one first.')
    const body = await ctx.db.insert('publishedBodies', snapshot)
    const slug = token()
    await ctx.db.insert('publications', { title, updated, slug, owner, body, source })
    return slug
  },
})

export const revoke = mutation({
  args: { slug: v.string() },
  returns: v.null(),
  handler: async (ctx, { slug }) => {
    const owner = await identity(ctx)
    await limit(ctx, owner)
    const entry = await ctx.db
      .query('publications')
      .withIndex('by_slug', (q) => q.eq('slug', slug))
      .unique()
    if (!entry || entry.owner !== owner) fail('Publication unavailable.')
    await ctx.db.delete('publishedBodies', entry.body)
    await ctx.db.delete('publications', entry._id)
    return null
  },
})
