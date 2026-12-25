import { crearDirectorioDePartes } from "../../clientes/publico";
import { ok, err, type Resultado } from "../../../primitivas/resultado/resultado";
import type { ErrorDeCompras } from "../casos-de-uso/errores";
import type {
  LineaDePedido,
  PedidoGuardado,
  EnvioRegistrado,
} from "../persistencia/pedidos-guardados";
import { esUuid } from "../persistencia/filas";
import { type Lector, type RDeConsulta } from "./comun";
import type { DependenciasDeConsultasDeCompras } from "../casos-de-uso/contrato";
import {
  facturasPediblesDentro,
  type LoPedibleDelProveedor,
} from "../casos-de-uso/lectura-de-facturas-pedibles";

export type { LoPedibleDelProveedor };

const directorio = crearDirectorioDePartes();

/** Lo que se ve de un pedido en la lista. Nunca el token de respuesta (es un secreto: solo lo lee el trabajo que arma el correo). */
export type PedidoDeLista = Readonly<{
  pedidoId: string;
  numero: number;
  proveedorId: string;
  total: string;
  nota: string | null;
  destinatario: string;
  registradoEn: string;
  registradoPor: string;
  anulado: boolean;
  /** Cerrado: ya no recibe respuestas por correo (DEC-COM-205). */
  cerrado: boolean;
  /** La razón social o el nombre; `null` si no se puede mostrar. */
  proveedorNombre: string | null;
  /** `ENVIADO` si el correo salió; `EN_COLA` si todavía no; `FALLO` si el último intento falló definitivamente. */
  correo: "ENVIADO" | "EN_COLA" | "FALLO";
}>;

export type EnvioDeDetalle = Readonly<{
  intento: number;
  resultado: EnvioRegistrado["resultado"];
  motivo: string | null;
  registradoEn: string;
}>;

export type DetalleDePedido = PedidoDeLista &
  Readonly<{
    facturas: readonly (LineaDePedido &
      Readonly<{
        /** Para nombrarla («Factura A 0001-00000123»); `null` si no se puede leer. */
        tipo: string | null;
        puntoDeVenta: number | null;
        numeroDeFactura: number | null;
      }>)[];
    archivos: number;
    motivoDeAnulacion: string | null;
    envios: readonly EnvioDeDetalle[];
  }>;

const ACCION = ["pedidos_de_pago.ver"] as const;
/** Cuántos pedidos trae la lista como máximo. */
export const MAXIMO_DE_PEDIDOS_EN_LA_LISTA = 100;

const estadoDelCorreo = (envios: readonly EnvioRegistrado[]): PedidoDeLista["correo"] => {
  if (envios.some((e) => e.resultado === "ENVIADO")) return "ENVIADO";
  return envios.some((e) => e.resultado === "FALLO_DEFINITIVO") ? "FALLO" : "EN_COLA";
};

/**
 * Las consultas del pedido de pago a Administración (0196): la lista, el detalle y el destinatario vigente. Piden `pedidos_de_pago.ver` y alcance sobre TODAS las sucursales (SUPUESTO (DEC-COM-196): la lista muestra
 * facturas de toda la empresa; falla cerrado). Nada sale de otra empresa y el token de respuesta nunca se devuelve.
 */
export function armarConsultasDePedidosDePago(
  leer: Lector,
  libro: DependenciasDeConsultasDeCompras["libroDeProveedores"],
) {
  const aLista = (
    p: PedidoGuardado,
    anulado: boolean,
    envios: readonly EnvioRegistrado[],
    cerrado: boolean,
    proveedorNombre: string | null,
  ) => ({
    cerrado,
    proveedorNombre,
    pedidoId: p.id,
    numero: p.numero ?? 0,
    proveedorId: p.proveedorId,
    total: p.total,
    nota: p.nota,
    destinatario: p.destinatario,
    registradoEn: p.registradoEn.toISOString(),
    registradoPor: p.registradoPor,
    anulado,
    correo: estadoDelCorreo(envios),
  });
  return {
    /** Lo que se puede pedir de un proveedor, para la pantalla. Guard `pedidos_de_pago.enviar` (no `ver`: es el paso previo a enviar) y alcance TODAS. */
    facturasPediblesDelProveedor(
      contexto: Parameters<Lector>[0],
      entrada: Readonly<{ proveedorId: string }>,
    ): Promise<RDeConsulta<LoPedibleDelProveedor>> {
      return leer(contexto, ["pedidos_de_pago.enviar"] as const, (tx) =>
        facturasPediblesDentro(tx, contexto, entrada, libro),
      ).then((r) => (r.ok ? r.valor : r));
    },
    /** Los pedidos de la empresa (los originales), del más nuevo al más viejo, hasta 100; con `proveedorId`, solo los de ese proveedor. */
    listarPedidosDePago(
      contexto: Parameters<Lector>[0],
      entrada: Readonly<{ proveedorId?: string | undefined }> = {},
    ) {
      return leer(
        contexto,
        ACCION,
        async (tx): Promise<Resultado<readonly PedidoDeLista[], ErrorDeCompras>> => {
          if ((await tx.autorizacion.sucursalesDelActor(contexto)) !== "TODAS") {
            return err("SUCURSAL_FUERA_DE_ALCANCE");
          }
          const pedidos = await tx.pedidosDePago.listar(contexto.empresaId, {
            proveedorId: entrada.proveedorId,
            limite: MAXIMO_DE_PEDIDOS_EN_LA_LISTA,
          });
          const nombres = await directorio.nombresParaMostrar(tx, contexto.empresaId, [
            ...new Set(pedidos.map((p) => p.proveedorId)),
          ]);
          const filas: PedidoDeLista[] = [];
          for (const p of pedidos) {
            const anulado = (await tx.pedidosDePago.espejoDe(contexto.empresaId, p.id)) !== null;
            const envios = await tx.pedidosDePago.enviosDe(contexto.empresaId, p.id);
            const cierre = await tx.cierresDePedido.de(contexto.empresaId, p.id);
            filas.push(
              aLista(p, anulado, envios, cierre !== null, nombres.get(p.proveedorId) ?? null),
            );
          }
          return ok(filas);
        },
      ).then((r) => (r.ok ? r.valor : r));
    },
    /** El detalle de un pedido: sus facturas, cuántos archivos viajaron y cada intento de envío. */
    obtenerPedidoDePago(contexto: Parameters<Lector>[0], entrada: Readonly<{ pedidoId: string }>) {
      return leer(
        contexto,
        ACCION,
        async (tx): Promise<Resultado<DetalleDePedido, ErrorDeCompras>> => {
          if ((await tx.autorizacion.sucursalesDelActor(contexto)) !== "TODAS") {
            return err("SUCURSAL_FUERA_DE_ALCANCE");
          }
          if (!esUuid(entrada.pedidoId)) return err("PEDIDO_DE_PAGO_NO_ENCONTRADO");
          const p = await tx.pedidosDePago.porId(contexto.empresaId, entrada.pedidoId);
          if (p === null || p.anulaA !== null) return err("PEDIDO_DE_PAGO_NO_ENCONTRADO");
          const espejoId = await tx.pedidosDePago.espejoDe(contexto.empresaId, p.id);
          const espejo =
            espejoId === null ? null : await tx.pedidosDePago.porId(contexto.empresaId, espejoId);
          const envios = await tx.pedidosDePago.enviosDe(contexto.empresaId, p.id);
          const nombres = await directorio.nombresParaMostrar(tx, contexto.empresaId, [
            p.proveedorId,
          ]);
          const facturas = [];
          for (const linea of await tx.pedidosDePago.lineasDe(contexto.empresaId, p.id)) {
            const c = await tx.comprobantesDeProveedor.obtener(
              contexto.empresaId,
              linea.comprobanteId,
            );
            facturas.push({
              ...linea,
              tipo: c?.tipo ?? null,
              puntoDeVenta: c?.puntoDeVenta ?? null,
              numeroDeFactura: c?.numero ?? null,
            });
          }
          const cierre = await tx.cierresDePedido.de(contexto.empresaId, p.id);
          return ok({
            ...aLista(
              p,
              espejoId !== null,
              envios,
              cierre !== null,
              nombres.get(p.proveedorId) ?? null,
            ),
            facturas,
            archivos: (await tx.pedidosDePago.archivosDe(contexto.empresaId, p.id)).length,
            motivoDeAnulacion: espejo?.motivoDeAnulacion ?? null,
            envios: envios.map((e) => ({
              intento: e.intento,
              resultado: e.resultado,
              motivo: e.motivo,
              registradoEn: e.registradoEn.toISOString(),
            })),
          });
        },
      ).then((r) => (r.ok ? r.valor : r));
    },
    /** A quién se piden los pagos hoy (la versión vigente), o `null` si todavía no se configuró. */
    destinatarioDePedidos(contexto: Parameters<Lector>[0]) {
      return leer(
        contexto,
        ACCION,
        async (
          tx,
        ): Promise<Resultado<{ version: number; direccion: string } | null, ErrorDeCompras>> =>
          ok(await tx.pedidosDePago.destinatarioVigente(contexto.empresaId)),
      ).then((r) => (r.ok ? r.valor : r));
    },
  };
}
