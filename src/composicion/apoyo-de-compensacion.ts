import { ORIGEN_DEL_CARGO_DE_FACTURA as ORIGEN_DE_LA_FACTURA_DE_COMPRA } from "../modulos/compras/publico";
import type {
  ApoyoDeLaCompensacion,
  DocumentoDeUnCargo,
} from "../modulos/cuenta_corriente/publico";
import {
  ORIGEN_DEL_CARGO_DE_FACTURA as ORIGEN_DE_LA_FACTURA_DE_VENTA,
  ORIGEN_DEL_CARGO_DE_VENTA as ORIGEN_DEL_TICKET,
} from "../modulos/cuenta_corriente/publico";
import type { TxDeApp } from "./conexiones";

/**
 * El adaptador que une la hoja de «Compensar cuentas» con fiscal, compras y ventas (D): la composición es el ÚNICO lugar donde se tocan los módulos. Lee, en la MISMA transacción de la hoja, el número
 * de la factura de venta (fiscal), de la factura de compra (compras) o del ticket (ventas) detrás de cada cargo, UNA lectura por origen (no una por cargo, salvo compras que lee por id). Solo lectura,
 * sin autorizar: autoriza la consulta con `cuenta_corriente.ver`, igual que el estado de cuenta; no abre ningún otro permiso. Sin las piezas falla cerrado antes de leer.
 */
type PiezasDelApoyo = Pick<
  TxDeApp,
  "lecturasDeFacturasParaCargar" | "comprobantesDeProveedor" | "ticketsParaCuentas"
>;

function comoPiezas(tx: object): PiezasDelApoyo {
  for (const pieza of [
    "lecturasDeFacturasParaCargar",
    "comprobantesDeProveedor",
    "ticketsParaCuentas",
  ] as const) {
    if (!Object.hasOwn(tx, pieza)) {
      throw new Error(`la transacción de la hoja de compensar no trae la pieza «${pieza}»`);
    }
  }
  return tx as PiezasDelApoyo;
}

const idsDe = (cargos: readonly { origenTipo: string; origenId: string }[], tipo: string) => [
  ...new Set(cargos.filter((c) => c.origenTipo === tipo).map((c) => c.origenId)),
];

export function crearApoyoDeLaCompensacion(): ApoyoDeLaCompensacion<object> {
  return {
    async documentosDeLosCargos(tx, empresa, cargos) {
      const piezas = comoPiezas(tx);
      const porOrigen = new Map<string, DocumentoDeUnCargo>();

      const idsDeVenta = idsDe(cargos, ORIGEN_DE_LA_FACTURA_DE_VENTA);
      if (idsDeVenta.length > 0) {
        for (const n of await piezas.lecturasDeFacturasParaCargar.numerosDe(empresa, idsDeVenta)) {
          porOrigen.set(`${ORIGEN_DE_LA_FACTURA_DE_VENTA}:${n.id}`, {
            tipo: "FACTURA_DE_VENTA",
            comprobante: n.tipo,
            puntoDeVenta: n.puntoDeVenta,
            numero: n.numero,
          });
        }
      }
      for (const id of idsDe(cargos, ORIGEN_DE_LA_FACTURA_DE_COMPRA)) {
        const c = await piezas.comprobantesDeProveedor.obtener(empresa, id);
        // Un comprobante sin número todavía (borrador) no se nombra.
        if (c !== null && c.tipo !== null && c.puntoDeVenta !== null && c.numero !== null) {
          porOrigen.set(`${ORIGEN_DE_LA_FACTURA_DE_COMPRA}:${id}`, {
            tipo: "FACTURA_DE_COMPRA",
            comprobante: c.tipo,
            puntoDeVenta: c.puntoDeVenta,
            numero: c.numero,
          });
        }
      }
      const idsDeTickets = idsDe(cargos, ORIGEN_DEL_TICKET);
      if (idsDeTickets.length > 0) {
        for (const t of await piezas.ticketsParaCuentas.paraMostrar(empresa, idsDeTickets)) {
          porOrigen.set(`${ORIGEN_DEL_TICKET}:${t.ticketId}`, {
            tipo: "TICKET",
            numero: t.numero,
            esDelSalon: t.esDelSalon,
          });
        }
      }
      const porCargo = new Map<string, DocumentoDeUnCargo>();
      for (const c of cargos) {
        const documento = porOrigen.get(`${c.origenTipo}:${c.origenId}`);
        if (documento !== undefined) porCargo.set(c.asientoId, documento);
      }
      return porCargo;
    },
  };
}
