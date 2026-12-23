import { importeATexto } from "../primitivas/dinero/importe";
import { hoyEnArgentina } from "../primitivas/tiempo/fecha-civil-hasta-hoy";
import {
  DETALLE_DE_LA_ANULACION_DEL_PAGO_A_CUENTA,
  ORIGEN_DEL_PAGO_A_CUENTA,
  claveDelEspejoDelPagoACuenta,
  type LibroDeProveedores,
} from "../modulos/compras/publico";
import { anularAsientoEnTx, cargosAbiertos } from "../modulos/saldos_de_partes/publico";
import {
  ORIGENES_DE_CARGO,
  asientosDelPago,
  cargoDelComprobante,
  codigoDelLibro,
  comoTxDeSaldos,
  hayAplicacionesPosteriores,
} from "./libro-de-proveedores-apoyo";
import {
  anularRetencionEnElLibro,
  aplicacionesAlComprobanteEnElLibro,
  aplicarAnticipoEnElLibro,
  creditosAbiertosEnElLibro,
  deshacerAplicacionEnElLibro,
  excedenteDelPagoEnElLibro,
} from "./aplicar-anticipo-en-el-libro";
import { registrarPagoACuentaEnElLibro } from "./registrar-pago-a-cuenta-en-el-libro";

/**
 * El pago a cuenta y el anticipo en el libro de saldos (Compras CP-2a): la parte del puerto `LibroDeProveedores` que hace los asientos del pago, los imputa contra las facturas y los espeja al anularlo. Trabaja DENTRO de la
 * transacción de Compras, que ya autorizó y ya bloqueó los comprobantes (por id ascendente) ANTES de llamar acá: el libro toma después la parte del proveedor (orden de bloqueo único, ver `cargo-de-la-factura.ts`).
 * Todo importe es `bigint` en centavos o `Importe`; el reparto entre facturas es del dominio puro (`repartirElPagoACuenta`) y el reparto por centro de costo, el del libro.
 */
type Parte = Pick<
  LibroDeProveedores,
  | "cargosAbiertosDelProveedor"
  | "registrarPagoACuenta"
  | "anularPagoACuenta"
  | "pagosACuentaImputadosAlComprobante"
  | "hayPagoImputadoDesde"
  | "comprobantesImputadosPorElPagoACuenta"
  | "centrosDeCostoDelPagoACuenta"
  | "aplicarAnticipo"
  | "deshacerAplicacion"
  | "anularRetencionDelPago"
  | "creditosAbiertosDelProveedor"
  | "aplicacionesAlComprobante"
  | "excedenteDelPagoACuenta"
>;

export function crearLibroDelPagoACuenta(): Parte {
  return {
    async cargosAbiertosDelProveedor(tx, contexto, entrada) {
      const tx2 = comoTxDeSaldos(tx);
      const hoy = hoyEnArgentina(contexto.ahora);
      if (!hoy.ok) return { ok: false, error: "LIBRO_DE_SALDOS_RECHAZADO" };
      const abiertos = await cargosAbiertos(
        tx2,
        contexto,
        entrada.proveedorId,
        "A_PAGAR",
        hoy.valor,
      );
      const cargos: { comprobanteId: string; pendiente: string }[] = [];
      for (const a of abiertos) {
        const asiento = await tx2.asientos.obtener(contexto.empresaId, a.asientoId);
        if (
          asiento === null ||
          !(ORIGENES_DE_CARGO as readonly string[]).includes(asiento.origenTipo)
        ) {
          continue;
        }
        cargos.push({ comprobanteId: asiento.origenId, pendiente: importeATexto(a.pendiente) });
      }
      return { ok: true, valor: cargos };
    },

    registrarPagoACuenta: registrarPagoACuentaEnElLibro,
    aplicarAnticipo: aplicarAnticipoEnElLibro,
    deshacerAplicacion: deshacerAplicacionEnElLibro,
    anularRetencionDelPago: anularRetencionEnElLibro,
    creditosAbiertosDelProveedor: creditosAbiertosEnElLibro,
    aplicacionesAlComprobante: aplicacionesAlComprobanteEnElLibro,
    excedenteDelPagoACuenta: excedenteDelPagoEnElLibro,

    async anularPagoACuenta(tx, contexto, entrada) {
      const tx2 = comoTxDeSaldos(tx);
      const { empresaId } = contexto;
      const asientos = await asientosDelPago(tx2, empresaId, entrada.pagoId, entrada.retenciones);
      if (asientos.length === 0) return { ok: false, error: "ASIENTO_DEL_PAGO_NO_ENCONTRADO" };
      // Lo que cada asiento imputó AL PAGAR está bajo su clave; cualquier otra cosa imputada contra él es una aplicación posterior: primero se deshace.
      for (const { orden, asiento } of asientos) {
        if (await hayAplicacionesPosteriores(tx2, empresaId, entrada.pagoId, orden, asiento)) {
          return { ok: false, error: "ANTICIPO_APLICADO" };
        }
      }
      for (const { orden, asiento } of asientos) {
        // Una retención que ya se anuló sola (con la clave de su propio pedido) tiene su espejo: no se anula otra vez.
        if ((await tx2.saldos.estadoDeAsiento(empresaId, asiento.id))?.anulado === true) continue;
        const espejo = await anularAsientoEnTx(tx2, contexto, {
          asientoId: asiento.id,
          detalle: DETALLE_DE_LA_ANULACION_DEL_PAGO_A_CUENTA,
          clave: claveDelEspejoDelPagoACuenta(entrada.pagoId, orden),
        });
        if (!espejo.ok) return { ok: false, error: codigoDelLibro(espejo.error) };
      }
      return { ok: true, valor: null };
    },

    async pagosACuentaImputadosAlComprobante(tx, contexto, entrada) {
      const tx2 = comoTxDeSaldos(tx);
      const cargo = await cargoDelComprobante(tx2, contexto.empresaId, entrada.comprobanteId);
      if (cargo === null) return { ok: true, valor: [] };
      const pagos = new Set<string>();
      for (const par of await tx2.imputaciones.paresVigentesDe(contexto.empresaId, cargo.id)) {
        if (par.saldadoId !== cargo.id) continue;
        const saldante = await tx2.asientos.obtener(contexto.empresaId, par.saldanteId);
        if (saldante?.origenTipo === ORIGEN_DEL_PAGO_A_CUENTA) pagos.add(saldante.origenId);
      }
      return { ok: true, valor: [...pagos].sort() };
    },

    async hayPagoImputadoDesde(tx, contexto, entrada) {
      const tx2 = comoTxDeSaldos(tx);
      const cargo = await cargoDelComprobante(tx2, contexto.empresaId, entrada.comprobanteId);
      if (cargo === null) return { ok: true, valor: false };
      for (const id of await tx2.imputaciones.saldantesImputadosDesde(
        contexto.empresaId,
        cargo.id,
        entrada.desde,
      )) {
        const saldante = await tx2.asientos.obtener(contexto.empresaId, id);
        if (saldante?.origenTipo === ORIGEN_DEL_PAGO_A_CUENTA) {
          return { ok: true, valor: true };
        }
      }
      return { ok: true, valor: false };
    },

    async centrosDeCostoDelPagoACuenta(tx, contexto, entrada) {
      const tx2 = comoTxDeSaldos(tx);
      const centros = new Set<string | null>();
      for (const { asiento } of await asientosDelPago(
        tx2,
        contexto.empresaId,
        entrada.pagoId,
        entrada.retenciones,
        entrada.soloRetencion !== true,
      )) {
        for (const r of await tx2.asientos.distribucionDe(contexto.empresaId, asiento.id)) {
          centros.add(r.centroDeCosto);
        }
      }
      return { ok: true, valor: [...centros] };
    },

    async comprobantesImputadosPorElPagoACuenta(tx, contexto, entrada) {
      const tx2 = comoTxDeSaldos(tx);
      const comprobantes = new Set<string>();
      for (const { asiento } of await asientosDelPago(
        tx2,
        contexto.empresaId,
        entrada.pagoId,
        entrada.retenciones,
        entrada.soloRetencion !== true,
      )) {
        for (const par of await tx2.imputaciones.paresVigentesDe(contexto.empresaId, asiento.id)) {
          if (par.saldanteId !== asiento.id) continue;
          const cargo = await tx2.asientos.obtener(contexto.empresaId, par.saldadoId);
          if (
            cargo !== null &&
            (ORIGENES_DE_CARGO as readonly string[]).includes(cargo.origenTipo)
          ) {
            comprobantes.add(cargo.origenId);
          }
        }
      }
      return { ok: true, valor: [...comprobantes].sort() };
    },
  };
}
