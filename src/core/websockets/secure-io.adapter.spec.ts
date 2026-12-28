import type { IncomingMessage } from 'node:http';
import { isSecure } from './secure-io.adapter';

describe('isSecure', () => {
  const request = (headers: Record<string, string>, encrypted?: boolean) =>
    ({ headers, socket: { encrypted } }) as unknown as IncomingMessage;

  it.each([
    ['TLS straight to the API', { host: 'sahi.app' }, true],
    ['TLS that ended at the proxy', { host: 'sahi.app', 'x-forwarded-proto': 'https' }, undefined],
    ['TLS at the first of two proxies', { host: 'sahi.app', 'x-forwarded-proto': 'https, http' }, undefined],
    ['this computer', { host: 'localhost:4200' }, undefined],
    ['this computer, through a proxy', { host: '127.0.0.1:8080', 'x-forwarded-proto': 'http' }, undefined],
    ['this computer, IPv6', { host: '[::1]:3000' }, undefined],
  ])('accepts %s', (_, headers, encrypted) => {
    expect(isSecure(request(headers as never, encrypted))).toBe(true);
  });

  it.each([
    ['no TLS', { host: 'sahi.app' }],
    ['no TLS to the proxy', { host: 'sahi.app', 'x-forwarded-proto': 'http' }],
    ['no TLS before the last proxy', { host: 'sahi.app', 'x-forwarded-proto': 'http, https' }],
    ['another computer on the network', { host: '192.168.1.5:3000' }],
    ['a name that only starts like this computer', { host: 'localhost.evil.com' }],
    ['no host', {}],
  ])('refuses %s', (_, headers) => {
    expect(isSecure(request(headers as never))).toBe(false);
  });
});
