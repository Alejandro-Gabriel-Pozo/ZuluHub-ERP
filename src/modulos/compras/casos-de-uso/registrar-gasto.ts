import type { ContextoOperativo } from "../../../contexto/contexto";
import { sucursalId } from "../../../primitivas/identificadores/marca";
import { err, ok, type Resultado } from "../../../primitivas/resultado/resultado";
import { crearDirectorioDePartes } from "../../clientes/publico";
import {
  huellaDelGasto,
  leerGasto,
  repartoDelCargoDelGasto,
  type GastoPedido,
} from "../dominio/gasto";
import { alcanzaAlGasto } from "../dominio/alcance-del-gasto";
import { decidirPorHuella } from "../dominio/huella";
import { esUuid } from "../dominio/identificadores";
import { validarElPeriodoDelComprobante } from "../dominio/periodo";
import { REGLA_VIGENTE, repartoDelGasto } from "../dominio/reparto-del-gasto";
import { asentarElCargoDeLaFactura } from "./cargo-de-la-factura";
import { autorizar, traducir } from "./comun";
import type { DependenciasDeCompras, TxDeCompras } from "./contrato";
import type { ErrorDeCompras } from "./errores";
import { guardarGasto } from "./guardar-gasto";
import { auditoriaDeLosControles } from "./tope-de-la-diferencia";
import { exigirFacturaNueva, prepararFactura } from "./registrar-compra-apoyo";
import type { AvisoDeCompra } from "./registrar-compra-tipos";

type R<S> = Resultado<S, ErrorDeCompras>;

const directorio = crearDirectorioDePartes();

export type EntradaDeRegistrarGasto = Readonly<{
  /** Un UUID que genera la pantalla al abrir: es la idempotencia del gasto. */
  clave: string;
  proveedorId: string;
  /** La factura del gasto (`dominio/gasto.ts`): tipo, punto de venta, número, fecha, vencimiento, período, un renglón por rubro (rubro, neto, alícuota), percepciones, total según la factura, CUIT y la imputación por sucursal. */
  gasto: unknown;
}>;

/** Los avisos de un gasto: los de toda factura de Compras y el del gasto repetido (mismo proveedor, mismo total, ±7 días; no bloquea). */
export type AvisoDeGasto =
  AvisoDeCompra | Readonly<{ tipo: "GASTO_REPETIDO"; comprobanteId: string }>;

export type SalidaDeRegistrarGasto = Readonly<{
  comprobanteId: string;
  /** `true`: el mismo gasto ya estaba registrado (misma clave y mismo contenido): no se escribió ni se auditó nada. */
  yaExistia: boolean;
  avisos: readonly AvisoDeGasto[];
}>;

/**
 * Registrar un gasto «a pagar» (Compras, GS-2): la factura de un servicio o consumo (luz, alquiler, honorarios) SIN artículo ni stock, con comprobante completo, IVA por alícuota, percepciones, un rubro por renglón y el
 * reparto entre sucursales por porcentaje. Es la misma factura de Compras con otra naturaleza: las cuentas, el duplicado, el CUIT y el cargo son los de siempre. Guard `gastos.registrar` y alcance sobre TODAS las sucursales
 * (hasta GS-3 rige la regla actual de un comprobante sin recepción; falla cerrado). TODO en una transacción: proveedor (rol `PROVEEDOR`), duplicado, rubros (tomados compartidos: desactivar uno y usarlo a la vez se
 * serializan), sucursales de la empresa, comprobante, renglones, importes, tributos, imputación, auditoría `GASTO_REGISTRADO` y UN cargo en el libro con el reparto por sucursal al centavo.
 * Repetición: misma clave y misma huella devuelve lo hecho (`yaExistia`); misma clave con otro contenido, `CLAVE_REUTILIZADA`; el mismo comprobante del mismo proveedor con otra clave, `COMPROBANTE_YA_REGISTRADO` con el
 * id de la ganadora.
 */
export function armarRegistrarGasto(dependencias: DependenciasDeCompras) {
  return async function registrarGasto(
    contexto: ContextoOperativo,
    entrada: EntradaDeRegistrarGasto,
  ): Promise<R<SalidaDeRegistrarGasto>> {
    const { empresaId } = contexto;
    if (contexto.personaId === null) return err("SIN_PERMISO");
    if (!esUuid(entrada.clave) || !esUuid(entrada.proveedorId)) {
      return err("IDENTIFICADOR_INVALIDO");
    }
    const leido = leerGasto(entrada.gasto);
    if (!leido.ok) return leido;
    const huella = huellaDelGasto(entrada.proveedorId, leido.valor);

    return traducir(
      await dependencias.transacciones.ejecutar(
        { contexto },
        async (tx): Promise<R<SalidaDeRegistrarGasto>> => {
          const permiso = await autorizar(tx, contexto, dependencias.reglas, ["gastos.registrar"]);
          if (!permiso.ok) return permiso;
          // El alcance de un gasto es el de su imputación (GS-3): todas las sucursales con porcentaje, y «sin sucursal» exige TODAS. Falla cerrado.
          if (
            !alcanzaAlGasto(
              await tx.autorizacion.sucursalesDelActor(contexto),
              leido.valor.imputaciones,
            )
          ) {
            return err("SUCURSAL_FUERA_DE_ALCANCE");
          }
          const previa = await tx.comprobantesDeProveedor.porClave(empresaId, entrada.clave);
          if (previa !== null) {
            if (decidirPorHuella(previa.huella, huella) !== "REPETIDA") {
              return err("CLAVE_REUTILIZADA");
            }
            return ok({ comprobanteId: previa.id, yaExistia: true, avisos: [] });
          }
          return registrarGastoEnTx(tx, contexto, dependencias, {
            clave: entrada.clave,
            proveedorId: entrada.proveedorId,
            gasto: leido.valor,
            huella,
          });
        },
      ),
    );
  };
}

/**
 * Lo que registrar un gasto hace DENTRO de una transacción que ya autorizó, ya miró la repetición y ya comprobó el alcance. Lo usará también «Pagar ahora» (GS-3: el mismo acto con un pago adentro).
 */
export async function registrarGastoEnTx(
  tx: TxDeCompras,
  contexto: ContextoOperativo,
  dependencias: DependenciasDeCompras,
  datos: Readonly<{ clave: string; proveedorId: string; gasto: GastoPedido; huella: string }>,
): Promise<R<SalidaDeRegistrarGasto>> {
  const { empresaId } = contexto;
  if (contexto.personaId === null) return err("SIN_PERMISO");
  const persona = contexto.personaId;
  const { gasto } = datos;
  const { factura } = gasto;
  // La ventana del período (DEC-COM-056) la hace cumplir el SERVIDOR, no la pantalla: va primero, antes de leer o escribir nada, y la cubre cualquier llamador de este acto («Pagar ahora» incluido). Corre después del permiso y del alcance
  // (quien no puede registrar no se entera de la ventana) y no consume la clave: corregir el período y reenviar con la misma clave crea el gasto una sola vez.
  const ventana = validarElPeriodoDelComprobante(
    gasto.periodo ?? undefined,
    factura.fecha,
    contexto.ahora,
  );
  if (!ventana.ok) return ventana;

  const proveedor = await directorio.parteParaOperacion(
    tx,
    empresaId,
    datos.proveedorId,
    "PROVEEDOR",
  );
  if (!proveedor.ok) return err("PROVEEDOR_NO_ENCONTRADO");
  const nueva = await exigirFacturaNueva(tx, empresaId, proveedor.valor.id, factura);
  if (!nueva.ok) return nueva;

  // Los rubros, en orden fijo (dos gastos a la vez toman los mismos rubros en el mismo orden): tomados compartidos hasta el fin de la transacción.
  const nombresDeLosRubros = new Map<string, string>();
  for (const rubroId of [...new Set(gasto.rubros)].sort()) {
    const rubro = await tx.rubrosDeGasto.bloquearCompartido(empresaId, rubroId);
    if (rubro === null) return err("RUBRO_DE_GASTO_NO_ENCONTRADO");
    if (!rubro.activo) return err("RUBRO_DE_GASTO_INACTIVO");
    nombresDeLosRubros.set(rubro.id, rubro.nombre);
  }
  // Las sucursales de la imputación son de la empresa y están activas («sin sucursal» no se mira).
  const partes = repartoDelGasto([], gasto.imputaciones);
  if (!partes.ok)
    return err(partes.error === "IMPUTACION_INVALIDA" ? partes.error : "TOTAL_INVALIDO");
  for (const parte of partes.valor) {
    if (parte.sucursalId === null) continue;
    const sucursal = await tx.sucursales.obtener(empresaId, sucursalId(parte.sucursalId));
    if (sucursal === null) return err("SUCURSAL_NO_ENCONTRADA");
    if (!sucursal.activa) return err("SUCURSAL_INACTIVA");
  }

  const preparada = await prepararFactura(
    tx,
    contexto,
    dependencias,
    proveedor.valor,
    factura,
    null,
    gasto.periodo,
  );
  // DEC-COM-232: una diferencia con el papel mayor que el tope no se reparte entre sucursales, ni con motivo; con una sola no hay reparto y rige el tope de siempre (motivo).
  const pasaDelTope = preparada.ok
    ? preparada.valor.tope.diferencia.estado === "FUERA_DEL_TOPE"
    : preparada.error === "MOTIVO_DE_DIFERENCIA_REQUERIDO";
  if (pasaDelTope && partes.valor.length > 1) return err("DIFERENCIA_DEL_TOTAL_NO_SE_REPARTE");
  if (!preparada.ok) return preparada;
  const reparto = repartoDelCargoDelGasto(
    preparada.valor.calculado,
    gasto.imputaciones,
    REGLA_VIGENTE,
  );
  if (!reparto.ok) return reparto;

  // El aviso de un gasto parecido se busca ANTES de escribir (no se encuentra a sí mismo) y no bloquea.
  const parecido = await tx.gastos.parecidoA(
    empresaId,
    proveedor.valor.id,
    preparada.valor.calculado.totalSegunFactura,
    factura.fecha,
  );

  const comprobanteId = await guardarGasto(tx, {
    empresaId,
    persona,
    proveedorId: proveedor.valor.id,
    clave: datos.clave,
    huella: datos.huella,
    gasto,
    preparada: preparada.valor,
    nombresDeLosRubros,
    imputaciones: partes.valor.map((p) => ({ sucursalId: p.sucursalId, porcentaje: p.porcentaje })),
  });
  await tx.auditoria.registrar({
    empresaId,
    actorPersonaId: persona,
    accion: "GASTO_REGISTRADO",
    entidad: "comprobante_de_proveedor",
    entidadId: comprobanteId,
    despues: {
      proveedorId: proveedor.valor.id,
      fechaDelComprobante: factura.fecha,
      periodo: gasto.periodo,
      renglones: factura.lineas.length,
      imputaciones: partes.valor.map((p) => ({
        sucursalId: p.sucursalId,
        porcentaje: p.porcentaje,
      })),
      totalSegunFactura: preparada.valor.calculado.totalSegunFactura,
      ...auditoriaDeLosControles(preparada.valor),
    },
  });
  // Al final: el libro toma el saldo del proveedor después del comprobante (ver `asentarElCargoDeLaFactura`).
  const cargo = await asentarElCargoDeLaFactura(tx, contexto, dependencias, {
    comprobanteId,
    proveedorId: proveedor.valor.id,
    total: preparada.valor.calculado.totalSegunFactura,
    venceEl: factura.vencimientoDePago,
    sucursalId: null,
    reparto: reparto.valor,
  });
  if (!cargo.ok) return cargo;
  const avisos: AvisoDeGasto[] = [...preparada.valor.avisos];
  if (parecido !== null) avisos.push({ tipo: "GASTO_REPETIDO", comprobanteId: parecido.id });
  return ok({ comprobanteId, yaExistia: false, avisos });
}
