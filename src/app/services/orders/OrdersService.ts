import {
  ServiceUnavailableException,
  BadGatewayException,
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from "@nestjs/common";
import {
  CreateOrderInput,
  CreateOrderInteractor,
  CreateOrderResult,
} from "../../../core/interactors/orders/CreateOrderInteractor";
import {
  CreateManualOrderInput,
  CreateManualOrderInteractor,
} from "../../../core/interactors/orders/CreateManualOrderInteractor";
import { ConfirmBankTransferInteractor } from "../../../core/interactors/orders/ConfirmBankTransferInteractor";
import { OrderNotTransferConfirmableError } from "../../../core/interactors/orders/OrderNotTransferConfirmableError";
import { GetOrderInteractor } from "../../../core/interactors/orders/GetOrderInteractor";
import {
  ListOrdersFilter,
  ListOrdersInteractor,
} from "../../../core/interactors/orders/ListOrdersInteractor";
import { CancelOrderInteractor } from "../../../core/interactors/orders/CancelOrderInteractor";
import { DownloadShippingLabelInteractor } from "../../../core/interactors/orders/DownloadShippingLabelInteractor";
import { GenerateShippingLabelInteractor } from "../../../core/interactors/orders/GenerateShippingLabelInteractor";
import { ResetShippingLabelInteractor } from "../../../core/interactors/orders/ResetShippingLabelInteractor";
import { AssignOrderWarehouseInteractor } from "../../../core/interactors/orders/AssignOrderWarehouseInteractor";
import { AssignOrderDispatcherInteractor } from "../../../core/interactors/orders/AssignOrderDispatcherInteractor";
import { InvalidDispatcherError } from "../../../core/interactors/orders/InvalidDispatcherError";
import { MarkOrderShippedInteractor } from "../../../core/interactors/orders/MarkOrderShippedInteractor";
import { ResyncOrderInteractor } from "../../../core/interactors/orders/ResyncOrderInteractor";
import { ReturnOrderInteractor } from "../../../core/interactors/orders/ReturnOrderInteractor";
import { SetInvoiceStatusInteractor } from "../../../core/interactors/orders/SetInvoiceStatusInteractor";
import { SendOrderToFullargInteractor } from "../../../core/interactors/orders/SendOrderToFullargInteractor";
import { ResendShippedEmailInteractor } from "../../../core/interactors/orders/ResendShippedEmailInteractor";
import { OrderTrackingMissingError } from "../../../core/interactors/orders/OrderTrackingMissingError";
import { OrderNotInFullargError } from "../../../core/interactors/orders/OrderNotInFullargError";
import { SyncFullargShipmentInteractor } from "../../../core/interactors/orders/SyncFullargShipmentInteractor";
import { SetShippingStatusInteractor } from "../../../core/interactors/orders/SetShippingStatusInteractor";
import { InsufficientStockError } from "../../../core/interactors/orders/InsufficientStockError";
import { OrderNotCancellableError } from "../../../core/interactors/orders/OrderNotCancellableError";
import { OrderNotFoundError } from "../../../core/interactors/orders/OrderNotFoundError";
import { OrderNotReturnableError } from "../../../core/interactors/orders/OrderNotReturnableError";
import { OrderNotShippableError } from "../../../core/interactors/orders/OrderNotShippableError";
import { PaymentPreferenceCreationError } from "../../../core/interactors/orders/PaymentPreferenceCreationError";
import { ProductNotFoundError } from "../../../core/interactors/orders/ProductNotFoundError";
import { ShippingLabelNotReadyError } from "../../../core/interactors/orders/ShippingLabelNotReadyError";
import { ShippingQuoteUnavailableError } from "../../../core/interactors/orders/ShippingQuoteUnavailableError";
import { WarehouseNotFoundError } from "../../../core/interactors/warehouses/WarehouseNotFoundError";
import { ZipnovaLabel } from "../../../core/entities/zipnova/ZipnovaShipment";
import {
  Order,
  MarkShippedData,
  ShippingStatus,
} from "../../../core/entities/orders/Order";
import { ApiErrorCode, apiError } from "../../errors/ApiErrorResponse";
import { IdempotencyService } from "../idempotency/IdempotencyService";
import { env } from "../../../config/env";
import {
  BankTransferDetailsDto,
  bankTransferDetails,
} from "../../dtos/orders/OrderResponseDto";

@Injectable()
export class OrdersService {
  constructor(
    private readonly createOrderInteractor: CreateOrderInteractor,
    private readonly createManualOrderInteractor: CreateManualOrderInteractor,
    private readonly getOrderInteractor: GetOrderInteractor,
    private readonly listOrdersInteractor: ListOrdersInteractor,
    private readonly cancelOrderInteractor: CancelOrderInteractor,
    private readonly confirmBankTransferInteractor: ConfirmBankTransferInteractor,
    private readonly markOrderShippedInteractor: MarkOrderShippedInteractor,
    private readonly generateShippingLabelInteractor: GenerateShippingLabelInteractor,
    private readonly resetShippingLabelInteractor: ResetShippingLabelInteractor,
    private readonly assignOrderWarehouseInteractor: AssignOrderWarehouseInteractor,
    private readonly assignOrderDispatcherInteractor: AssignOrderDispatcherInteractor,
    private readonly downloadShippingLabelInteractor: DownloadShippingLabelInteractor,
    private readonly resyncOrderInteractor: ResyncOrderInteractor,
    private readonly returnOrderInteractor: ReturnOrderInteractor,
    private readonly setShippingStatusInteractor: SetShippingStatusInteractor,
    private readonly setInvoiceStatusInteractor: SetInvoiceStatusInteractor,
    private readonly sendOrderToFullargInteractor: SendOrderToFullargInteractor,
    private readonly resendShippedEmailInteractor: ResendShippedEmailInteractor,
    private readonly syncFullargShipmentInteractor: SyncFullargShipmentInteractor,
    private readonly idempotencyService: IdempotencyService,
  ) {}

  async create(
    input: CreateOrderInput,
    idempotencyKey: string | undefined,
  ): Promise<CreateOrderResult> {
    if (!idempotencyKey) {
      throw new BadRequestException("Idempotency-Key header is required");
    }

    if (input.paymentMethod === "bank_transfer") {
      this.assertBankTransferConfigured();
    }

    try {
      return await this.idempotencyService.execute<CreateOrderResult>({
        key: idempotencyKey,
        operation: "create_order",
        request: input,
        execute: () => this.createOrderInteractor.execute(input),
        replay: async (orderId) => {
          const order = await this.getOrderInteractor.execute(orderId);
          return {
            orderId: order.id,
            paymentMethod:
              order.salesChannel === "bank_transfer"
                ? "bank_transfer"
                : "mercadopago",
            initPoint: order.mpInitPoint,
          };
        },
        resourceId: (result) => result.orderId,
      });
    } catch (err) {
      if (err instanceof ProductNotFoundError) {
        throw new NotFoundException(
          apiError(ApiErrorCode.productNotFound, err.message),
        );
      }
      if (err instanceof InsufficientStockError) {
        throw new ConflictException(
          apiError(ApiErrorCode.insufficientStock, err.message),
        );
      }
      if (err instanceof PaymentPreferenceCreationError) {
        throw new BadGatewayException(
          apiError(ApiErrorCode.paymentPreferenceCreationFailed, err.message),
        );
      }
      throw err;
    }
  }

  async createManual(input: CreateManualOrderInput): Promise<Order> {
    try {
      return await this.createManualOrderInteractor.execute(input);
    } catch (err) {
      if (err instanceof ProductNotFoundError) {
        throw new NotFoundException(
          apiError(ApiErrorCode.productNotFound, err.message),
        );
      }
      if (err instanceof InsufficientStockError) {
        throw new ConflictException(
          apiError(ApiErrorCode.insufficientStock, err.message),
        );
      }
      throw err;
    }
  }

  async assignDispatcher(
    orderId: string,
    dispatcher: string | null,
  ): Promise<Order> {
    try {
      return await this.assignOrderDispatcherInteractor.execute(
        orderId,
        dispatcher,
      );
    } catch (err) {
      if (err instanceof OrderNotFoundError) {
        throw new NotFoundException(
          apiError(ApiErrorCode.orderNotFound, err.message),
        );
      }
      if (err instanceof InvalidDispatcherError) {
        throw new ConflictException(
          apiError(ApiErrorCode.invalidDispatcher, err.message),
        );
      }
      throw err;
    }
  }

  async get(orderId: string): Promise<Order> {
    try {
      return await this.getOrderInteractor.execute(orderId);
    } catch (err) {
      if (err instanceof OrderNotFoundError) {
        throw new NotFoundException(
          apiError(ApiErrorCode.orderNotFound, err.message),
        );
      }
      throw err;
    }
  }

  list(filter: ListOrdersFilter): Promise<Order[]> {
    return this.listOrdersInteractor.execute(filter);
  }

  async cancel(orderId: string): Promise<Order> {
    try {
      return await this.cancelOrderInteractor.execute(orderId);
    } catch (err) {
      if (err instanceof OrderNotFoundError) {
        throw new NotFoundException(
          apiError(ApiErrorCode.orderNotFound, err.message),
        );
      }
      if (err instanceof OrderNotCancellableError) {
        throw new ConflictException(
          apiError(ApiErrorCode.orderNotCancellable, err.message),
        );
      }
      throw err;
    }
  }

  /** Account details the customer transfers to, shown before any order exists. */
  getBankTransferDetails(): BankTransferDetailsDto {
    this.assertBankTransferConfigured();
    return bankTransferDetails();
  }

  private assertBankTransferConfigured(): void {
    if (!env.bankTransferCbu || !env.bankTransferHolder) {
      throw new ServiceUnavailableException(
        apiError(
          ApiErrorCode.bankTransferUnavailable,
          "El pago por transferencia no está disponible por el momento.",
        ),
      );
    }
  }

  async confirmTransfer(orderId: string): Promise<Order> {
    try {
      return await this.confirmBankTransferInteractor.execute(orderId);
    } catch (err) {
      if (err instanceof OrderNotFoundError) {
        throw new NotFoundException(
          apiError(ApiErrorCode.orderNotFound, err.message),
        );
      }
      if (err instanceof OrderNotTransferConfirmableError) {
        throw new ConflictException(
          apiError(ApiErrorCode.orderNotTransferConfirmable, err.message),
        );
      }
      throw err;
    }
  }

  async ship(
    orderId: string,
    data: MarkShippedData,
    warehouseId: string,
  ): Promise<Order> {
    try {
      return await this.markOrderShippedInteractor.execute(
        orderId,
        data,
        warehouseId,
      );
    } catch (err) {
      if (err instanceof OrderNotFoundError) {
        throw new NotFoundException(
          apiError(ApiErrorCode.orderNotFound, err.message),
        );
      }
      if (err instanceof OrderNotShippableError) {
        throw new ConflictException(
          apiError(ApiErrorCode.orderNotShippable, err.message),
        );
      }
      if (err instanceof WarehouseNotFoundError) {
        throw new NotFoundException(
          apiError(ApiErrorCode.warehouseNotFound, err.message),
        );
      }
      if (err instanceof InsufficientStockError) {
        throw new ConflictException(
          apiError(ApiErrorCode.insufficientStock, err.message),
        );
      }
      throw err;
    }
  }

  async generateShippingLabel(
    orderId: string,
    warehouseId: string,
  ): Promise<Order> {
    try {
      return await this.generateShippingLabelInteractor.execute(
        orderId,
        warehouseId,
      );
    } catch (err) {
      if (err instanceof OrderNotFoundError) {
        throw new NotFoundException(
          apiError(ApiErrorCode.orderNotFound, err.message),
        );
      }
      if (err instanceof OrderNotShippableError) {
        throw new ConflictException(
          apiError(ApiErrorCode.orderNotShippable, err.message),
        );
      }
      if (err instanceof WarehouseNotFoundError) {
        throw new NotFoundException(
          apiError(ApiErrorCode.warehouseNotFound, err.message),
        );
      }
      if (err instanceof InsufficientStockError) {
        throw new ConflictException(
          apiError(ApiErrorCode.insufficientStock, err.message),
        );
      }
      if (err instanceof ShippingQuoteUnavailableError) {
        throw new ConflictException(
          apiError(ApiErrorCode.shippingQuoteUnavailable, err.message),
        );
      }
      if (err instanceof ProductNotFoundError) {
        throw new NotFoundException(
          apiError(ApiErrorCode.productNotFound, err.message),
        );
      }
      throw new BadGatewayException(
        apiError(
          ApiErrorCode.zipnovaRequestFailed,
          err instanceof Error ? err.message : "Zipnova request failed",
        ),
      );
    }
  }

  async sendToFullarg(
    orderId: string,
    shippingMethod?: string,
    quantity?: number,
  ): Promise<Order> {
    try {
      return await this.sendOrderToFullargInteractor.execute(
        orderId,
        shippingMethod,
        quantity,
      );
    } catch (err) {
      if (err instanceof OrderNotFoundError) {
        throw new NotFoundException(
          apiError(ApiErrorCode.orderNotFound, err.message),
        );
      }
      if (err instanceof OrderNotShippableError) {
        throw new ConflictException(
          apiError(ApiErrorCode.orderNotShippable, err.message),
        );
      }
      if (err instanceof ProductNotFoundError) {
        throw new NotFoundException(
          apiError(ApiErrorCode.productNotFound, err.message),
        );
      }
      throw new BadGatewayException(
        apiError(
          ApiErrorCode.fullargRequestFailed,
          err instanceof Error ? err.message : "Fullarg request failed",
        ),
      );
    }
  }

  async syncFullarg(orderId: string): Promise<Order> {
    try {
      return await this.syncFullargShipmentInteractor.execute(orderId);
    } catch (err) {
      if (err instanceof OrderNotFoundError) {
        throw new NotFoundException(
          apiError(ApiErrorCode.orderNotFound, err.message),
        );
      }
      if (err instanceof OrderNotInFullargError) {
        throw new ConflictException(
          apiError(ApiErrorCode.orderNotInFullarg, err.message),
        );
      }
      throw new BadGatewayException(
        apiError(
          ApiErrorCode.fullargRequestFailed,
          err instanceof Error ? err.message : "Fullarg request failed",
        ),
      );
    }
  }

  async resendShippedEmail(orderId: string): Promise<Order> {
    try {
      return await this.resendShippedEmailInteractor.execute(orderId);
    } catch (err) {
      if (err instanceof OrderNotFoundError) {
        throw new NotFoundException(
          apiError(ApiErrorCode.orderNotFound, err.message),
        );
      }
      if (err instanceof OrderTrackingMissingError) {
        throw new ConflictException(
          apiError(ApiErrorCode.orderTrackingMissing, err.message),
        );
      }
      throw new BadGatewayException(
        apiError(
          ApiErrorCode.emailSendFailed,
          err instanceof Error ? err.message : "No pudimos enviar el mail",
        ),
      );
    }
  }

  async resetShippingLabel(orderId: string): Promise<Order> {
    try {
      return await this.resetShippingLabelInteractor.execute(orderId);
    } catch (err) {
      if (err instanceof OrderNotFoundError) {
        throw new NotFoundException(
          apiError(ApiErrorCode.orderNotFound, err.message),
        );
      }
      throw err;
    }
  }

  async reserveStock(orderId: string, warehouseId: string): Promise<Order> {
    try {
      return await this.assignOrderWarehouseInteractor.execute(
        orderId,
        warehouseId,
      );
    } catch (err) {
      if (err instanceof OrderNotFoundError) {
        throw new NotFoundException(
          apiError(ApiErrorCode.orderNotFound, err.message),
        );
      }
      if (err instanceof OrderNotShippableError) {
        throw new ConflictException(
          apiError(ApiErrorCode.orderNotShippable, err.message),
        );
      }
      if (err instanceof WarehouseNotFoundError) {
        throw new NotFoundException(
          apiError(ApiErrorCode.warehouseNotFound, err.message),
        );
      }
      if (err instanceof InsufficientStockError) {
        throw new ConflictException(
          apiError(ApiErrorCode.insufficientStock, err.message),
        );
      }
      throw err;
    }
  }

  async downloadShippingLabel(orderId: string): Promise<ZipnovaLabel> {
    try {
      return await this.downloadShippingLabelInteractor.execute(orderId);
    } catch (err) {
      if (err instanceof OrderNotFoundError) {
        throw new NotFoundException(
          apiError(ApiErrorCode.orderNotFound, err.message),
        );
      }
      if (err instanceof ShippingLabelNotReadyError) {
        throw new ConflictException(
          apiError(ApiErrorCode.shippingLabelNotReady, err.message),
        );
      }
      throw new BadGatewayException(
        apiError(
          ApiErrorCode.zipnovaRequestFailed,
          err instanceof Error ? err.message : "Zipnova request failed",
        ),
      );
    }
  }

  async resync(orderId: string): Promise<Order> {
    try {
      return await this.resyncOrderInteractor.execute(orderId);
    } catch (err) {
      if (err instanceof OrderNotFoundError) {
        throw new NotFoundException(
          apiError(ApiErrorCode.orderNotFound, err.message),
        );
      }
      throw err;
    }
  }

  async returnOrder(orderId: string, note?: string): Promise<Order> {
    try {
      return await this.returnOrderInteractor.execute(orderId, note);
    } catch (err) {
      if (err instanceof OrderNotFoundError) {
        throw new NotFoundException(
          apiError(ApiErrorCode.orderNotFound, err.message),
        );
      }
      if (err instanceof OrderNotReturnableError) {
        throw new ConflictException(
          apiError(ApiErrorCode.orderNotReturnable, err.message),
        );
      }
      throw err;
    }
  }

  async setShippingStatus(
    orderId: string,
    status: ShippingStatus,
  ): Promise<Order> {
    try {
      return await this.setShippingStatusInteractor.execute(orderId, status);
    } catch (err) {
      if (err instanceof OrderNotFoundError) {
        throw new NotFoundException(
          apiError(ApiErrorCode.orderNotFound, err.message),
        );
      }
      throw err;
    }
  }

  async setInvoiceStatus(orderId: string, invoiced: boolean): Promise<Order> {
    try {
      return await this.setInvoiceStatusInteractor.execute(orderId, invoiced);
    } catch (err) {
      if (err instanceof OrderNotFoundError) {
        throw new NotFoundException(
          apiError(ApiErrorCode.orderNotFound, err.message),
        );
      }
      throw err;
    }
  }
}
