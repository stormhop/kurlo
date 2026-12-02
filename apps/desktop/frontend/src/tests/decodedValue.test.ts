import { describe, expect, it } from 'vitest';
import { decodeValue, jwtLifetime, relativeTime } from '../lib/decodedValue';

const part = (value: unknown) => Buffer.from(JSON.stringify(value)).toString('base64url');
const jwt = `${part({ alg: 'HS256', typ: 'JWT' })}.${part({ sub: 'u1', exp: 1_900_000_000 })}.c2ln`;

describe('decoded values', () => {
  it('finds a JWT in JSON strings and headers', () => {
    for (const text of [jwt, JSON.stringify(jwt), `Bearer ${jwt}`, `session=${jwt}; Path=/; HttpOnly`]) {
      expect(decodeValue(text), text).toMatchObject({ kind: 'jwt', payload: { sub: 'u1' } });
    }
    expect(decodeValue('eyJhbGciOi.broken.token')).toBeNull();
  });

  it('reads Unix time in seconds and milliseconds', () => {
    expect(decodeValue('1733140800')).toEqual({ kind: 'time', timestamp: 1_733_140_800_000, unit: 'seconds' });
    expect(decodeValue('"1733140800123"')).toEqual({ kind: 'time', timestamp: 1_733_140_800_123, unit: 'milliseconds' });
    for (const text of ['42', '9999999999', '0123456789', '-1733140800', '17331408001']) expect(decodeValue(text), text).toBeNull();
  });

  it('decodes readable Base64 and leaves ordinary text alone', () => {
    expect(decodeValue(Buffer.from('hello world').toString('base64'))).toEqual({ kind: 'base64', text: 'hello world' });
    expect(decodeValue(`Basic ${Buffer.from('user:pass').toString('base64')}`)).toEqual({ kind: 'base64', text: 'user:pass' });
    expect(decodeValue(Buffer.from('Привет, мир').toString('base64'))).toEqual({ kind: 'base64', text: 'Привет, мир' });
    expect(decodeValue(Buffer.from('{"a":1}').toString('base64'))).toEqual({ kind: 'base64', text: '{\n  "a": 1\n}' });
    for (const text of [
      'username', 'production', 'application/json', 'internationalization', 'keep-alive', 'transactionCompleted',
      'd41d8cd98f00b204e9800998ecf8427e', '550e8400-e29b-41d4-a716-446655440000', '/api/v1/customers/list', 'gzip', '{', '"key": 1733140800',
      Buffer.from([0, 1, 2, 3, 255, 254, 9, 8, 7]).toString('base64'),
    ]) expect(decodeValue(text), text).toBeNull();
  });

  it('describes token lifetime and relative time', () => {
    const now = 1_700_000_000_000;
    const seconds = now / 1000;
    expect(jwtLifetime({ exp: seconds - 7300 }, now)).toEqual({ state: 'invalid', label: 'Expired 2h ago' });
    expect(jwtLifetime({ exp: seconds + 45 * 60 }, now)).toEqual({ state: 'valid', label: 'Valid for 45m' });
    expect(jwtLifetime({ nbf: seconds + 300, exp: seconds + 900 }, now)).toEqual({ state: 'invalid', label: 'Valid in 5m' });
    expect(jwtLifetime({}, now)).toEqual({ state: 'none', label: 'No expiry' });
    expect(relativeTime(now - 3 * 86_400_000, now)).toBe('3d ago');
  });
});
