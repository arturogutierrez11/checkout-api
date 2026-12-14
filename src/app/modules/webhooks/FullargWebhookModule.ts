import { Module } from "@nestjs/common";
import {
  IOrderEventsRepository,
  ORDER_EVENTS_REPOSITORY,
} from "../../../core/adapters/repositories/orderEvents/IOrderEventsRepository";
import {
  IOrdersRepository,
  ORDERS_REPOSITORY,
} from "../../../core/adapters/repositories/orders/IOrdersRepository";
import {
  IOrderEmailSender,
  ORDER_EMAIL_SENDER,
} from "../../../core/adapters/services/orderEmail/IOrderEmailSender";
import {
  FULLARG_GATEWAY,
  IFullargGateway,
} from "../../../core/adapters/services/fullarg/IFullargGateway";
import { SyncFullargShipmentInteractor } from "../../../core/interactors/orders/SyncFullargShipmentInteractor";
import { SyncOpenFullargOrdersInteractor } from "../../../core/interactors/orders/SyncOpenFullargOrdersInteractor";
import { FullargSyncScheduler } from "../../services/fullarg/FullargSyncScheduler";
import { FullargGateway } from "../../services/fullarg/FullargGateway";
import { ProcessFullargWebhookInteractor } from "../../../core/interactors/webhooks/ProcessFullargWebhookInteractor";
import { FullargWebhookController } from "../../controllers/webhooks/FullargWebhookController";
import { FullargWebhookService } from "../../services/webhooks/FullargWebhookService";

@Module({
  controllers: [FullargWebhookController],
  providers: [
    { provide: FULLARG_GATEWAY, useClass: FullargGateway },
    {
      provide: SyncFullargShipmentInteractor,
      useFactory: (
        ordersRepository: IOrdersRepository,
        orderEventsRepository: IOrderEventsRepository,
        fullargGateway: IFullargGateway,
        orderEmailSender: IOrderEmailSender,
      ) =>
        new SyncFullargShipmentInteractor(
          ordersRepository,
          orderEventsRepository,
          fullargGateway,
          orderEmailSender,
        ),
      inject: [
        ORDERS_REPOSITORY,
        ORDER_EVENTS_REPOSITORY,
        FULLARG_GATEWAY,
        ORDER_EMAIL_SENDER,
      ],
    },
    {
      provide: ProcessFullargWebhookInteractor,
      useFactory: (
        ordersRepository: IOrdersRepository,
        orderEventsRepository: IOrderEventsRepository,
        syncFullargShipmentInteractor: SyncFullargShipmentInteractor,
      ) =>
        new ProcessFullargWebhookInteractor(
          ordersRepository,
          orderEventsRepository,
          syncFullargShipmentInteractor,
        ),
      inject: [
        ORDERS_REPOSITORY,
        ORDER_EVENTS_REPOSITORY,
        SyncFullargShipmentInteractor,
      ],
    },
    {
      provide: SyncOpenFullargOrdersInteractor,
      useFactory: (
        ordersRepository: IOrdersRepository,
        syncFullargShipmentInteractor: SyncFullargShipmentInteractor,
      ) =>
        new SyncOpenFullargOrdersInteractor(
          ordersRepository,
          syncFullargShipmentInteractor,
        ),
      inject: [ORDERS_REPOSITORY, SyncFullargShipmentInteractor],
    },
    FullargSyncScheduler,
    FullargWebhookService,
  ],
})
export class FullargWebhookModule {}
