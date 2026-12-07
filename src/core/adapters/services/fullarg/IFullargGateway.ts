import {
  CreateFullargOrderInput,
  CreatedFullargOrder,
  FullargOrderDetail,
} from "../../../entities/fullarg/FullargOrder";

export const FULLARG_GATEWAY = Symbol("FULLARG_GATEWAY");

export interface IFullargGateway {
  createOrder(input: CreateFullargOrderInput): Promise<CreatedFullargOrder>;
  /** Consulta el estado actual de una orden en Fullarg (despacho, operador, seguimiento). */
  getOrderDetail(salesOrder: string): Promise<FullargOrderDetail>;
}
