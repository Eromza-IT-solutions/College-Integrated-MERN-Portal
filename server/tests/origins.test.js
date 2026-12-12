import { isSameOrigin, normalizeOrigin, originList } from '../src/utils/origins.js';

describe('origin helpers', () => {
  test('normalises case and trailing slashes', () => {
    expect(normalizeOrigin(' HTTP://Localhost:5173/ ')).toBe('http://localhost:5173');
    expect(normalizeOrigin(undefined)).toBe('');
  });

  test('accepts one origin or a comma-separated list', () => {
    expect(originList('http://localhost:5173')).toEqual(['http://localhost:5173']);
    expect(originList('http://localhost:5173, http://192.168.1.10:5173/'))
      .toEqual(['http://localhost:5173', 'http://192.168.1.10:5173']);
    expect(originList(['http://a.example', ''])).toEqual(['http://a.example']);
  });

  test("recognises the request's own origin from the Host header", () => {
    const req = {
      protocol: 'http',
      get: (name) => (name === 'host' ? '192.168.1.10:5173' : undefined),
    };
    expect(isSameOrigin(req, 'http://192.168.1.10:5173')).toBe(true);
    expect(isSameOrigin(req, 'http://192.168.1.10:5174')).toBe(false);
    expect(isSameOrigin({ protocol: 'http', get: () => undefined }, 'http://x')).toBe(false);
  });
});
