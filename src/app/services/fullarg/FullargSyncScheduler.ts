import {
  Injectable,
  Logger,
  OnApplicationBootstrap,
  OnModuleDestroy,
} from "@nestjs/common";
import { SyncOpenFullargOrdersInteractor } from "../../../core/interactors/orders/SyncOpenFullargOrdersInteractor";
import { env } from "../../../config/env";

/** Primera corrida un minuto después de arrancar, para no sumar carga al inicio. */
const FIRST_RUN_DELAY_MS = 60 * 1000;

/**
 * Sincroniza solas las órdenes abiertas con Fullarg cada
 * FULLARG_SYNC_INTERVAL_MINUTES (15 por defecto; 0 lo apaga). Sin
 * dependencias extra: un temporizador del proceso, que corre una vez por
 * instancia de la API.
 */
@Injectable()
export class FullargSyncScheduler
  implements OnApplicationBootstrap, OnModuleDestroy
{
  private readonly logger = new Logger(FullargSyncScheduler.name);
  private firstRun: NodeJS.Timeout | null = null;
  private interval: NodeJS.Timeout | null = null;
  private running = false;

  constructor(
    private readonly syncOpenFullargOrdersInteractor: SyncOpenFullargOrdersInteractor,
  ) {}

  onApplicationBootstrap(): void {
    const minutes = env.fullargSyncIntervalMinutes;

    if (!env.fullargApiKey || !Number.isFinite(minutes) || minutes <= 0) {
      this.logger.log("Sincronización automática con Fullarg apagada.");
      return;
    }

    this.firstRun = setTimeout(() => void this.run(), FIRST_RUN_DELAY_MS);
    this.interval = setInterval(() => void this.run(), minutes * 60 * 1000);
    this.logger.log(
      `Sincronización automática con Fullarg cada ${minutes} minutos.`,
    );
  }

  onModuleDestroy(): void {
    if (this.firstRun) clearTimeout(this.firstRun);
    if (this.interval) clearInterval(this.interval);
  }

  /** Si la corrida anterior sigue en curso, no se superponen. */
  async run(): Promise<void> {
    if (this.running) {
      return;
    }

    this.running = true;

    try {
      const result = await this.syncOpenFullargOrdersInteractor.execute();

      if (result.checked > 0) {
        this.logger.log(
          `Sincronización con Fullarg: ${result.checked} revisadas, ${result.advanced} con estado nuevo, ${result.failed} con error.`,
        );
      }
    } catch (err) {
      this.logger.warn(
        `Sincronización con Fullarg falló: ${err instanceof Error ? err.message : String(err)}`,
      );
    } finally {
      this.running = false;
    }
  }
}
