import { registerAs } from '@nestjs/config';

export default registerAs('app', () => ({
  port: Number(process.env.PORT),
  trustedProxies: Number(process.env.TRUSTED_PROXIES ?? 0),
  clientUrl: process.env.APP_CLIENT_URL,
  clientPort: Number(process.env.APP_CLIENT_PORT),
}));
