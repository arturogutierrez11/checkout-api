import { Module } from "@nestjs/common";
import {
  IInventoryMovementsRepository,
  INVENTORY_MOVEMENTS_REPOSITORY,
} from "../../../core/adapters/repositories/inventoryMovements/IInventoryMovementsRepository";
import {
  IOrderEventsRepository,
  ORDER_EVENTS_REPOSITORY,
} from "../../../core/adapters/repositories/orderEvents/IOrderEventsRepository";
import {
  IOrdersRepository,
  ORDERS_REPOSITORY,
} from "../../../core/adapters/repositories/orders/IOrdersRepository";
import {
  IProductStockRepository,
  PRODUCT_STOCK_REPOSITORY,
} from "../../../core/adapters/repositories/productStock/IProductStockRepository";
import {
  IProductsRepository,
  PRODUCTS_REPOSITORY,
} from "../../../core/adapters/repositories/products/IProductsRepository";
import {
  IWarehousesRepository,
  WAREHOUSES_REPOSITORY,
} from "../../../core/adapters/repositories/warehouses/IWarehousesRepository";
import {
  IMercadoPagoGateway,
  MERCADO_PAGO_GATEWAY,
} from "../../../core/adapters/services/mercadoPago/IMercadoPagoGateway";
import {
  IMetaConversionsGateway,
  META_CONVERSIONS_GATEWAY,
} from "../../../core/adapters/services/metaConversions/IMetaConversionsGateway";
import {
  IOrderEmailSender,
  ORDER_EMAIL_SENDER,
} from "../../../core/adapters/services/orderEmail/IOrderEmailSender";
import {
  IZipnovaGateway,
  ZIPNOVA_GATEWAY,
} from "../../../core/adapters/services/zipnova/IZipnovaGateway";
import {
  FULLARG_GATEWAY,
  IFullargGateway,
} from "../../../core/adapters/services/fullarg/IFullargGateway";
import { ReleaseOrderStockInteractor } from "../../../core/interactors/inventory/ReleaseOrderStockInteractor";
import { ApplyMercadoPagoPaymentToOrderInteractor } from "../../../core/interactors/orders/ApplyMercadoPagoPaymentToOrderInteractor";
import { NotifyOrderApprovedInteractor } from "../../../core/interactors/orders/NotifyOrderApprovedInteractor";
import { ConfirmBankTransferInteractor } from "../../../core/interactors/orders/ConfirmBankTransferInteractor";
import { AssignOrderDispatcherInteractor } from "../../../core/interactors/orders/AssignOrderDispatcherInteractor";
import { CancelOrderInteractor } from "../../../core/interactors/orders/CancelOrderInteractor";
import { CreateManualOrderInteractor } from "../../../core/interactors/orders/CreateManualOrderInteractor";
import { CreateOrderInteractor } from "../../../core/interactors/orders/CreateOrderInteractor";
import { DownloadShippingLabelInteractor } from "../../../core/interactors/orders/DownloadShippingLabelInteractor";
import { GenerateShippingLabelInteractor } from "../../../core/interactors/orders/GenerateShippingLabelInteractor";
import { GetOrderInteractor } from "../../../core/interactors/orders/GetOrderInteractor";
import { ListOrdersInteractor } from "../../../core/interactors/orders/ListOrdersInteractor";
import { MarkOrderShippedInteractor } from "../../../core/interactors/orders/MarkOrderShippedInteractor";
import { ReserveOrderStockInteractor } from "../../../core/interactors/orders/ReserveOrderStockInteractor";
import { AssignOrderWarehouseInteractor } from "../../../core/interactors/orders/AssignOrderWarehouseInteractor";
import { ResetShippingLabelInteractor } from "../../../core/interactors/orders/ResetShippingLabelInteractor";
import { ResyncOrderInteractor } from "../../../core/interactors/orders/ResyncOrderInteractor";
import { ReturnOrderInteractor } from "../../../core/interactors/orders/ReturnOrderInteractor";
import { SetInvoiceStatusInteractor } from "../../../core/interactors/orders/SetInvoiceStatusInteractor";
import { SetShippingStatusInteractor } from "../../../core/interactors/orders/SetShippingStatusInteractor";
import { SendOrderToFullargInteractor } from "../../../core/interactors/orders/SendOrderToFullargInteractor";
import { ResendShippedEmailInteractor } from "../../../core/interactors/orders/ResendShippedEmailInteractor";
import { SyncFullargShipmentInteractor } from "../../../core/interactors/orders/SyncFullargShipmentInteractor";
import { OrdersController } from "../../controllers/orders/OrdersController";
import { CheckoutInternalGuard } from "../../services/checkoutInternalAuth/guards/CheckoutInternalGuard";
import { OrdersService } from "../../services/orders/OrdersService";
import { ZipnovaGateway } from "../../services/zipnova/ZipnovaGateway";
import { FullargGateway } from "../../services/fullarg/FullargGateway";
import { env } from "../../../config/env";

@Module({
  controllers: [OrdersController],
  providers: [
    {
      provide: ReleaseOrderStockInteractor,
      useFactory: (
        inventoryMovementsRepository: IInventoryMovementsRepository,
        productStockRepository: IProductStockRepository,
      ) =>
        new ReleaseOrderStockInteractor(
          inventoryMovementsRepository,
          productStockRepository,
        ),
      inject: [INVENTORY_MOVEMENTS_REPOSITORY, PRODUCT_STOCK_REPOSITORY],
    },
    {
      provide: ReserveOrderStockInteractor,
      useFactory: (
        productsRepository: IProductsRepository,
        productStockRepository: IProductStockRepository,
        warehousesRepository: IWarehousesRepository,
        inventoryMovementsRepository: IInventoryMovementsRepository,
      ) =>
        new ReserveOrderStockInteractor(
          productsRepository,
          productStockRepository,
          warehousesRepository,
          inventoryMovementsRepository,
        ),
      inject: [
        PRODUCTS_REPOSITORY,
        PRODUCT_STOCK_REPOSITORY,
        WAREHOUSES_REPOSITORY,
        INVENTORY_MOVEMENTS_REPOSITORY,
      ],
    },
    {
      provide: NotifyOrderApprovedInteractor,
      useFactory: (
        ordersRepository: IOrdersRepository,
        orderEventsRepository: IOrderEventsRepository,
        orderEmailSender: IOrderEmailSender,
        metaConversionsGateway: IMetaConversionsGateway,
      ) =>
        new NotifyOrderApprovedInteractor(
          ordersRepository,
          orderEventsRepository,
          orderEmailSender,
          metaConversionsGateway,
        ),
      inject: [
        ORDERS_REPOSITORY,
        ORDER_EVENTS_REPOSITORY,
        ORDER_EMAIL_SENDER,
        META_CONVERSIONS_GATEWAY,
      ],
    },
    {
      provide: ApplyMercadoPagoPaymentToOrderInteractor,
      useFactory: (
        ordersRepository: IOrdersRepository,
        orderEventsRepository: IOrderEventsRepository,
        releaseOrderStockInteractor: ReleaseOrderStockInteractor,
        notifyOrderApprovedInteractor: NotifyOrderApprovedInteractor,
      ) =>
        new ApplyMercadoPagoPaymentToOrderInteractor(
          ordersRepository,
          orderEventsRepository,
          releaseOrderStockInteractor,
          notifyOrderApprovedInteractor,
        ),
      inject: [
        ORDERS_REPOSITORY,
        ORDER_EVENTS_REPOSITORY,
        ReleaseOrderStockInteractor,
        NotifyOrderApprovedInteractor,
      ],
    },
    {
      provide: CreateOrderInteractor,
      useFactory: (
        productsRepository: IProductsRepository,
        productStockRepository: IProductStockRepository,
        ordersRepository: IOrdersRepository,
        orderEventsRepository: IOrderEventsRepository,
        mercadoPagoGateway: IMercadoPagoGateway,
        orderEmailSender: IOrderEmailSender,
      ) =>
        new CreateOrderInteractor(
          productsRepository,
          productStockRepository,
          ordersRepository,
          orderEventsRepository,
          mercadoPagoGateway,
          orderEmailSender,
        ),
      inject: [
        PRODUCTS_REPOSITORY,
        PRODUCT_STOCK_REPOSITORY,
        ORDERS_REPOSITORY,
        ORDER_EVENTS_REPOSITORY,
        MERCADO_PAGO_GATEWAY,
        ORDER_EMAIL_SENDER,
      ],
    },
    {
      provide: CreateManualOrderInteractor,
      useFactory: (
        productsRepository: IProductsRepository,
        productStockRepository: IProductStockRepository,
        ordersRepository: IOrdersRepository,
        orderEventsRepository: IOrderEventsRepository,
        orderEmailSender: IOrderEmailSender,
      ) =>
        new CreateManualOrderInteractor(
          productsRepository,
          productStockRepository,
          ordersRepository,
          orderEventsRepository,
          orderEmailSender,
        ),
      inject: [
        PRODUCTS_REPOSITORY,
        PRODUCT_STOCK_REPOSITORY,
        ORDERS_REPOSITORY,
        ORDER_EVENTS_REPOSITORY,
        ORDER_EMAIL_SENDER,
      ],
    },
    {
      provide: GetOrderInteractor,
      useFactory: (repository: IOrdersRepository) =>
        new GetOrderInteractor(repository),
      inject: [ORDERS_REPOSITORY],
    },
    {
      provide: ListOrdersInteractor,
      useFactory: (repository: IOrdersRepository) =>
        new ListOrdersInteractor(repository),
      inject: [ORDERS_REPOSITORY],
    },
    {
      provide: CancelOrderInteractor,
      useFactory: (
        ordersRepository: IOrdersRepository,
        releaseOrderStockInteractor: ReleaseOrderStockInteractor,
        orderEventsRepository: IOrderEventsRepository,
      ) =>
        new CancelOrderInteractor(
          ordersRepository,
          releaseOrderStockInteractor,
          orderEventsRepository,
        ),
      inject: [
        ORDERS_REPOSITORY,
        ReleaseOrderStockInteractor,
        ORDER_EVENTS_REPOSITORY,
      ],
    },
    {
      provide: ConfirmBankTransferInteractor,
      useFactory: (
        ordersRepository: IOrdersRepository,
        orderEventsRepository: IOrderEventsRepository,
        notifyOrderApprovedInteractor: NotifyOrderApprovedInteractor,
      ) =>
        new ConfirmBankTransferInteractor(
          ordersRepository,
          orderEventsRepository,
          notifyOrderApprovedInteractor,
        ),
      inject: [
        ORDERS_REPOSITORY,
        ORDER_EVENTS_REPOSITORY,
        NotifyOrderApprovedInteractor,
      ],
    },
    {
      provide: MarkOrderShippedInteractor,
      useFactory: (
        ordersRepository: IOrdersRepository,
        reserveOrderStockInteractor: ReserveOrderStockInteractor,
        orderEventsRepository: IOrderEventsRepository,
        orderEmailSender: IOrderEmailSender,
      ) =>
        new MarkOrderShippedInteractor(
          ordersRepository,
          reserveOrderStockInteractor,
          orderEventsRepository,
          orderEmailSender,
        ),
      inject: [
        ORDERS_REPOSITORY,
        ReserveOrderStockInteractor,
        ORDER_EVENTS_REPOSITORY,
        ORDER_EMAIL_SENDER,
      ],
    },
    {
      provide: ZIPNOVA_GATEWAY,
      useClass: ZipnovaGateway,
    },
    {
      provide: GenerateShippingLabelInteractor,
      useFactory: (
        ordersRepository: IOrdersRepository,
        reserveOrderStockInteractor: ReserveOrderStockInteractor,
        zipnovaGateway: IZipnovaGateway,
        orderEventsRepository: IOrderEventsRepository,
      ) =>
        new GenerateShippingLabelInteractor(
          ordersRepository,
          reserveOrderStockInteractor,
          zipnovaGateway,
          orderEventsRepository,
        ),
      inject: [
        ORDERS_REPOSITORY,
        ReserveOrderStockInteractor,
        ZIPNOVA_GATEWAY,
        ORDER_EVENTS_REPOSITORY,
      ],
    },
    {
      provide: ResetShippingLabelInteractor,
      useFactory: (
        ordersRepository: IOrdersRepository,
        releaseOrderStockInteractor: ReleaseOrderStockInteractor,
        orderEventsRepository: IOrderEventsRepository,
      ) =>
        new ResetShippingLabelInteractor(
          ordersRepository,
          releaseOrderStockInteractor,
          orderEventsRepository,
        ),
      inject: [
        ORDERS_REPOSITORY,
        ReleaseOrderStockInteractor,
        ORDER_EVENTS_REPOSITORY,
      ],
    },
    {
      provide: AssignOrderWarehouseInteractor,
      useFactory: (
        ordersRepository: IOrdersRepository,
        reserveOrderStockInteractor: ReserveOrderStockInteractor,
        orderEventsRepository: IOrderEventsRepository,
      ) =>
        new AssignOrderWarehouseInteractor(
          ordersRepository,
          reserveOrderStockInteractor,
          orderEventsRepository,
        ),
      inject: [
        ORDERS_REPOSITORY,
        ReserveOrderStockInteractor,
        ORDER_EVENTS_REPOSITORY,
      ],
    },
    {
      provide: AssignOrderDispatcherInteractor,
      useFactory: (ordersRepository: IOrdersRepository) =>
        new AssignOrderDispatcherInteractor(ordersRepository),
      inject: [ORDERS_REPOSITORY],
    },
    {
      provide: DownloadShippingLabelInteractor,
      useFactory: (
        ordersRepository: IOrdersRepository,
        zipnovaGateway: IZipnovaGateway,
      ) =>
        new DownloadShippingLabelInteractor(ordersRepository, zipnovaGateway),
      inject: [ORDERS_REPOSITORY, ZIPNOVA_GATEWAY],
    },
    {
      provide: ResyncOrderInteractor,
      useFactory: (
        ordersRepository: IOrdersRepository,
        mercadoPagoGateway: IMercadoPagoGateway,
        applyMercadoPagoPaymentToOrderInteractor: ApplyMercadoPagoPaymentToOrderInteractor,
      ) =>
        new ResyncOrderInteractor(
          ordersRepository,
          mercadoPagoGateway,
          applyMercadoPagoPaymentToOrderInteractor,
        ),
      inject: [
        ORDERS_REPOSITORY,
        MERCADO_PAGO_GATEWAY,
        ApplyMercadoPagoPaymentToOrderInteractor,
      ],
    },
    {
      provide: ReturnOrderInteractor,
      useFactory: (
        ordersRepository: IOrdersRepository,
        inventoryMovementsRepository: IInventoryMovementsRepository,
        releaseOrderStockInteractor: ReleaseOrderStockInteractor,
      ) =>
        new ReturnOrderInteractor(
          ordersRepository,
          inventoryMovementsRepository,
          releaseOrderStockInteractor,
        ),
      inject: [
        ORDERS_REPOSITORY,
        INVENTORY_MOVEMENTS_REPOSITORY,
        ReleaseOrderStockInteractor,
      ],
    },
    {
      provide: SetShippingStatusInteractor,
      useFactory: (
        ordersRepository: IOrdersRepository,
        orderEventsRepository: IOrderEventsRepository,
      ) =>
        new SetShippingStatusInteractor(
          ordersRepository,
          orderEventsRepository,
        ),
      inject: [ORDERS_REPOSITORY, ORDER_EVENTS_REPOSITORY],
    },
    {
      provide: SetInvoiceStatusInteractor,
      useFactory: (
        ordersRepository: IOrdersRepository,
        orderEventsRepository: IOrderEventsRepository,
      ) =>
        new SetInvoiceStatusInteractor(ordersRepository, orderEventsRepository),
      inject: [ORDERS_REPOSITORY, ORDER_EVENTS_REPOSITORY],
    },
    {
      provide: FULLARG_GATEWAY,
      useClass: FullargGateway,
    },
    {
      provide: SendOrderToFullargInteractor,
      useFactory: (
        ordersRepository: IOrdersRepository,
        productsRepository: IProductsRepository,
        fullargGateway: IFullargGateway,
        orderEventsRepository: IOrderEventsRepository,
      ) =>
        new SendOrderToFullargInteractor(
          ordersRepository,
          productsRepository,
          fullargGateway,
          orderEventsRepository,
          env.fullargSku,
        ),
      inject: [
        ORDERS_REPOSITORY,
        PRODUCTS_REPOSITORY,
        FULLARG_GATEWAY,
        ORDER_EVENTS_REPOSITORY,
      ],
    },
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
      provide: ResendShippedEmailInteractor,
      useFactory: (
        ordersRepository: IOrdersRepository,
        orderEventsRepository: IOrderEventsRepository,
        orderEmailSender: IOrderEmailSender,
      ) =>
        new ResendShippedEmailInteractor(
          ordersRepository,
          orderEventsRepository,
          orderEmailSender,
        ),
      inject: [ORDERS_REPOSITORY, ORDER_EVENTS_REPOSITORY, ORDER_EMAIL_SENDER],
    },
    CheckoutInternalGuard,
    OrdersService,
  ],
  exports: [OrdersService],
})
export class OrdersModule {}
