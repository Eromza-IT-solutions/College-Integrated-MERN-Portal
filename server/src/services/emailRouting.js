// Decides, for ONE recipient address, how an email is delivered. This is the only place that knows the rule:
//
//   demo   -> NEVER sent through SMTP. The message (with its link) is printed in the server console, so a
//             developer can copy the verification / reset link. Not printed when NODE_ENV=production.
//   real   -> sent through SMTP only. Links are never printed.
//
// An address is a DEMO address when:
//   1. its domain is (or is a subdomain of) one of DEMO_EMAIL_DOMAINS. Default "demo.example", the domain
//      every demo seed script uses (scripts/seed-demo-data.js, seed-dummy-data.js, seed-demo-*.js); or
//   2. it is listed in DEMO_EMAIL_ADDRESSES; or
//   3. its domain is reserved and can never receive mail (RFC 2606 / RFC 6761): *.example, *.test,
//      *.invalid, *.localhost, example.com, example.net, example.org. Sending there would only bounce.
// The local part (before the @) is never looked at, so "demo.user@gmail.com" is a REAL address.
import env from '../config/env.js';

export const EMAIL_ROUTE = Object.freeze({ DEMO: 'demo', REAL: 'real' });

const RESERVED_TLDS = ['example', 'test', 'invalid', 'localhost'];
const RESERVED_DOMAINS = ['example.com', 'example.net', 'example.org'];

const domainOf = (email) => {
  const at = email.lastIndexOf('@');
  return at === -1 ? '' : email.slice(at + 1);
};
const isSameOrSubdomain = (domain, parent) => domain === parent || domain.endsWith(`.${parent}`);

export function isDemoEmail(email) {
  const address = String(email || '').trim().toLowerCase();
  const domain = domainOf(address);
  if (!domain) return false;
  if (env.demoEmail.addresses.includes(address)) return true;
  if (env.demoEmail.domains.some((d) => isSameOrSubdomain(domain, d))) return true;
  if (RESERVED_DOMAINS.some((d) => isSameOrSubdomain(domain, d))) return true;
  return RESERVED_TLDS.includes(domain.split('.').pop());
}

export function emailRouteFor(email) {
  return isDemoEmail(email) ? EMAIL_ROUTE.DEMO : EMAIL_ROUTE.REAL;
}
