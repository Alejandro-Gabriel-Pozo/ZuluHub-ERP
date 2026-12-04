import {
  importeATexto,
  importeCero,
  importeDesdeTexto,
  restar,
  sumar,
  type Importe,
} from "../primitivas/dinero/importe";
import { ARS } from "../primitivas/dinero/moneda";
import { hoyEnArgentina } from "../primitivas/tiempo/fecha-civil-hasta-hoy";
import {
  CLASE_DE_LA_RETENCION,
  CLASE_DEL_CREDITO_A_FAVOR,
  CLASE_DEL_PAGO_A_CUENTA,
  DETALLE_DE_LA_ANULACION_DEL_PAGO_A_CUENTA,
  ORDEN_DEL_EXCEDENTE,
  ORDEN_DEL_PAGO_A_CUENTA,
  ORIGEN_DE_LA_NOTA,
  ORIGEN_DEL_CARGO_DE_FACTURA,
  ORIGEN_DEL_PAGO_A_CUENTA,
  claveDeLaImputacionDelPagoACuenta,
  claveDelAsientoDelPagoACuenta,
  claveDelEspejoDelPagoACuenta,
  ordenDeLaRetencion,
  repartirElPagoACuenta,
  type CargoParaElReparto,
  type LibroDeProveedores,
} from "../modulos/compras/publico";
import {
  anularAsientoEnTx,
  cargosAbiertos,
  conSigno,
  distribuirPorCentroDeCosto,
  imputarEnTx,
  registrarAsientoEnTx,
  repartirLoMasAntiguo,
  type AsientoGuardado,
  type CentroDeCosto,
  type CargoAbierto,
  type Reparto,
  type TxDeSaldos,
} from "../modulos/saldos_de_partes/publico";
import {
  codigoDelLibro,
  comoTxDeSaldos,
  repartoContraElCargo,
  unidadesDe,
} from "./libro-de-proveedores-apoyo";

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
  | "comprobantesImputadosPorElPagoACuenta"
  | "centrosDeCostoDelPagoACuenta"
>;

const ORIGENES_DE_CARGO = [ORIGEN_DEL_CARGO_DE_FACTURA, ORIGEN_DE_LA_NOTA] as const;

/** El cargo de un comprobante: el de su factura o, si es una nota de débito (que se paga como comprobante propio), su asiento de nota. `null` si no tiene (anterior al libro). */
async function cargoDelComprobante(
  tx: TxDeSaldos,
  empresaId: Parameters<TxDeSaldos["asientos"]["porOrigen"]>[0],
  comprobanteId: string,
): Promise<AsientoGuardado | null> {
  for (const origen of ORIGENES_DE_CARGO) {
    const cargo = await tx.asientos.porOrigen(empresaId, origen, comprobanteId, 1);
    if (cargo !== null) return cargo;
  }
  return null;
}

const centavos = (texto: string): bigint => unidadesDe(importeDesdeTexto(ARS, texto));
const comoImporte = (unidades: bigint): Importe =>
  importeDesdeTexto(ARS, `${unidades / 100n}.${String(unidades % 100n).padStart(2, "0")}`);

/** Los asientos de un pago a cuenta (los que existen: el del pago y el del excedente pueden faltar), con su orden. */
async function asientosDelPago(
  tx: TxDeSaldos,
  empresaId: Parameters<TxDeSaldos["asientos"]["porOrigen"]>[0],
  pagoId: string,
  retenciones: readonly number[],
): Promise<readonly Readonly<{ orden: number; asiento: AsientoGuardado }>[]> {
  const ordenes = [
    ORDEN_DEL_PAGO_A_CUENTA,
    ORDEN_DEL_EXCEDENTE,
    ...retenciones.map(ordenDeLaRetencion),
  ];
  const encontrados: { orden: number; asiento: AsientoGuardado }[] = [];
  for (const orden of ordenes) {
    const asiento = await tx.asientos.porOrigen(empresaId, ORIGEN_DEL_PAGO_A_CUENTA, pagoId, orden);
    if (asiento !== null) encontrados.push({ orden, asiento });
  }
  return encontrados;
}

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

    async registrarPagoACuenta(tx, contexto, entrada) {
      const tx2 = comoTxDeSaldos(tx);
      const { empresaId } = contexto;
      const transferido = centavos(entrada.transferido);
      const retenciones = entrada.retenciones.map(centavos);
      const cancelado = retenciones.reduce((a, r) => a + r, transferido);

      // 1. Qué facturas y cuánto se pidió imputar. Un anticipo no imputa a nada.
      let pedidos: readonly Readonly<{ comprobanteId: string; importe: bigint }>[] = [];
      if (entrada.tipo === "PAGO") {
        if (entrada.imputaciones !== null) {
          pedidos = entrada.imputaciones.map((i) => ({
            comprobanteId: i.comprobanteId,
            importe: centavos(i.importe),
          }));
        } else {
          // «Lo más antiguo»: lo calcula el servidor entre los comprobantes que el caso de uso ya bloqueó, con lo pendiente de ahora.
          const hoy = hoyEnArgentina(contexto.ahora);
          if (!hoy.ok) return { ok: false, error: "LIBRO_DE_SALDOS_RECHAZADO" };
          const bloqueados = new Set(entrada.comprobantesBloqueados);
          const abiertos: CargoAbierto[] = [];
          const comprobantePorCargo = new Map<string, string>();
          for (const a of await cargosAbiertos(
            tx2,
            contexto,
            entrada.proveedorId,
            "A_PAGAR",
            hoy.valor,
          )) {
            const asiento = await tx2.asientos.obtener(empresaId, a.asientoId);
            if (
              asiento === null ||
              !(ORIGENES_DE_CARGO as readonly string[]).includes(asiento.origenTipo) ||
              !bloqueados.has(asiento.origenId)
            ) {
              continue;
            }
            comprobantePorCargo.set(a.asientoId, asiento.origenId);
            abiertos.push({
              id: a.asientoId,
              venceEl: a.venceEl,
              registradoEn: a.registradoEn,
              pendiente: a.pendiente,
            });
          }
          const deuda = abiertos.reduce((suma, c) => sumar(suma, c.pendiente), importeCero(ARS));
          const aRepartir = cancelado < unidadesDe(deuda) ? cancelado : unidadesDe(deuda);
          if (aRepartir > 0n) {
            const reparto = repartirLoMasAntiguo(abiertos, comoImporte(aRepartir));
            if (!reparto.ok) return { ok: false, error: "LIBRO_DE_SALDOS_RECHAZADO" };
            pedidos = reparto.valor.map((r) => ({
              comprobanteId: comprobantePorCargo.get(r.cargoId) ?? "",
              importe: unidadesDe(r.importe),
            }));
          }
        }
      }

      // 2. Lo pendiente de cada cargo, LEÍDO ahora, con los comprobantes ya bloqueados; el reparto puro decide cuánto se imputa y cuánto queda a favor.
      const cargos = new Map<string, AsientoGuardado>();
      const paraElReparto: CargoParaElReparto[] = [];
      for (const pedido of pedidos) {
        const cargo = await cargoDelComprobante(tx2, empresaId, pedido.comprobanteId);
        if (cargo === null) return { ok: false, error: "ASIENTO_DE_LA_FACTURA_NO_ENCONTRADO" };
        if (cargo.parteId !== entrada.proveedorId) {
          return { ok: false, error: "LIBRO_DE_SALDOS_RECHAZADO" };
        }
        const estado = await tx2.saldos.estadoDeAsiento(empresaId, cargo.id);
        const pendiente =
          estado === null || estado.anulado ? 0n : unidadesDe(restar(estado.tope, estado.imputado));
        cargos.set(pedido.comprobanteId, cargo);
        paraElReparto.push({
          comprobanteId: pedido.comprobanteId,
          pendiente,
          pedido: pedido.importe,
        });
      }
      const plan = repartirElPagoACuenta({ transferido, retenciones, cargos: paraElReparto });
      if (!plan.ok) return { ok: false, error: "IMPUTACIONES_EXCEDEN_LO_CANCELADO" };
      const reparto = plan.valor;
      const cargoDe = (comprobanteId: string): AsientoGuardado => {
        const cargo = cargos.get(comprobanteId);
        if (cargo === undefined)
          throw new Error("el reparto del pago apunta a un cargo que no se leyó");
        return cargo;
      };

      // 3. Los pesos del «resto» (el excedente y lo que una retención no pueda imputar): lo que se imputó a cada centro de costo; sin imputaciones, las sucursales del anticipo por partes iguales o «sin sucursal».
      const pesos = new Map<CentroDeCosto, Importe>();
      const sumarPeso = (centro: CentroDeCosto, importe: Importe): void =>
        void pesos.set(centro, sumar(pesos.get(centro) ?? importeCero(ARS), importe));
      for (const f of reparto.imputado) {
        const { reparto: porCentro } = await repartoContraElCargo(
          tx2,
          empresaId,
          cargoDe(f.comprobanteId),
          comoImporte(f.importe),
        );
        for (const r of porCentro) sumarPeso(r.centroDeCosto, r.importe);
      }
      if (pesos.size === 0) {
        for (const sucursalId of entrada.sucursalIds) sumarPeso(sucursalId, comoImporte(100n));
      }
      const pendientePorCentro = [...pesos.entries()].map(([centroDeCosto, pendiente]) => ({
        centroDeCosto,
        pendiente,
      }));

      // 4. Los asientos, en orden; cada uno se imputa antes de armar el siguiente (el reparto de lo pendiente de cada cargo ve lo ya aplicado).
      const asientos: { orden: number; clase: string; importe: bigint }[] =
        entrada.tipo === "ANTICIPO"
          ? [
              {
                orden: ORDEN_DEL_PAGO_A_CUENTA,
                clase: CLASE_DEL_CREDITO_A_FAVOR,
                importe: transferido,
              },
            ]
          : [
              {
                orden: ORDEN_DEL_PAGO_A_CUENTA,
                clase: CLASE_DEL_PAGO_A_CUENTA,
                importe: reparto.delPago,
              },
              {
                orden: ORDEN_DEL_EXCEDENTE,
                clase: CLASE_DEL_CREDITO_A_FAVOR,
                importe: reparto.excedente,
              },
            ];
      for (const [i, r] of retenciones.entries()) {
        asientos.push({
          orden: ordenDeLaRetencion(i + 1),
          clase: CLASE_DE_LA_RETENCION,
          importe: r,
        });
      }
      for (const a of asientos) {
        if (a.importe <= 0n) continue;
        const delAsiento = reparto.asignaciones.filter((x) => x.orden === a.orden);
        const heredado: Reparto[] = [];
        for (const x of delAsiento) {
          const { reparto: porCentro } = await repartoContraElCargo(
            tx2,
            empresaId,
            cargoDe(x.comprobanteId),
            comoImporte(x.importe),
          );
          heredado.push(...porCentro);
        }
        const distribucion = distribuirPorCentroDeCosto({
          importe: comoImporte(a.importe),
          imputaciones: heredado,
          pendientePorCentro,
        });
        if (!distribucion.ok) {
          throw new Error(
            `el reparto por centro de costo del pago no es válido: ${distribucion.error}`,
          );
        }
        const asiento = await registrarAsientoEnTx(tx2, contexto, {
          parteId: entrada.proveedorId,
          sentido: "A_PAGAR",
          clase: a.clase,
          // Lo que resta: el libro lo pide con el signo de su clase, y su distribución con el mismo signo.
          importe: restar(importeCero(ARS), comoImporte(a.importe)),
          origen: { tipo: ORIGEN_DEL_PAGO_A_CUENTA, id: entrada.pagoId, orden: a.orden },
          venceEl: null,
          clave: claveDelAsientoDelPagoACuenta(entrada.pagoId, a.orden),
          hechoEn: entrada.hechoEn,
          distribucion: conSigno(distribucion.valor, "-"),
        });
        if (!asiento.ok) return { ok: false, error: codigoDelLibro(asiento.error) };
        if (delAsiento.length > 0) {
          const imputacion = await imputarEnTx(tx2, contexto, {
            saldanteId: asiento.valor.asientoId,
            repartos: delAsiento.map((x) => ({
              saldadoId: cargoDe(x.comprobanteId).id,
              importe: comoImporte(x.importe),
            })),
            clave: claveDeLaImputacionDelPagoACuenta(entrada.pagoId, a.orden),
          });
          if (!imputacion.ok) return { ok: false, error: codigoDelLibro(imputacion.error) };
        }
      }
      return {
        ok: true,
        valor: {
          imputado: reparto.imputado.map((f) => ({
            comprobanteId: f.comprobanteId,
            importe: importeATexto(comoImporte(f.importe)),
          })),
          excedente: importeATexto(comoImporte(reparto.excedente + reparto.retencionAbierta)),
        },
      };
    },

    async anularPagoACuenta(tx, contexto, entrada) {
      const tx2 = comoTxDeSaldos(tx);
      const { empresaId } = contexto;
      const asientos = await asientosDelPago(tx2, empresaId, entrada.pagoId, entrada.retenciones);
      if (asientos.length === 0) return { ok: false, error: "ASIENTO_DEL_PAGO_NO_ENCONTRADO" };
      // Lo que cada asiento imputó AL PAGAR está bajo su clave de imputación; cualquier otra cosa imputada contra él es una aplicación posterior (un saldo a favor aplicado a otra factura): primero se deshace.
      for (const { orden, asiento } of asientos) {
        const propias = await tx2.imputaciones.porClave(
          empresaId,
          claveDeLaImputacionDelPagoACuenta(entrada.pagoId, orden),
        );
        for (const par of await tx2.imputaciones.paresVigentesDe(empresaId, asiento.id)) {
          if (par.saldanteId !== asiento.id) continue;
          const propio = propias
            .filter((p) => p.saldadoId === par.saldadoId)
            .reduce((suma, p) => sumar(suma, p.importe), importeCero(ARS));
          if (unidadesDe(par.importe) > unidadesDe(propio)) {
            return { ok: false, error: "ANTICIPO_APLICADO" };
          }
        }
      }
      for (const { orden, asiento } of asientos) {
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

    async centrosDeCostoDelPagoACuenta(tx, contexto, entrada) {
      const tx2 = comoTxDeSaldos(tx);
      const centros = new Set<string | null>();
      for (const { asiento } of await asientosDelPago(
        tx2,
        contexto.empresaId,
        entrada.pagoId,
        entrada.retenciones,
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
