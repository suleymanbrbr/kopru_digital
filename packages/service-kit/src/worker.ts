import { connect, type NatsConnection } from 'nats';
import type { Logger } from 'pino';

import { canlilikDosyasiBaslat } from './canlilik.js';
import { createDb, type Database } from './db.js';
import type { BaseEnv } from './env.js';
import { createLogger } from './logger.js';
import { metrikler } from './metrikler.js';
import { ensureEventStream, startOutboxRelay } from './outbox.js';
import { installShutdownHandlers } from './shutdown.js';
import { yerTutucuUyarilariniYaz } from './uretim.js';

export interface WorkerContext {
  name: string;
  env: BaseEnv;
  log: Logger;
  db: Database | null;
  nats: NatsConnection | null;
}

export interface WorkerOptions {
  name: string;
  env: BaseEnv;
  /** Outbox tablosu (varsayilan `outbox`; semali: `ortak.outbox`). */
  outboxTable?: string;
  /** Servise ozel is/consumer baslatici; kapanista cagrilacak bir temizleyici dondurebilir. */
  setup?: (context: WorkerContext) => Promise<(() => Promise<void>) | undefined>;
  /** Kapanista (kaynaklar kapandiktan sonra) calisir; ornek: telemetry.shutdown */
  onClose?: () => Promise<void>;
}

/**
 * Worker sureci: servisle ayni imajdan, ayri bir surec olarak calisir (`node dist/worker.js`).
 * DB ve NATS ikisi de tanimliysa outbox relay'i baslatir. SIGTERM/SIGINT ile temiz kapanir.
 * Kapanis tamamlaninca process.exit cagrilir.
 */
export async function runWorker(options: WorkerOptions): Promise<{ stop(): Promise<void> }> {
  const { name, env } = options;
  const log = createLogger(`${name}-worker`, env);
  metrikler.yerTutucuKaydet(env.yerTutucular ?? []);
  yerTutucuUyarilariniYaz(log, env.yerTutucular);
  const db = env.DATABASE_URL
    ? createDb({ url: env.DATABASE_URL, max: env.DATABASE_POOL_MAX })
    : null;
  if (db) metrikler.dbHavuzuIzle('sistem', db.sql);
  const nats = env.NATS_URL
    ? await connect({ servers: env.NATS_URL, name: `${name}-worker` })
    : null;

  const cleanups: (() => Promise<void>)[] = [];

  if (db && nats) {
    await ensureEventStream(nats);
    const relay = startOutboxRelay({
      db,
      nats,
      logger: log,
      ...(options.outboxTable ? { table: options.outboxTable } : {}),
    });
    cleanups.push(() => relay.stop());
  } else {
    log.info('outbox relay devre dışı (DATABASE_URL ve NATS_URL gerekli)');
  }

  const cleanup = await options.setup?.({ name, env, log, db, nats });
  if (cleanup) cleanups.push(cleanup);

  // Docker HEALTHCHECK icin canlilik dosyasi (yalniz WORKER_SAGLIK_DOSYASI tanimliysa).
  if (env.WORKER_SAGLIK_DOSYASI) {
    const durdur = canlilikDosyasiBaslat(env.WORKER_SAGLIK_DOSYASI, () =>
      nats ? !nats.isClosed() : true,
    );
    cleanups.push(() => {
      durdur();
      return Promise.resolve();
    });
  }

  log.info('worker hazır');

  let stopping: Promise<void> | undefined;
  const stop = () => {
    stopping ??= (async () => {
      // Bir temizleyici hata verse bile kalanlar ve NATS/DB kapanisi atlanmaz.
      const hatalar: unknown[] = [];
      const guvenli = async (ad: string, run: () => Promise<unknown> | undefined) => {
        try {
          await run();
        } catch (err) {
          hatalar.push(err);
          log.error({ err, ad }, 'worker kapanışında hata');
        }
      };
      for (const run of cleanups.reverse()) await guvenli('temizleyici', run);
      await guvenli('nats', async () => {
        if (nats && !nats.isClosed()) await nats.drain();
      });
      await guvenli('db', () => db?.close());
      await guvenli('onClose', () => options.onClose?.());
      log.info('worker durduruldu');
      if (hatalar.length > 0) throw new Error('worker kapanışında hata oluştu');
    })();
    return stopping;
  };

  installShutdownHandlers(stop, log);
  return { stop };
}
