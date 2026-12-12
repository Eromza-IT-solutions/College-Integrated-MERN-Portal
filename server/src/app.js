import express from 'express'
import helmet from 'helmet'
import cors from 'cors'
import cookieParser from 'cookie-parser'
import rateLimit from 'express-rate-limit'
import morgan from 'morgan'
import env from './config/env.js'
import { createSessionMiddleware, tabSessionTransport } from './config/session.js'
import './models/index.js' // register every model (some look up others by name)
import routes from './routes/index.js'
import { requestId } from './middleware/requestId.js'
import { originCheck } from './middleware/originCheck.js'
import { notFound } from './middleware/notFound.js'
import { errorHandler } from './middleware/errorHandler.js'
import { normalizeOrigin, originList } from './utils/origins.js'

const app = express()
const allowedOrigins = new Set(originList(env.clientOrigins))

app.disable('x-powered-by')
// Behind a hosting proxy (HTTPS is handled by the proxy) the real client IP and protocol come from its headers.
if (env.nodeEnv === 'production') app.set('trust proxy', 1)
app.use(requestId)
app.use(helmet())
// The frontend may be opened from localhost and from this machine's LAN address (phone testing).
// CORS only needs to allow the configured origins; the CSRF check in originCheck is the strict gate.
app.use(cors({
  origin: (origin, callback) => {
    if (!origin) return callback(null, true) // curl, server-to-server, same-origin GET
    callback(null, allowedOrigins.has(normalizeOrigin(origin)))
  },
  credentials: true,
}))
// rawBody: the webhook signature is checked over the exact bytes that arrived, so keep a copy of them.
app.use(express.json({ limit: '1mb', verify: (req, _res, buf) => { req.rawBody = buf } }))
app.use(express.urlencoded({ extended: true, limit: '1mb' }))
// Before cookie parsing and the session middleware: a browser tab may identify its own session with
// a header instead of the shared cookie, so several accounts can be signed in side by side
// (see config/session.js).
app.use(tabSessionTransport)
app.use(cookieParser())
app.use(createSessionMiddleware()) // adds req.session; see config/session.js
if (env.nodeEnv === 'development') app.use(morgan('dev'))
// Global API limit (see env.security.global*). Signed-in requests are keyed by the session's user, so one
// college network address shared by hundreds of students does not exhaust a single allowance.
const signedInUser = (req) => (typeof req.session?.userId === 'string' && req.session.userId) || null
app.use(
  rateLimit({
    windowMs: env.security.globalWindowMs,
    limit: (req) => (signedInUser(req) ? env.security.globalUserMax : env.security.globalIpMax),
    keyGenerator: (req) => (signedInUser(req) ? `user:${signedInUser(req)}` : `ip:${req.ip}`),
    standardHeaders: 'draft-7',
    legacyHeaders: false,
  }),
)

app.use('/api/v1', originCheck(), routes)

// The API does not serve the web app. Opening this address in a browser (common when someone tests
// from a phone and only the API port is reachable) used to show a bare JSON 404, which looks like a
// broken login page. Return a short page that points at the real frontend instead.
const escapeHtml = (value) => String(value).replace(/[&<>"']/g, (ch) => (
  { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[ch]
))
app.use((req, res, next) => {
  if (req.method !== 'GET' || req.path.startsWith('/api/') || !req.accepts('html')) return next()
  let clientPort = '5173'
  try { clientPort = new URL(env.clientOrigin).port || clientPort } catch { /* keep the default */ }
  const sameHost = `http://${req.hostname}:${clientPort}`
  res.status(404).type('html').send(`<!doctype html>
<html lang="en"><head><meta charset="utf-8"><title>API server</title></head>
<body>
<h1>This is the API server, not the web app</h1>
<p>The login page is served by the frontend (Vite), usually on port ${escapeHtml(clientPort)}.</p>
<p>Open <a href="${escapeHtml(sameHost)}">${escapeHtml(sameHost)}</a> on this device.</p>
<p>Configured frontend address: <a href="${escapeHtml(env.clientOrigin)}">${escapeHtml(env.clientOrigin)}</a></p>
</body></html>`)
})

app.use(notFound)
app.use(errorHandler)

export default app
