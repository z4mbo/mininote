import { v } from 'convex/values'
import { Step, Transform } from '@tiptap/pm/transform'
import { mutation, query } from './_generated/server'
import { components } from './_generated/api'
import { documents, fail, limit, pageAccess } from './access'
import { schema, validateDocument } from './document'

const lib = components.prosemirrorSync.lib
const client = v.union(v.number(), v.string())
const delta = { steps: v.array(v.string()), clientIds: v.array(client) }
const input = { id: v.string(), version: v.number() }

export const getSnapshot = query({
  args: { id: v.string(), version: v.optional(v.number()) },
  returns: v.union(
    v.object({ content: v.null() }),
    v.object({ content: v.string(), version: v.number() }),
  ),
  handler: async (ctx, args) => {
    await pageAccess(ctx, args.id)
    return ctx.runQuery(lib.getSnapshot, args)
  },
})
export const latestVersion = query({
  args: { id: v.string() },
  returns: v.union(v.null(), v.number()),
  handler: async (ctx, args) => {
    await pageAccess(ctx, args.id)
    return ctx.runQuery(lib.latestVersion, args)
  },
})
export const getSteps = query({
  args: input,
  returns: v.object({ ...delta, version: v.number() }),
  handler: async (ctx, args) => {
    await pageAccess(ctx, args.id)
    return ctx.runQuery(lib.getSteps, args)
  },
})
export const submitSteps = mutation({
  args: { ...input, steps: v.array(v.string()), clientId: client },
  returns: v.union(
    v.object({ status: v.literal('synced') }),
    v.object({ status: v.literal('needs-rebase'), ...delta }),
  ),
  handler: async (ctx, args) => {
    const { id, version, steps, clientId } = args
    const { user } = await pageAccess(ctx, id)
    await limit(ctx, user, 'edit')
    if (
      !Number.isSafeInteger(version) ||
      version < 1 ||
      !steps.length ||
      steps.length > 1000 ||
      steps.reduce((n, s) => n + s.length, 0) > 215000 ||
      String(clientId).length > 128
    )
      fail('Invalid edit.')
    const current = await documents.getDoc(ctx, id, schema)
    if (version > current.version) fail('Refresh this page to continue editing.')
    if (version === current.version) {
      const tr = new Transform(current.doc)
      for (const json of steps) tr.step(Step.fromJSON(schema, JSON.parse(json)))
      const content = validateDocument(tr.doc)
      const result = await ctx.runMutation(lib.submitSteps, args)
      // Bound the replay window even during continuous typing.
      const last = await ctx.runQuery(lib.getSnapshot, { id })
      if (
        result.status === 'synced' &&
        last.content !== null &&
        version + steps.length - last.version >= 36
      )
        await ctx.runMutation(lib.submitSnapshot, {
          id,
          version: version + steps.length,
          content,
          pruneSnapshots: true,
        })
      return result
    }
    return ctx.runMutation(lib.submitSteps, args)
  },
})
// A browser may request compaction, but it may never overwrite the authoritative
// text with an arbitrary snapshot or advance the document version on its own.
export const submitSnapshot = mutation({
  args: { ...input, content: v.string() },
  returns: v.null(),
  handler: async (ctx, { id, version }) => {
    const { user } = await pageAccess(ctx, id)
    await limit(ctx, user, 'edit')
    const last = await ctx.runQuery(lib.getSnapshot, { id })
    if (last.content === null || last.version >= version) return null
    const current = await documents.getDoc(ctx, id, schema)
    if (current.version === version)
      await ctx.runMutation(lib.submitSnapshot, {
        id,
        version,
        content: validateDocument(current.doc),
        pruneSnapshots: true,
      })
    return null
  },
})
