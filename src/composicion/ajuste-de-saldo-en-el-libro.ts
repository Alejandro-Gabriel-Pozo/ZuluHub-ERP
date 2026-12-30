import { importeCero, importeDesdeTexto, restar, type Importe } from "../primitivas/dinero/importe";
import { ARS } from "../primitivas/dinero/moneda";
import { esUuidCanonico } from "../primitivas/identificadores/marca";
import {
  CLASE_DEL_AJUSTE_DE_SALDO,
  CLASE_DEL_REINTEGRO,
  ORIGEN_DEL_AJUSTE_DE_SALDO,
  claveDelEspejoDelAjuste,
  idDelAjusteDeSaldo,
  type CodigoDelLibroDeProveedores,
  type LibroDeProveedores,
} from "../modulos/compras/publico";
import {
  anularAsientoEnTx,
  armarAsiento,
  conSigno,
  distribuirPorCentroDeCosto,
  registrarAsientoEnTx,
  type EntradaDeAsiento,
  type ErrorDelLibro,
} from "../modulos/saldos_de_partes/publico";
import { comoTxDeSaldos, codigoDelLibro } from "./libro-de-proveedores-apoyo";

/**
 * El ajuste manual del saldo de un proveedor en el libro de saldos (Compras CP-5): la parte del puerto `LibroDeProveedores` que asienta un `AJUSTE_DE_SALDO` (±) y lo anula con el espejo del libro. Trabaja DENTRO de la transacción de
 * Compras, que ya autorizó. El motivo va en el detalle del asiento (el libro lo exige y guarda quién y cuándo); el importe es `bigint` en centavos y la distribución por sucursal sale de los porcentajes con la regla del libro
 * (`distribuirPorCentroDeCosto`: el centavo va al mayor resto, después al de mayor importe y después al orden fijo).
 */
type Parte = Pick<LibroDeProveedores, "registrarAjusteDeSaldo" | "anularAjusteDeSaldo">;

/** Un detalle (el motivo) que el libro rechaza es un motivo inválido para quien pide; el resto de los rechazos del libro salen como siempre. */
function codigoDelAjuste(error: ErrorDelLibro): CodigoDelLibroDeProveedores {
  if (error === "DETALLE_INVALIDO" || error === "DETALLE_OBLIGATORIO") return "MOTIVO_REQUERIDO";
  if (error === "ASIENTO_YA_ANULADO") return "AJUSTE_YA_ANULADO";
  return codigoDelLibro(error);
}

export function crearLibroDelAjusteDeSaldo(): Parte {
  return {
    async registrarAjusteDeSaldo(tx, contexto, entrada) {
      const tx2 = comoTxDeSaldos(tx);
      const magnitud = importeDesdeTexto(ARS, entrada.importe);
      const pesos = (entrada.porcentajes ?? [{ sucursalId: null, porcentaje: "100.00" }]).map(
        (p) => ({
          centroDeCosto: p.sucursalId,
          pendiente: importeDesdeTexto(ARS, p.porcentaje),
        }),
      );
      const distribucion = distribuirPorCentroDeCosto({
        importe: magnitud,
        imputaciones: [],
        pendientePorCentro: pesos,
      });
      if (!distribucion.ok) return { ok: false, error: "LIBRO_DE_SALDOS_RECHAZADO" };
      const suma = entrada.direccion === "DEBEMOS_MAS";
      const importe: Importe = suma ? magnitud : restar(importeCero(ARS), magnitud);
      const id = idDelAjusteDeSaldo(entrada.clave);
      const pedido: EntradaDeAsiento = {
        parteId: entrada.proveedorId,
        sentido: "A_PAGAR",
        clase: CLASE_DEL_AJUSTE_DE_SALDO,
        importe,
        origen: { tipo: ORIGEN_DEL_AJUSTE_DE_SALDO, id, orden: 1 },
        venceEl: null,
        detalle: entrada.motivo,
        clave: id,
        hechoEn: entrada.hechoEn,
        distribucion: conSigno(distribucion.valor, suma ? "+" : "-"),
      };
      if (entrada.soloRepeticion === true) {
        const armado = armarAsiento(pedido);
        if (!armado.ok) return { ok: false, error: codigoDelAjuste(armado.error) };
        const previo = await tx2.asientos.porClave(contexto.empresaId, armado.valor.clave);
        if (previo === null) return { ok: true, valor: { asientoId: null, yaExistia: false } };
        return previo.huella === armado.valor.huella
          ? { ok: true, valor: { asientoId: previo.id, yaExistia: true } }
          : { ok: false, error: "CLAVE_REUTILIZADA" };
      }
      const r = await registrarAsientoEnTx(tx2, contexto, pedido);
      return r.ok
        ? { ok: true, valor: { asientoId: r.valor.asientoId, yaExistia: r.valor.yaExistia } }
        : { ok: false, error: codigoDelAjuste(r.error) };
    },

    async anularAjusteDeSaldo(tx, contexto, entrada) {
      const tx2 = comoTxDeSaldos(tx);
      if (!esUuidCanonico(entrada.ajusteId)) return { ok: false, error: "AJUSTE_NO_ENCONTRADO" };
      const original = await tx2.asientos.obtener(contexto.empresaId, entrada.ajusteId);
      // Solo se anula un ajuste de saldo de un proveedor: ningún otro asiento del libro (una factura, un pago) se anula por acá.
      if (
        original === null ||
        original.clase !== CLASE_DEL_AJUSTE_DE_SALDO ||
        original.sentido !== "A_PAGAR" ||
        original.naturaleza !== "ORIGINAL" ||
        original.origenTipo !== ORIGEN_DEL_AJUSTE_DE_SALDO
      ) {
        return { ok: false, error: "AJUSTE_NO_ENCONTRADO" };
      }
      // Con un reintegro vigente sobre su saldo, primero se anula el reintegro (dueño, 29/12/2026, DEC-COM-279): anular el asiento deshacería la imputación y el reintegro quedaría suelto. La lectura y la anulación van en
      // la misma transacción `serializable`: un reintegro que entra a la vez hace fallar y repetir a una de las dos.
      for (const par of await tx2.imputaciones.paresVigentesDe(contexto.empresaId, original.id)) {
        const saldado = await tx2.asientos.obtener(contexto.empresaId, par.saldadoId);
        if (saldado?.clase === CLASE_DEL_REINTEGRO) {
          return { ok: false, error: "AJUSTE_CON_REINTEGRO" };
        }
      }
      const espejo = await anularAsientoEnTx(tx2, contexto, {
        asientoId: original.id,
        detalle: entrada.motivo,
        clave: claveDelEspejoDelAjuste(entrada.clave),
      });
      return espejo.ok
        ? {
            ok: true,
            valor: {
              asientoId: espejo.valor.asientoId,
              proveedorId: original.parteId,
              yaExistia: espejo.valor.yaExistia,
            },
          }
        : { ok: false, error: codigoDelAjuste(espejo.error) };
    },
  };
}
