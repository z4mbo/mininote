import { defineApp } from 'convex/server'
import { v } from 'convex/values'
import auth from '@convex-dev/auth/convex.config.js'
import authPasskey from '@convex-dev/auth/components/passkey/convex.config.js'
import authUsername from '@convex-dev/auth/components/username/convex.config.js'
import prosemirrorSync from '@convex-dev/prosemirror-sync/convex.config.js'
import presence from '@convex-dev/presence/convex.config.js'
import rateLimiter from '@convex-dev/rate-limiter/convex.config.js'

const app = defineApp({ env: { SITE_URL: v.optional(v.string()), RP_ID: v.optional(v.string()) } })
app.use(auth)
app.use(authPasskey)
app.use(authUsername)
app.use(prosemirrorSync)
app.use(presence)
app.use(rateLimiter)
export default app
