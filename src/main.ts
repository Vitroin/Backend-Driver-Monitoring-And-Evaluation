import { swaggerSetup } from '@Core';
import { ConfigService } from '@nestjs/config';
import { NestFactory } from '@nestjs/core';
import { FastifyAdapter, NestFastifyApplication } from '@nestjs/platform-fastify';
import { AppModule } from './app.module.js';
import { ConfigNames } from './config';
import { SecureIoAdapter } from './core/websockets/secure-io.adapter';

async function bootstrap() {
  // Behind proxies every request comes from their address; the real one is in X-Forwarded-For. Only as many proxies
  // as really exist are believed, because anyone can send that header.
  let trustedProxies = 0;
  const adapter = new FastifyAdapter({ trustProxy: (_address: string, hop: number) => hop < trustedProxies });
  const app = await NestFactory.create<NestFastifyApplication>(AppModule, adapter);
  const config = app.get(ConfigService);
  trustedProxies = config.getOrThrow<number>(ConfigNames.APP_TRUSTED_PROXIES);
  // The web app may be on another domain. Only its own origin can call the API from a browser.
  app.enableCors({
    origin: new URL(config.getOrThrow<string>(ConfigNames.APP_CLIENT_URL)).origin,
    methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE'],
    maxAge: 7200,
  });
  app.useWebSocketAdapter(new SecureIoAdapter(app));
  swaggerSetup(app);

  await app.listen(config.getOrThrow<number>(ConfigNames.APP_PORT), '0.0.0.0');
}

bootstrap();
