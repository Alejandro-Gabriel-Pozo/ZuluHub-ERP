import { crearDirectorioDePartes } from "../../clientes/publico";
import { ok, err, type Resultado } from "../../../primitivas/resultado/resultado";
import type { ErrorDeCompras } from "../casos-de-uso/errores";
import type {
  LineaDePedido,
  PedidoGuardado,
  EnvioRegistrado,
} from "../persistencia/pedidos-guardados";
import { esUuid } from "../persistencia/filas";
import { estadoDePagoDeLaLinea } from "../dominio/aviso-de-cambio";
import { leerImporte, textoDeImporte } from "../dominio/decimal";
import { type Lector, type RDeConsulta } from "./comun";
import type {
  DependenciasDeConsultasDeCompras,
  TxDeConsultasDeCompras,
} from "../casos-de-uso/contrato";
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
  /** Del ÚLTIMO envío pedido: `ENVIADO` si salió; `EN_COLA` si todavía no; `FALLO` si falló definitivamente; `REBOTADO` si salió y la dirección lo rechazó. */
  correo: "ENVIADO" | "EN_COLA" | "FALLO" | "REBOTADO";
  /** El número del último envío pedido (1, salvo que se haya reenviado). */
  numeroDeEnvio: number;
  /** La cuenta que salió en el mail se marcó con problema o la reemplazaron, y el pedido sigue sin anular y con algo sin pagar: no hay que pagarlo así. */
  paraResolver: boolean;
}>;

export type EnvioDeDetalle = Readonly<{
  intento: number;
  resultado: EnvioRegistrado["resultado"];
  motivo: string | null;
  registradoEn: string;
}>;

export type AvisoDeDetalle = Readonly<{
  avisoId: string;
  tipo: "ANULADA" | "NOTA_PARCIAL" | "NOTA_TOTAL" | "PAGADA" | "PAGADA_PARCIAL";
  puntoDeVenta: number | null;
  numero: number | null;
  importe: string;
  nuevo: string;
  estado: "ENVIADO" | "EN_COLA" | "FALLO";
}>;

export type DetalleDePedido = PedidoDeLista &
  Readonly<{
    facturas: readonly (LineaDePedido &
      Readonly<{
        /** Para nombrarla («Factura A 0001-00000123»); `null` si no se puede leer. */
        tipo: string | null;
        puntoDeVenta: number | null;
        numeroDeFactura: number | null;
        /** Lo pagado y lo que falta de lo pedido (texto decimal); `null` si no se puede decir o el pedido está anulado. */
        pago: Readonly<{ pagado: string; pendiente: string }> | null;
      }>)[];
    /** Cuántas facturas del pedido están pagadas; `null` si alguna no se puede decir. */
    pagadas: Readonly<{ n: number; total: number }> | null;
    archivos: number;
    motivoDeAnulacion: string | null;
    envios: readonly EnvioDeDetalle[];
    /** Salió con «CBU pendiente» y la cuenta ya está confirmada: se ofrece mandar los datos de transferencia. */
    faltanLosDatos: boolean;
    /** Las facturas del pedido que cambiaron y si el aviso salió. */
    avisos: readonly AvisoDeDetalle[];
  }>;

const ACCION = ["pedidos_de_pago.ver"] as const;
/** Cuántos pedidos trae la lista como máximo. */
export const MAXIMO_DE_PEDIDOS_EN_LA_LISTA = 100;

/** Cómo quedó el último envío pedido de un pedido. */
type EstadoDelEnvio = Readonly<Pick<PedidoDeLista, "correo" | "numeroDeEnvio" | "paraResolver">>;

async function estadoDelEnvio(
  tx: TxDeConsultasDeCompras,
  empresaId: Parameters<TxDeConsultasDeCompras["pedidosDePago"]["enviosDe"]>[0],
  pedidoId: string,
  envios: readonly EnvioRegistrado[],
  anulado: boolean,
): Promise<EstadoDelEnvio> {
  const reenvios = await tx.pedidosDePago.reenviosDe(empresaId, pedidoId);
  const numeroDeEnvio = reenvios.at(-1)?.numeroDeEnvio ?? 1;
  const deEste = envios.filter((e) => e.numeroDeEnvio === numeroDeEnvio);
  const enviado = deEste.some((e) => e.resultado === "ENVIADO");
  const rebotado =
    enviado && (await tx.pedidosDePago.rebotesDe(empresaId, pedidoId)).includes(numeroDeEnvio);
  let paraResolver = false;
  // El último envío que salió es el que Administración tiene en la mano.
  const salio = envios.findLast((e) => e.resultado === "ENVIADO");
  if (salio !== undefined && !anulado) {
    // Qué versión de la cuenta llevó ese mail. Si después se marcó con problema o la reemplazaron, y queda algo sin pagar, no hay que pagar con lo que dice el mail.
    const cuentaId = await tx.pedidosDePago.cuentaDelEnvio(
      empresaId,
      pedidoId,
      salio.numeroDeEnvio,
    );
    const enviada = cuentaId === null ? null : await tx.cuentasBancarias.porId(empresaId, cuentaId);
    if (enviada !== null) {
      const vigente = await tx.cuentasBancarias.vigente(empresaId, enviada.proveedorId);
      if (enviada.problema !== null || vigente?.id !== enviada.id) {
        for (const linea of await tx.pedidosDePago.lineasDe(empresaId, pedidoId)) {
          if ((await tx.pagosDeProveedor.vigenteDe(empresaId, linea.comprobanteId)) === null) {
            paraResolver = true;
          }
        }
      }
    }
  }
  // Cambió una factura y Administración ya había respondido con un archivo: hay que revisarlo a mano.
  if (!anulado) {
    const avisos = await tx.avisosDeCambio.delPedido(empresaId, pedidoId);
    if (avisos.some((a) => a.conRespuesta)) paraResolver = true;
  }
  let correo: PedidoDeLista["correo"] = "EN_COLA";
  if (rebotado) correo = "REBOTADO";
  else if (enviado) correo = "ENVIADO";
  else if (deEste.some((e) => e.resultado === "FALLO_DEFINITIVO")) correo = "FALLO";
  return { correo, numeroDeEnvio, paraResolver };
}

/** Por factura del pedido, lo pagado y lo que falta, con la deuda de HOY. Sin poder leer la deuda, `null`: no se muestra nada (nunca «pagado» por no haber podido leer). */
async function pagosDeLasLineas(
  tx: TxDeConsultasDeCompras,
  contexto: Parameters<Lector>[0],
  libro: DependenciasDeConsultasDeCompras["libroDeProveedores"],
  proveedorId: string,
  lineas: readonly LineaDePedido[],
): Promise<ReadonlyMap<string, Readonly<{ pagado: string; pendiente: string }>> | null> {
  const { empresaId } = contexto;
  const abiertos = await libro.cargosAbiertosDelProveedor(tx, contexto, { proveedorId });
  if (!abiertos.ok) return null;
  const pendientes = new Map(
    abiertos.valor.map((a) => [a.comprobanteId, leerImporte(a.pendiente) ?? 0n]),
  );
  const salida = new Map<string, { pagado: string; pendiente: string }>();
  for (const linea of lineas) {
    const c = await tx.comprobantesDeProveedor.obtener(empresaId, linea.comprobanteId);
    if (c === null) continue;
    const pago = await tx.pagosDeProveedor.vigenteDe(empresaId, linea.comprobanteId);
    const estado = estadoDePagoDeLaLinea({
      pedido: leerImporte(linea.importe) ?? 0n,
      anulada: c.estado === "ANULADO",
      pago: pago === null ? null : { id: pago.id, esDelPedido: true },
      acreditado:
        leerImporte(await tx.notasDeCredito.acreditadoDe(empresaId, linea.comprobanteId)) ?? 0n,
      pendiente: pendientes.get(linea.comprobanteId) ?? 0n,
    });
    if (estado === null) continue;
    salida.set(linea.comprobanteId, {
      pagado: textoDeImporte(estado.pagado),
      pendiente: textoDeImporte(estado.pendiente),
    });
  }
  return salida;
}

export type PedidoActivoDeFacturas = Readonly<{
  pedidoId: string;
  numero: number;
  comprobanteIds: readonly string[];
}>;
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
    envio: EstadoDelEnvio,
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
    ...envio,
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
              aLista(
                p,
                anulado,
                await estadoDelEnvio(tx, contexto.empresaId, p.id, envios, anulado),
                cierre !== null,
                nombres.get(p.proveedorId) ?? null,
              ),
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
          const lineas = await tx.pedidosDePago.lineasDe(contexto.empresaId, p.id);
          const pagos =
            espejoId === null
              ? await pagosDeLasLineas(tx, contexto, libro, p.proveedorId, lineas)
              : null;
          for (const linea of lineas) {
            const c = await tx.comprobantesDeProveedor.obtener(
              contexto.empresaId,
              linea.comprobanteId,
            );
            facturas.push({
              ...linea,
              tipo: c?.tipo ?? null,
              puntoDeVenta: c?.puntoDeVenta ?? null,
              numeroDeFactura: c?.numero ?? null,
              pago: pagos?.get(linea.comprobanteId) ?? null,
            });
          }
          const pagadas = facturas.some((f) => f.pago === null)
            ? null
            : {
                n: facturas.filter((f) => leerImporte(f.pago?.pendiente ?? "") === 0n).length,
                total: facturas.length,
              };
          const cierre = await tx.cierresDePedido.de(contexto.empresaId, p.id);
          const vigente = await tx.cuentasBancarias.vigente(contexto.empresaId, p.proveedorId);
          const faltanLosDatos =
            envios.some((e) => e.resultado === "ENVIADO") &&
            vigente !== null &&
            vigente.problema === null &&
            vigente.confirmacion !== null &&
            !(await tx.pedidosDePago.llevoCuenta(contexto.empresaId, p.id));
          const avisos: AvisoDeDetalle[] = [];
          for (const a of await tx.avisosDeCambio.delPedido(contexto.empresaId, p.id)) {
            const c = await tx.comprobantesDeProveedor.obtener(contexto.empresaId, a.comprobanteId);
            let estado: AvisoDeDetalle["estado"] = "EN_COLA";
            if (a.envios.includes("ENVIADO")) estado = "ENVIADO";
            else if (a.envios.at(-1) === "FALLO_DEFINITIVO") estado = "FALLO";
            avisos.push({
              avisoId: a.id,
              tipo: a.tipo,
              puntoDeVenta: c?.puntoDeVenta ?? null,
              numero: c?.numero ?? null,
              importe: a.importe,
              nuevo: a.nuevo,
              estado,
            });
          }
          return ok({
            pagadas,
            avisos,
            faltanLosDatos,
            ...aLista(
              p,
              espejoId !== null,
              await estadoDelEnvio(tx, contexto.empresaId, p.id, envios, espejoId !== null),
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
    /** El pedido activo (sin anular) en el que está esa factura, o `null`. Solo para preguntar al registrar su pago. */
    pedidoActivoDeLaFactura(
      contexto: Parameters<Lector>[0],
      entrada: Readonly<{ comprobanteId: string }>,
    ) {
      return leer(
        contexto,
        ["comprobantes_de_proveedor.pagar"] as const,
        async (
          tx,
        ): Promise<Resultado<{ pedidoId: string; numero: number } | null, ErrorDeCompras>> => {
          const { empresaId } = contexto;
          const id = await tx.pedidosDePago.pedidoVigenteDeLaFactura(
            empresaId,
            entrada.comprobanteId,
          );
          const pedido = id === null ? null : await tx.pedidosDePago.porId(empresaId, id);
          return ok(pedido?.numero == null ? null : { pedidoId: pedido.id, numero: pedido.numero });
        },
      ).then((r) => (r.ok ? r.valor : r));
    },
    /** Los pedidos activos en los que están esas facturas. Solo para preguntar al registrar un pago a cuenta. */
    pedidosActivosDeLasFacturas(
      contexto: Parameters<Lector>[0],
      entrada: Readonly<{ comprobanteIds: readonly string[] }>,
    ) {
      return leer(
        contexto,
        ["comprobantes_de_proveedor.pagar"] as const,
        async (tx): Promise<Resultado<readonly PedidoActivoDeFacturas[], ErrorDeCompras>> => {
          const { empresaId } = contexto;
          const porPedido = new Map<string, string[]>();
          for (const comprobanteId of entrada.comprobanteIds) {
            const id = await tx.pedidosDePago.pedidoVigenteDeLaFactura(empresaId, comprobanteId);
            if (id !== null) porPedido.set(id, [...(porPedido.get(id) ?? []), comprobanteId]);
          }
          const salida: PedidoActivoDeFacturas[] = [];
          for (const [pedidoId, comprobanteIds] of porPedido) {
            const pedido = await tx.pedidosDePago.porId(empresaId, pedidoId);
            if (pedido?.numero == null) continue;
            salida.push({ pedidoId, numero: pedido.numero, comprobanteIds });
          }
          return ok(salida.sort((a, b) => a.numero - b.numero));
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
