import fs from 'node:fs';
import path from 'node:path';
import compression from 'compression';
import cookieParser from 'cookie-parser';
import express from 'express';
import helmet from 'helmet';
import { env, REPO_ROOT } from './config/env.js';
import { errorHandler } from './middleware/index.js';
import api from './routes/index.js';
import { UPLOAD_DIR } from './services/storage.js';

/** Dashboards, event pages and payments must never reach a search index. */
const PRIVATE = /^\/(start|app|admin|event|screen|pay|demo\/|verify|reset|forgot)/;

/** Routes drawn entirely in the browser. */
const SPA = /^\/(start|app|admin|event|screen|pay|login|register|forgot|reset|verify|demo)(\/|$)/;

export function createApp() {
  const app = express();
  app.disable('x-powered-by');
  if (env.isProd) app.set('trust proxy', env.TRUST_PROXY);
  app.use(helmet({
    contentSecurityPolicy: {
      directives: {
        defaultSrc: ["'self'"], scriptSrc: ["'self'", "'wasm-unsafe-eval'"], styleSrc: ["'self'", "'unsafe-inline'"], fontSrc: ["'self'", 'data:'],
        imgSrc: ["'self'", 'data:', 'blob:', 'https://*.dzcdn.net', 'https://res.cloudinary.com'], connectSrc: ["'self'", 'ws:', 'wss:', 'blob:'],
        workerSrc: ["'self'", 'blob:'], mediaSrc: ["'self'", 'blob:'], objectSrc: ["'none'"], frameAncestors: ["'none'"], upgradeInsecureRequests: env.PUBLIC_APP_URL.startsWith('https') ? [] : null,
      },
    },
    strictTransportSecurity: env.PUBLIC_APP_URL.startsWith('https'),
    crossOriginOpenerPolicy: env.PUBLIC_APP_URL.startsWith('https') ? { policy: 'same-origin' } : false,
  }));
  // A public demo holds fictional data: keep it out of search engines.
  if (env.isProd && env.DEMO_MODE) app.use((_req, res, next) => { res.set('x-robots-tag', 'noindex, nofollow'); next(); });
  app.use(compression());
  app.use(cookieParser());
  app.use(express.json({ limit: '50kb', verify: (req, _res, buf) => { (req as express.Request).rawBody = buf; } }));
  app.use('/uploads', express.static(UPLOAD_DIR, { maxAge: '30d', immutable: true, setHeaders: (r) => r.setHeader('content-security-policy', "default-src 'none'") }));
  app.use('/api', (_req, res, next) => { res.set({ 'cache-control': 'no-store', 'x-robots-tag': 'noindex' }); next(); }, api);

  const dist = path.join(REPO_ROOT, 'client', 'dist');
  if (fs.existsSync(path.join(dist, 'index.html'))) {
    app.use((req, res, next) => { if (PRIVATE.test(req.path)) res.set('x-robots-tag', 'noindex, nofollow'); next(); });
    app.use('/assets', express.static(path.join(dist, 'assets'), { immutable: true, maxAge: '1y' }));
    app.use(express.static(dist, { extensions: ['html'], redirect: false }));
    app.get('/{*path}', (req, res) => {
      const page = path.join(dist, req.path, 'index.html');
      if (page.startsWith(dist) && fs.existsSync(page)) return void res.sendFile(page);
      if (!SPA.test(req.path)) res.status(404); // the app still renders its own "not found" page
      res.sendFile(path.join(dist, 'app.html'));
    });
  }
  app.use(errorHandler);
  return app;
}
