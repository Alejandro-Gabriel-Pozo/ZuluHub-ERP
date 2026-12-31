import {
  importeATexto,
  importeCero,
  importeDesdeTexto,
  restar,
  sumar,
  type Importe,
} from "../../../primitivas/dinero/importe";
import { ARS } from "../../../primitivas/dinero/moneda";
import { exactoDeImporte } from "../../../primitivas/dinero/monto-exacto";
import { err, ok, type Resultado } from "../../../primitivas/resultado/resultado";
import type { RepartoDelCargo } from "./cargo-de-factura";
import type { ImportePorAlicuota, ComprobanteCalculado } from "./comprobante";
import { leerImporte, textoDeImporte } from "./decimal";
import { camposDeHuellaDeFactura, leerFactura } from "./factura";
import type { ErrorDeFactura, FacturaPedida } from "./factura";
import { huellaDeComando } from "./huella";
import { esUuid } from "./identificadores";
import { leerPeriodo, periodoDeLaFecha } from "./periodo";
import {
  REGLA_VIGENTE,
  repartoDelGasto,
  repartirPorPorcentaje,
  repartirSegunRegla,
  type ConceptoDelGasto,
  type ImputacionPedida,
  type ReglaDeReparto,
} from "./reparto-del-gasto";

/**
 * Lo puro de registrar un GASTO «a pagar» (Compras, tramo GS-2; decisiones del dueño del 03/12/2026): leer lo que manda la pantalla como lista de PERMITIDOS, la huella del pedido y el reparto del cargo entre
 * sucursales. La factura de un gasto es la misma de Compras (`leerFactura`, `calcularComprobante`: una regla, un lugar): cada renglón es un RUBRO con su neto y su alícuota, que viaja como una línea de cantidad 1
 * (`cantidadFacturada` = «1», `precioNeto` = el neto), así el IVA y los totales salen de la misma cuenta que una factura de mercadería. Sin reloj ni azar.
 *
 * SUPUESTO (DEC-COM-031): la descripción congelada del renglón es el nombre del rubro (no hay un campo de texto libre: ningún texto aprobado lo rotula). Costo de revertir: bajo (columna `descripcion` ya existente).
 */

/** Las líneas de una factura de gasto: lo mismo que `MAXIMO_DE_LINEAS_DE_UNA_FACTURA` de la factura (el tope lo aplica `leerFactura`). */
const MAXIMO_DE_SUCURSALES_DE_LA_IMPUTACION = 100;

export type RenglonDeGastoPedido = Readonly<{
  rubroId: string;
  /** Texto decimal en pesos: el neto del renglón (sin IVA). */
  neto: string;
  /** La alícuota que elige quien carga (decisión del 12/11: el sistema no la deduce del rubro); `null` en una B o C. */
  alicuota: string | null;
}>;

export type GastoPedido = Readonly<{
  /** El período del gasto para los informes, si no es el del IVA. */
  periodoDeInformes?: string;
  /** La factura con una línea por renglón (cantidad 1, precio = neto): la forma que ya usan el cálculo y la huella de Compras. */
  factura: FacturaPedida;
  /** El rubro de cada línea de la factura, en el mismo orden. */
  rubros: readonly string[];
  /** El mes de IVA al que pertenece (`AAAA-MM-01`); `null` = el mes de la fecha del comprobante. */
  periodo: string | null;
  imputaciones: readonly ImputacionPedida[];
}>;

export type ErrorDeGasto =
  ErrorDeFactura | "RUBRO_DE_GASTO_NO_ENCONTRADO" | "IMPUTACION_INVALIDA" | ErrorDelRepartoEnRubros;

const comoRegistro = (valor: unknown): Record<string, unknown> =>
  typeof valor === "object" && valor !== null && !Array.isArray(valor)
    ? (valor as Record<string, unknown>)
    : {};

/** Los errores del reparto en rubros son propios (no el de las sucursales): la pantalla muestra cada aviso junto a lo que hay que corregir (DEC-PAN-138). */
export type ErrorDelRepartoEnRubros =
  "REPARTO_EN_RUBROS_INVALIDO" | "RUBRO_SIN_IMPORTE" | "RENGLONES_INVALIDOS";

/** Un porcentaje que es cero, escrito como se escriba. */
const PORCENTAJE_EN_CERO = /^0+(?:\.0*)?$/;

/**
 * «Repartir por porcentaje» (A-117, DEC-COM-277): con `netoARepartir`, cada renglón trae su porcentaje en lugar de su neto y el SERVIDOR calcula los netos (`repartirPorPorcentaje`), que suman exactamente lo repartido. Sin
 * `netoARepartir`, los renglones salen como vinieron. No se mezclan las dos formas y, por porcentaje, todos los renglones llevan la misma alícuota (un solo neto no dice cuánto va a cada IVA). Se guardan los netos, no los
 * porcentajes. Devuelve el neto de cada renglón en el campo `campo`.
 */
export function renglonesConSuNeto(
  netoARepartir: unknown,
  renglones: readonly unknown[],
  campo: "neto" | "precioNeto",
): Resultado<readonly Record<string, unknown>[], ErrorDelRepartoEnRubros> {
  const registros = renglones.map(comoRegistro);
  if (netoARepartir === undefined || netoARepartir === null) {
    return registros.some((r) => r["porcentaje"] !== undefined)
      ? err("RENGLONES_INVALIDOS")
      : ok(registros);
  }
  const total = typeof netoARepartir === "string" ? leerImporte(netoARepartir) : null;
  if (
    total === null ||
    total <= 0n ||
    registros.some((r) => r[campo] !== undefined) ||
    new Set(registros.map((r) => r["alicuota"] ?? null)).size > 1
  ) {
    return err("RENGLONES_INVALIDOS");
  }
  const porcentajes: string[] = [];
  for (const r of registros) {
    const porcentaje = r["porcentaje"];
    if (typeof porcentaje !== "string") return err("REPARTO_EN_RUBROS_INVALIDO");
    if (PORCENTAJE_EN_CERO.test(porcentaje)) return err("RUBRO_SIN_IMPORTE");
    porcentajes.push(porcentaje);
  }
  const partes = repartirPorPorcentaje(importeDesdeTexto(ARS, textoDeImporte(total)), porcentajes);
  if (partes === null) return err("REPARTO_EN_RUBROS_INVALIDO");
  // Con un neto chico, un porcentaje chico puede dar $ 0,00: ese rubro no lleva nada del gasto.
  if (partes.some((parte) => parte.unidades === 0n)) return err("RUBRO_SIN_IMPORTE");
  return ok(
    registros.map((r, i) => {
      const resto = { ...r };
      delete resto["porcentaje"];
      return { ...resto, [campo]: importeATexto(partes[i] ?? importeCero(ARS)) };
    }),
  );
}

export function leerGasto(valor: unknown): Resultado<GastoPedido, ErrorDeGasto> {
  const g = comoRegistro(valor);
  const crudos = g["renglones"];
  if (!Array.isArray(crudos) || crudos.length === 0) return err("LINEAS_REQUERIDAS");
  const conNeto = renglonesConSuNeto(g["netoARepartir"], crudos, "neto");
  if (!conNeto.ok) return conNeto;
  const renglones = conNeto.valor;
  const rubros: string[] = [];
  const lineas: unknown[] = [];
  for (const [i, r] of renglones.entries()) {
    const rubro = r["rubroId"];
    // Un renglón sin un rubro con forma de identificador es un rubro que no existe (el servidor lo busca después); el neto y la alícuota los valida `leerFactura`.
    if (typeof rubro !== "string" || !esUuid(rubro)) return err("RUBRO_DE_GASTO_NO_ENCONTRADO");
    rubros.push(rubro);
    lineas.push({
      renglon: i + 1,
      cantidadFacturada: "1",
      precioNeto: r["neto"],
      alicuota: r["alicuota"] ?? null,
    });
  }
  // El período del gasto lo lee este archivo (`periodo` del pedido, no de la factura): así la factura del gasto no lo trae y su huella no cambia.
  const factura = leerFactura({ ...g, lineas, periodo: undefined, netoARepartir: undefined });
  if (!factura.ok) return factura;
  const periodo = leerPeriodo(g["periodo"]);
  if (periodo === undefined) return err("PERIODO_INVALIDO");
  // El período del GASTO (para los informes) es libre: cualquier mes, antes o después (DEC-COM-280); no mueve el del IVA.
  const periodoDeInformes = leerPeriodo(g["periodoDelGasto"]);
  if (periodoDeInformes === undefined) return err("PERIODO_INVALIDO");
  const imputaciones = leerImputaciones(g["imputaciones"]);
  if (imputaciones === null) return err("IMPUTACION_INVALIDA");
  // La suma, la forma y la repetición de las filas las revisa el reparto con cero conceptos (la misma lectura que usa para repartir: una regla, un lugar).
  if (!repartoDelGasto([], imputaciones).ok) return err("IMPUTACION_INVALIDA");
  return ok({
    factura: factura.valor,
    rubros,
    periodo,
    imputaciones,
    ...(periodoDeInformes === null ? {} : { periodoDeInformes }),
  });
}

/** Las filas de imputación que manda la pantalla, como lista de permitidos (sucursal con forma de identificador o `null`, porcentaje como texto); `null` si algo no cumple. La suma y la repetición las revisa `repartoDelGasto`. */
export function leerImputaciones(valor: unknown): readonly ImputacionPedida[] | null {
  if (!Array.isArray(valor) || valor.length === 0) return null;
  if (valor.length > MAXIMO_DE_SUCURSALES_DE_LA_IMPUTACION) return null;
  const leidas: ImputacionPedida[] = [];
  for (const crudo of valor as unknown[]) {
    const i = comoRegistro(crudo);
    const sucursal = i["sucursalId"] ?? null;
    if (sucursal !== null && (typeof sucursal !== "string" || !esUuid(sucursal))) return null;
    if (typeof i["porcentaje"] !== "string") return null;
    leidas.push({ sucursalId: sucursal, porcentaje: i["porcentaje"] });
  }
  return leidas;
}

/** El período que se guarda: el pedido o, si falta, el mes de la fecha del comprobante. */
export const periodoDelGasto = (gasto: GastoPedido): string =>
  gasto.periodo ?? periodoDeLaFecha(gasto.factura.fecha);

/** La huella del pedido: la de la factura más el rubro de cada línea, el período y la imputación (otra imputación, otro pedido; el orden de las sucursales no cambia el pedido). */
export function huellaDelGasto(proveedorId: string, gasto: GastoPedido): string {
  const imputaciones = [...gasto.imputaciones]
    .map((i) => [i.sucursalId, i.porcentaje] as const)
    .sort((a, b) => `${a[0] ?? "~"}`.localeCompare(`${b[0] ?? "~"}`));
  return huellaDeComando(
    "registrar_gasto",
    [
      proveedorId,
      ...camposDeHuellaDeFactura(gasto.factura),
      JSON.stringify(gasto.rubros),
      gasto.periodo,
      JSON.stringify(imputaciones),
      ...(gasto.periodoDeInformes === undefined
        ? []
        : [`periodo-del-gasto:${gasto.periodoDeInformes}`]),
    ],
    [],
  );
}

/** Lo que hace falta de un comprobante para repartirlo: el cálculo recién hecho (`ComprobanteCalculado`) o lo guardado (la ficha lo repite con lo que leyó, así ve el mismo reparto que el libro). */
export type ConceptosDelComprobante = Readonly<{
  importesPorAlicuota: readonly ImportePorAlicuota[];
  netoGravado: string;
  noGravado: string;
  exento: string;
  tributos: readonly Readonly<{ importe: string }>[];
}>;

// ---- el reparto del cargo ------------------------------------------------------------------------------------------------------------

/** Los conceptos del comprobante que se reparten POR SEPARADO (neto e IVA de cada alícuota, no gravado, exento y cada percepción); los que valen cero no se reparten. Su suma es el total calculado. */
export function conceptosDelComprobante(
  calculado: ConceptosDelComprobante,
): readonly ConceptoDelGasto[] {
  const conceptos: ConceptoDelGasto[] = [];
  const poner = (concepto: string, texto: string) => {
    const importe = importeDesdeTexto(ARS, texto);
    if (importe.unidades > 0n) conceptos.push({ concepto, importe });
  };
  const discriminadas = calculado.importesPorAlicuota.filter(
    (i: ImportePorAlicuota) => i.alicuota !== "EXENTO" && i.alicuota !== "NO_GRAVADO",
  );
  let netoDiscriminado = importeCero(ARS);
  for (const i of discriminadas) {
    poner(`neto:${i.alicuota}`, i.neto);
    poner(`iva:${i.alicuota}`, i.iva);
    netoDiscriminado = sumar(netoDiscriminado, importeDesdeTexto(ARS, i.neto));
  }
  // Una B o C no discrimina: su neto gravado no figura por alícuota.
  poner(
    "neto",
    importeATexto(restar(importeDesdeTexto(ARS, calculado.netoGravado), netoDiscriminado)),
  );
  poner("no_gravado", calculado.noGravado);
  poner("exento", calculado.exento);
  for (const [i, t] of calculado.tributos.entries()) poner(`tributo:${i + 1}`, t.importe);
  return conceptos;
}

export type ErrorDelRepartoDelCargo = "IMPUTACION_INVALIDA" | "TOTAL_INVALIDO";

/**
 * El reparto del CARGO del gasto entre sucursales: lo que cada sucursal carga es la suma de sus conceptos (`repartoDelGasto`) y su parte de la diferencia entre el total que dice el papel y el calculado, sea del tamaño que sea (un centavo de redondeo o
 * lo que la persona confirmó). La diferencia se reparte POR PORCENTAJE con la misma regla de centavos del gasto (mayor resto; si empatan, mayor importe; si siguen, orden fijo: DEC-COM-218 y DEC-COM-287); en un gasto de la regla anterior, entera a la
 * primera. Suman exacto el total según la factura (lo exige también la base). Una sucursal que quedaría con cero no lleva fila de cargo (el libro no admite importes en cero; la imputación del gasto sí la guarda); si alguna quedara en negativo, o no
 * quedara ninguna fila, `TOTAL_INVALIDO`.
 */
export function repartoDelCargoDelGasto(
  calculado: ConceptosDelComprobante &
    Pick<ComprobanteCalculado, "totalCalculado" | "totalSegunFactura">,
  imputaciones: readonly ImputacionPedida[],
  regla: ReglaDeReparto,
): Resultado<readonly RepartoDelCargo[], ErrorDelRepartoDelCargo> {
  const partes = repartoDelGasto(conceptosDelComprobante(calculado), imputaciones, regla);
  // Los conceptos salen del cálculo (nombres únicos, sin negativos): que el reparto los rechace sería un total que no se puede repartir.
  if (!partes.ok)
    return err(partes.error === "IMPUTACION_INVALIDA" ? partes.error : "TOTAL_INVALIDO");
  const papel = importeDesdeTexto(ARS, calculado.totalSegunFactura);
  const propio = importeDesdeTexto(ARS, calculado.totalCalculado);
  const diferencia = restar(papel, propio);
  const importes: Importe[] = partes.valor.map((p) => p.total);
  if (regla === REGLA_VIGENTE) {
    // Los porcentajes como pesos; lo que se reparte es el valor absoluto (el reparto no admite negativos) y el signo se aplica después.
    const deMenos = diferencia.unidades < 0n;
    const partesDeLaDiferencia = repartirSegunRegla(
      deMenos ? restar(propio, papel) : diferencia,
      partes.valor.map((p) => exactoDeImporte(importeDesdeTexto(ARS, p.porcentaje))),
      regla,
    );
    partesDeLaDiferencia.forEach((parte, i) => {
      const actual = importes[i];
      if (actual !== undefined)
        importes[i] = deMenos ? restar(actual, parte) : sumar(actual, parte);
    });
  } else if (importes[0] !== undefined) {
    importes[0] = sumar(importes[0], diferencia);
  }
  if (importes.some((i) => i.unidades < 0n)) return err("TOTAL_INVALIDO");
  const reparto = partes.valor.flatMap((p, i) => {
    const importe = importes[i];
    return importe === undefined || importe.unidades === 0n
      ? []
      : [{ sucursalId: p.sucursalId, importe: importeATexto(importe) }];
  });
  // Sin ninguna fila (un total en cero): no hay cargo que repartir.
  return reparto.length === 0 ? err("TOTAL_INVALIDO") : ok(reparto);
}
