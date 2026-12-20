import { defineSchema, defineTable } from 'convex/server'
import { v } from 'convex/values'

// No table mirrors a personal vault. Only explicit copies and shared documents live here.
export default defineSchema({
  users: defineTable({}),
  publications: defineTable({
    owner: v.id('users'),
    source: v.string(),
    slug: v.string(),
    title: v.string(),
    updated: v.number(),
    body: v.id('publishedBodies'),
  })
    .index('by_owner_source', ['owner', 'source'])
    .index('by_slug', ['slug']),
  publishedBodies: defineTable({
    markdown: v.string(),
    format: v.union(v.literal('md'), v.literal('tex')),
    cover: v.optional(v.string()),
    coverY: v.optional(v.number()),
  }),
  spaces: defineTable({
    name: v.string(),
    owner: v.id('users'),
    invite: v.optional(v.string()),
    roomToken: v.optional(v.string()),
  }).index('by_invite', ['invite']),
  memberships: defineTable({ space: v.id('spaces'), user: v.id('users') })
    .index('by_space_user', ['space', 'user'])
    .index('by_user', ['user']),
  pages: defineTable({
    space: v.id('spaces'),
    title: v.string(),
    author: v.id('users'),
    cover: v.optional(v.string()),
  }).index('by_space', ['space']),
})
