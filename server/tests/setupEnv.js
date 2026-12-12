process.env.MONGODB_URI ||= 'mongodb://127.0.0.1:27017/college-portal-test'
process.env.SESSION_SECRET ||= 'test-session-secret'
process.env.LOGIN_ID_HASH_SECRET ||= 'test-login-id-hash-secret-long-enough'
// Tests must never reach a real mail server, whatever the developer's .env says (dotenv does not override
// variables that are already set). Tests that need SMTP plug in a fake with setEmailTransportForTests().
for (const k of ['SMTP_HOST', 'SMTP_USER', 'SMTP_PASS', 'EMAIL_FROM']) process.env[k] = ''
// Most tests write uploads to a temporary folder; tests of the shared (GridFS) storage switch this on themselves.
process.env.DOCUMENT_STORAGE = 'local'
