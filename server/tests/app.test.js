import request from 'supertest'
import app from '../src/app.js'
import env from '../src/config/env.js'

describe('app', () => {
  it('GET /api/v1/health returns ok', async () => {
    const res = await request(app).get('/api/v1/health')

    expect(res.status).toBe(200)
    expect(res.body.success).toBe(true)
    expect(res.body.data.status).toBe('ok')
    expect(['connected', 'disconnected']).toContain(res.body.data.database)
  })

  it('unknown route returns 404 in the standard error shape', async () => {
    const res = await request(app).get('/api/v1/nope')

    expect(res.status).toBe(404)
    expect(res.body.success).toBe(false)
    expect(res.body.error.code).toBe('NOT_FOUND')
    expect(res.body.meta.requestId).toBeTruthy()
  })

  it('a browser opening the API address is pointed at the web app', async () => {
    const res = await request(app).get('/login').set('Accept', 'text/html')

    expect(res.status).toBe(404)
    expect(res.headers['content-type']).toContain('text/html')
    expect(res.text).toContain('This is the API server')
    expect(res.text).toContain('5173')
  })

  it('CORS reflects the configured frontend origin and not a stranger', async () => {
    const allowed = await request(app).get('/api/v1/health').set('Origin', env.clientOrigin)
    expect(allowed.headers['access-control-allow-origin']).toBe(env.clientOrigin)

    const blocked = await request(app).get('/api/v1/health').set('Origin', 'https://evil.example')
    expect(blocked.headers['access-control-allow-origin']).toBeUndefined()
  })

  it('enquiry and enquiry-contact staff routes are mounted and need a login', async () => {
    for (const path of ['/api/v1/enquiries', '/api/v1/enquiry-contacts/manage']) {
      const res = await request(app).get(path)
      expect(res.status).toBe(401)
    }
    expect((await request(app).post('/api/v1/enquiry-contacts').send({})).status).toBe(401)
  })

  it('security headers are set', async () => {
    const res = await request(app).get('/api/v1/health')

    expect(res.headers['x-content-type-options']).toBeTruthy()
    expect(res.headers['x-powered-by']).toBeUndefined()
  })
})
