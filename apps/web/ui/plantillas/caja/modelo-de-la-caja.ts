import type { ClaveDeTexto } from "../../../../../src/capacidades/vocabulario/catalogo";
import { texto } from "../../../../../src/capacidades/vocabulario/vocabulario";
import {
  importeATexto,
  importeCero,
  importeDesdeJson,
  importeDesdeTexto,
  restar,
  sumar,
  type ImporteJson,
} from "../../../../../src/primitivas/dinero/importe";
import { ARS } from "../../../../../src/primitivas/dinero/moneda";
import type { TonoDeEstado } from "../../componentes/Insignia";
import {
  formatearFecha,
  formatearImporte,
  formatearImporteSinCortes,
} from "../../patrones/formato-fiscal";
import type { AccionesDeLaPantallaDeCaja } from "./lista-de-caja";
import { nombreDelTipo } from "./modelo-de-medios-de-pago";

/**
 * El modelo de vista de la pantalla «Caja» del mostrador (maqueta aprobada `caja.html`; `vInicio`, `movHtml` y `resumenCierre`): de lo que entrega la composición (`LaCajaParaLaPantalla`),
 * lo que se dibuja y NADA más. Puro: sin React ni servidor, sin `Number` ni `Date` para dinero o fechas (los importes son texto decimal y se operan con las primitivas de dinero; el esperado y la
 * diferencia VIENEN del servidor). La UI no importa `src/modulos`: los tipos son propios y estructurales, la composición los cumple tal cual. Los textos salen del catálogo (`caja.*`).
 * No muestra del movimiento quién lo cargó (el servidor devuelve solo el id de la persona) ni `jornadaVencida` (sin texto aprobado).
 */

type LineaEsperada = Readonly<{
  medioDePagoId: string;
  medioTipo: string;
  medioNombre: string | null;
  cuentaDeCobroId: string | null;
  cuentaNombre: string | null;
  /** `null`: conteo ciego sin confirmar (DEC-AUD-017). */
  esperado: ImporteJson | null;
}>;

export type MovimientoDeLaCaja = Readonly<{
  id: string;
  clase: string;
  /** El nombre del movimiento que decide el servidor (por su clase y, en un egreso, por su origen): ver `TEXTO_DEL_NOMBRE_DE_MOVIMIENTO`. */
  nombre: string;
  medioTipo: string;
  medioNombre: string | null;
  cuentaNombre: string | null;
  importe: ImporteJson;
  motivo: string | null;
  /** El rubro de gasto de una salida (ya con su nombre); `null` si no tiene o quien mira no puede ver rubros. */
  rubro?: string | null | undefined;
  /** Solo el cobro de un ingreso de dinero: por qué se cobró y quién pagó. */
  ingreso?: Readonly<{ concepto: string | null; quienPago: string | null }> | null | undefined;
  anuladoPor: string | null;
}>;

type SesionDeLaCaja = Readonly<{
  sesionId: string;
  abiertaPorOtraPersona: boolean;
  cierreDeOtraPersona: boolean;
  fechaDeNegocio: string;
  horaDeCorte: string;
  lineas: readonly LineaEsperada[];
  movimientos: readonly MovimientoDeLaCaja[];
  totalesPorRubro?: readonly Readonly<{ rubro: string; total: ImporteJson }>[] | undefined;
}>;

/** Una línea de una sesión ya cerrada: lo esperado se ve siempre. */
type LineaDeArqueo = Omit<LineaEsperada, "esperado"> &
  Readonly<{
    esperado: ImporteJson;
    contado: ImporteJson | null;
    conforme: boolean;
    diferencia: ImporteJson | null;
  }>;

export type UltimaSesionDeLaCaja = Readonly<{
  observacion: string | null;
  arqueo: readonly LineaDeArqueo[];
}>;

export type CajaDeLaPantalla = Readonly<{
  cajaId: string;
  nombre: string;
  estado: string;
  sesion: SesionDeLaCaja | null;
  ultimaSesion: UltimaSesionDeLaCaja | null;
}>;

/** Lo que no se puede hacer sobre la caja que abrió (o el cierre que inició) OTRA persona, con a quién pedírselo (DEC-PAN-138). `null`: se puede. */
export type BloqueosDeLaCaja = Readonly<{
  cerrar: Readonly<{ motivo: string | null }> | null;
  cancelarCierre: Readonly<{ motivo: string | null }> | null;
}>;

export const ESTADOS_DE_CAJA = {
  sinSesion: "SIN_SESION",
  abierta: "ABIERTA",
  enCierre: "EN_CIERRE",
} as const;

/**
 * El texto de cada nombre de movimiento (PR-CAJ-2, F-06): la clave de la tabla es el código que decide el servidor (`nombreDelMovimiento`, `src/modulos/caja/nombre-del-movimiento.ts`) y una prueba
 * (`test/web/nombres-de-movimiento.test.ts`) compara esta tabla con la lista cerrada del dominio: un nombre nuevo sin su texto no pasa. «Salida de dinero» reusa la clave de su pantalla.
 */
export const TEXTO_DEL_NOMBRE_DE_MOVIMIENTO = {
  FONDO_INICIAL: "caja.movimiento.fondo_inicial",
  COBRO: "caja.movimiento.cobro",
  ANULACION: "caja.movimiento.anulacion",
  INGRESO_MANUAL: "caja.movimiento.ingreso_manual",
  AJUSTE: "caja.movimiento.ajuste",
  EGRESO_MANUAL: "caja.movimiento.egreso_manual",
  PAGO_A_PROVEEDOR: "caja.movimiento.pago_a_proveedor",
  SALIDA_DE_DINERO: "caja.salida.titulo",
  DEVOLUCION: "caja.movimiento.devolucion",
  REINTEGRO_DE_PROVEEDOR: "compras.cuenta.reintegro_del_proveedor",
  ANULACION_DE_PAGO_A_PROVEEDOR: "caja.movimiento.anulacion_de_pago_a_proveedor",
  INGRESO_DE_DINERO: "caja.ingreso.titulo",
} as const satisfies Readonly<Record<string, ClaveDeTexto>>;

/**
 * El texto de un movimiento en la lista. NUNCA se muestra el código crudo (ni la clase interna): un nombre que la tabla no tiene (el servidor y la pantalla desparejos) sale vacío, no como `EGRESO_MANUAL`.
 */
export const rotuloDelMovimiento = (nombre: string): string =>
  Object.hasOwn(TEXTO_DEL_NOMBRE_DE_MOVIMIENTO, nombre)
    ? texto(
        {},
        TEXTO_DEL_NOMBRE_DE_MOVIMIENTO[nombre as keyof typeof TEXTO_DEL_NOMBRE_DE_MOVIMIENTO],
      )
    : "";

const EFECTIVO = "EFECTIVO";

/** El medio como se lee: su nombre propio si lo tiene, si no el de su tipo. */
export const rotuloDelMedio = (medioTipo: string, medioNombre: string | null): string =>
  medioNombre !== null && medioNombre !== "" ? medioNombre : nombreDelTipo(medioTipo);

/** La cuenta de cobro de un medio que no es el efectivo; sin cuenta, «Sin cuenta». El efectivo no lleva cuenta: `null`. */
export const rotuloDeLaCuenta = (medioTipo: string, cuentaNombre: string | null): string | null =>
  medioTipo === EFECTIVO
    ? null
    : cuentaNombre !== null && cuentaNombre !== ""
      ? cuentaNombre
      : texto({}, "caja.sin_cuenta");

/** Un importe (texto decimal) como «$ 1.500,00». Solo pesos en v1. */
export const importeDeLaCajaParaMostrar = (importe: ImporteJson): string =>
  formatearImporte(importe.monto);

/** «2026-11-09» pasa a «09/11/2026» (manipulación de texto, sin `Date`). */
export const fechaParaMostrar = formatearFecha;

/** La cabecera de la sesión abierta: «Jornada 09/11/2026 · Corte 00:00». */
export const cabeceraDeJornada = (fechaDeNegocio: string, horaDeCorte: string): string =>
  `${texto({}, "caja.sesion.jornada")} ${fechaParaMostrar(fechaDeNegocio)} · ${texto({}, "caja.sesion.corte")} ${horaDeCorte}`;

/** El estado de la caja: sin sesión, «Cerrada»; con sesión (también en cierre: la sesión sigue abierta hasta cerrarse), «Abierta». */
export const estadoDeLaCaja = (estado: string): Readonly<{ texto: string; tono: TonoDeEstado }> =>
  estado === ESTADOS_DE_CAJA.sinSesion
    ? { texto: texto({}, "caja.estado.cerrada"), tono: "aviso" }
    : { texto: texto({}, "caja.estado.abierta"), tono: "exito" };

/** La suma exacta (con las primitivas de dinero) de importes en pesos, como texto decimal. */
export function sumaDeImportes(importes: readonly ImporteJson[]): string {
  let suma = importeCero(ARS);
  for (const importe of importes) suma = sumar(suma, importeDesdeJson(importe));
  return importeATexto(suma);
}

/** El efectivo que debería haber: la suma de las líneas de efectivo de la sesión; el servidor ya calculó el esperado de cada línea. */
export const efectivoEsperado = (lineas: readonly LineaEsperada[]): string | null => {
  const delEfectivo = lineas.filter((l) => l.medioTipo === EFECTIVO);
  const esperados = delEfectivo.flatMap((l) => (l.esperado === null ? [] : [l.esperado]));
  return esperados.length === delEfectivo.length ? sumaDeImportes(esperados) : null;
};

/** «Efectivo: $ 1.500,00»; `null` si todavía no se puede ver (conteo ciego). */
export const textoDelEfectivo = (lineas: readonly LineaEsperada[]): string | null => {
  const esperado = efectivoEsperado(lineas);
  return esperado === null ? null : `${nombreDelTipo(EFECTIVO)}: ${formatearImporte(esperado)}`;
};

/** Qué botones de la caja se ofrecen activos: lo que el servidor deja hacer (`acciones`) y el estado de la caja. Solo una ayuda: el servidor decide al enviar. */
export type BotonesDeLaCaja = Readonly<{ abrir: boolean; cerrar: boolean }>;

export function botonesDeLaCaja(
  estado: string,
  acciones: AccionesDeLaPantallaDeCaja,
): BotonesDeLaCaja {
  const conSesion = estado === ESTADOS_DE_CAJA.abierta || estado === ESTADOS_DE_CAJA.enCierre;
  return {
    abrir: estado === ESTADOS_DE_CAJA.sinSesion && acciones.abrir,
    cerrar: conSesion && acciones.iniciarCierre,
  };
}

export type LineaDeMovimiento = Readonly<{
  id: string;
  clase: string;
  anulado: boolean;
  rubro: string | null;
  motivo: string | null;
  /** «Concepto · quién pagó» de un ingreso de dinero; `null` si no hay ninguno. */
  delIngreso: string | null;
  /** «Efectivo» o «Tarjeta de débito · Posnet 1». */
  detalle: string;
  importe: string;
}>;

/** «Concepto · quién pagó» de un ingreso de dinero, con lo que haya; `null` si no es un ingreso o no se dijo nada. */
export const datosDelIngreso = (
  ingreso: Readonly<{ concepto: string | null; quienPago: string | null }> | null | undefined,
): string | null => [ingreso?.concepto, ingreso?.quienPago].filter(Boolean).join(" · ") || null;

/** Una línea de la lista de movimientos de la jornada (solo lectura). Marca el anulado, lleva la cuenta de un medio que no es efectivo y el motivo si hay. */
export function lineaDeMovimiento(m: MovimientoDeLaCaja): LineaDeMovimiento {
  const cuenta = rotuloDeLaCuenta(m.medioTipo, m.cuentaNombre);
  const medio = rotuloDelMedio(m.medioTipo, m.medioNombre);
  return {
    id: m.id,
    clase: rotuloDelMovimiento(m.nombre),
    anulado: m.anuladoPor !== null,
    rubro: m.rubro ?? null,
    motivo: m.motivo,
    delIngreso: datosDelIngreso(m.ingreso),
    detalle: cuenta === null ? medio : `${medio} · ${cuenta}`,
    importe: importeDeLaCajaParaMostrar(m.importe),
  };
}

export type TotalParaMostrar = Readonly<{ clave: string; rotulo: string; importe: string }>;

/**
 * El total por medio (y cuenta) de la sesión abierta: lo esperado de cada línea, que calcula el servidor sobre todos los movimientos. Con solo efectivo no se dibuja: ya está arriba
 * («Efectivo: $ …») y repetirlo no agrega nada.
 */
export function totalesPorMedio(lineas: readonly LineaEsperada[]): readonly TotalParaMostrar[] {
  if (lineas.every((l) => l.medioTipo === EFECTIVO)) return [];
  return lineas.flatMap((l) => {
    if (l.esperado === null) return [];
    const cuenta = rotuloDeLaCuenta(l.medioTipo, l.cuentaNombre);
    const medio = rotuloDelMedio(l.medioTipo, l.medioNombre);
    return {
      clave: `${l.medioDePagoId}:${l.cuentaDeCobroId ?? ""}`,
      rotulo: cuenta === null ? medio : `${medio} · ${cuenta}`,
      importe: importeDeLaCajaParaMostrar(l.esperado),
    };
  });
}

/** La diferencia contra lo esperado: en rojo si falta, en aviso si sobra, sin tono si es cero. `null` si no hay. */
export function tonoDeLaDiferencia(diferencia: string | null): "peligro" | "aviso" | null {
  if (diferencia === null) return null;
  const cantidad = importeDesdeTexto(ARS, diferencia).unidades;
  if (cantidad < 0n) return "peligro";
  return cantidad > 0n ? "aviso" : null;
}

/** Contado menos esperado, exacto, como texto decimal; `null` si no hay contado. */
export function diferenciaDe(contado: string | null, esperado: string): string | null {
  return contado === null
    ? null
    : importeATexto(restar(importeDesdeTexto(ARS, contado), importeDesdeTexto(ARS, esperado)));
}

export type FilaDeResumen = Readonly<{
  clave: string;
  titulo: string;
  cuenta: string | null;
  /** «Conforme», lo contado o «Sin declarar». */
  principal: string;
  /** «Esperado $ x» y, si no es conforme y hay contado, «· Diferencia $ y». */
  secundaria: string;
  tonoDeLaDiferencia: "peligro" | "aviso" | null;
}>;

/** El resumen de la última sesión cerrada (`resumenCierre`): una fila por medio y cuenta, la observación si hay. */
export function resumenDeLaUltimaSesion(u: UltimaSesionDeLaCaja): Readonly<{
  filas: readonly FilaDeResumen[];
  observacion: string | null;
}> {
  const filas = u.arqueo.map((l) => {
    // Sin cortes entre «$» y la cifra: a 360 px el renglón se parte entre los dos datos, no dentro de un importe.
    const esperado = `${texto({}, "caja.arqueo.esperado")} ${formatearImporteSinCortes(l.esperado.monto)}`;
    const dif =
      l.conforme || l.diferencia === null
        ? null
        : `${texto({}, "caja.arqueo.diferencia")} ${formatearImporteSinCortes(l.diferencia.monto)}`;
    return {
      clave: `${l.medioDePagoId}|${l.cuentaDeCobroId ?? ""}`,
      titulo: rotuloDelMedio(l.medioTipo, l.medioNombre),
      cuenta: rotuloDeLaCuenta(l.medioTipo, l.cuentaNombre),
      principal: l.conforme
        ? texto({}, "caja.conforme")
        : l.contado === null
          ? texto({}, "caja.sin_declarar")
          : importeDeLaCajaParaMostrar(l.contado),
      secundaria: dif === null ? esperado : `${esperado} · ${dif}`,
      tonoDeLaDiferencia: l.conforme ? null : tonoDeLaDiferencia(l.diferencia?.monto ?? null),
    };
  });
  return {
    filas,
    observacion: u.observacion === "" ? null : u.observacion,
  };
}

/** Un texto de una línea que respeta el largo máximo de su dato (el largo viene de la primitiva del dato, no se escribe acá). */
export const limitarElTexto = (valor: string, largoMaximo: number): string =>
  valor.slice(0, largoMaximo);

/** ¿Se puede abrir la caja? Con el fondo inicial declarado. */
export const puedeAbrir = (fondoInicial: string): boolean => fondoInicial !== "";
