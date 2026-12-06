import { formatearFecha, formatearImporte } from "../../../patrones/formato-fiscal";
import { nombreDe, type TipoVisible } from "../../facturacion/modelo-del-detalle";
import { numeroImpreso } from "../lista/modelo-de-lista-de-compras";
import type { TextosDeSaldos } from "./textos-de-saldos";

/**
 * El modelo de vista de las pantallas de saldos de proveedores (Compras CP-5b; maqueta `cuenta-corriente-proveedores.html`). Puro: sin React ni servidor. Lo que llega es lo que entrega la composición (importes como texto decimal en
 * pesos, fechas civiles `AAAA-MM-DD`, instantes en hora de Argentina `AAAA-MM-DDTHH:MM:SS-03:00`); acá solo se ordena, se nombra y se arma lo que se dibuja. El modelo NO decide permisos ni alcance (el servidor rechaza antes de leer) y no
 * suma plata por su cuenta salvo el total del desglose por sucursal, que se muestra tal cual da la suma. Lo que no se puede nombrar con un texto aprobado se muestra con una raya, nunca inventado. Chequeo: `test/web/modelo-de-saldos.test.ts`.
 */

// ---------- La lista de proveedores con saldo ----------

export type ProveedorConSaldoParaLaLista = Readonly<{
  proveedorId: string;
  nombre: string | null;
  aPagar: string;
  aFavor: string;
  saldo: string;
  vencido: string;
  vencidas: number;
}>;

/** Cómo se ordena la lista: por lo que se debe (por defecto) o por la cantidad de facturas vencidas. */
export type OrdenDeLaLista = "debemos" | "vencidas";

/** El orden de la dirección: solo uno de los dos; cualquier otra cosa vuelve al de por defecto (lo no permitido no pasa). */
export function ordenDeLaDireccion(valor: string | string[] | undefined): OrdenDeLaLista {
  return valor === "vencidas" ? "vencidas" : "debemos";
}

/** Centavos de un texto decimal en pesos («1234.5» → 123450n); `null` si no tiene esa forma (nunca se adivina). */
export function enCentavos(texto: string): bigint | null {
  const m = /^(-?)(\d+)(?:\.(\d{1,2}))?$/.exec(texto);
  if (m === null) return null;
  const valor = BigInt(`${m[2] ?? "0"}${(m[3] ?? "").padEnd(2, "0")}`);
  return m[1] === "-" ? -valor : valor;
}

const comoTexto = (centavos: bigint): string => {
  const negativo = centavos < 0n;
  const absoluto = negativo ? -centavos : centavos;
  const enteros = absoluto / 100n;
  const decimales = (absoluto % 100n).toString().padStart(2, "0");
  return `${negativo ? "-" : ""}${enteros.toString()}.${decimales}`;
};

const mayorPrimero = (a: bigint | null, b: bigint | null): number => {
  const x = a ?? 0n;
  const y = b ?? 0n;
  return x === y ? 0 : x > y ? -1 : 1;
};

/**
 * Ordena la lista: «Debemos» de lo que más se debe a lo que menos; «vencida» de más a menos facturas vencidas y, a igual cantidad, por lo vencido. Los empates, por nombre (los sin nombre al final) y, al final, por id: el mismo
 * orden en cada lectura. No cambia la lista recibida.
 */
export function ordenarLaLista(
  filas: readonly ProveedorConSaldoParaLaLista[],
  orden: OrdenDeLaLista,
): readonly ProveedorConSaldoParaLaLista[] {
  return [...filas].sort((a, b) => {
    const principal =
      orden === "debemos"
        ? mayorPrimero(enCentavos(a.aPagar), enCentavos(b.aPagar))
        : b.vencidas - a.vencidas || mayorPrimero(enCentavos(a.vencido), enCentavos(b.vencido));
    if (principal !== 0) return principal;
    if (a.nombre !== b.nombre) {
      if (a.nombre === null) return 1;
      if (b.nombre === null) return -1;
      return a.nombre < b.nombre ? -1 : 1;
    }
    return a.proveedorId < b.proveedorId ? -1 : a.proveedorId > b.proveedorId ? 1 : 0;
  });
}

export type FilaDeLaLista = Readonly<{
  proveedorId: string;
  nombre: string;
  debemos: string;
  /** `null` si no hay saldo a favor (se dibuja una raya). */
  aFavor: string | null;
  vencidas: number;
}>;

/** Lo que se dibuja de cada proveedor: su nombre completo (sin recortar), lo que se le debe, lo que queda a favor y cuántas facturas vencidas tiene. */
export function armarLaLista(
  filas: readonly ProveedorConSaldoParaLaLista[],
  orden: OrdenDeLaLista,
): readonly FilaDeLaLista[] {
  return ordenarLaLista(filas, orden).map((f) => ({
    proveedorId: f.proveedorId,
    nombre: f.nombre ?? "—",
    debemos: formatearImporte(f.aPagar),
    aFavor: enCentavos(f.aFavor) === 0n ? null : formatearImporte(f.aFavor),
    vencidas: f.vencidas,
  }));
}

// ---------- La cuenta de un proveedor ----------

/** «2026-12-03T09:15:00-03:00» pasa a «03/12/2026 09:15», sin pasar por `Date`: la hora ya viene en Argentina. `null` si no tiene esa forma. */
export function fechaYHoraDeArgentina(instante: string): string | null {
  const m = /^(\d{4}-\d{2}-\d{2})T(\d{2}:\d{2}):\d{2}(?:\.\d+)?-03:00$/.exec(instante);
  return m === null ? null : `${formatearFecha(m[1] ?? "")} ${m[2] ?? ""}`;
}

export type FacturaAPagarDeLaCuenta = Readonly<{
  comprobanteId: string;
  tipo: string | null;
  puntoDeVenta: number | null;
  numero: number | null;
  venceEl: string | null;
  total: string;
  pendiente: string;
  vencida: boolean;
}>;

const nombreDeLaFactura = (
  f: Pick<FacturaAPagarDeLaCuenta, "tipo" | "puntoDeVenta" | "numero">,
): string =>
  f.tipo === null || f.puntoDeVenta === null || f.numero === null
    ? "—"
    : nombreDe({}, f.tipo as TipoVisible, numeroImpreso(f.puntoDeVenta, f.numero));

export type FilaDeFacturaAPagar = Readonly<{
  comprobanteId: string;
  nombre: string;
  vence: string | null;
  vencida: boolean;
  total: string;
  pendiente: string;
}>;

/** Las facturas a pagar como las entrega el servidor (la que vence primero arriba), con el nombre armado y el vencimiento con formato. «vencida» se marca y no bloquea nada. */
export function armarLasFacturasAPagar(
  facturas: readonly FacturaAPagarDeLaCuenta[],
): readonly FilaDeFacturaAPagar[] {
  return facturas.map((f) => ({
    comprobanteId: f.comprobanteId,
    nombre: nombreDeLaFactura(f),
    vence: f.venceEl === null ? null : formatearFecha(f.venceEl),
    vencida: f.vencida,
    total: formatearImporte(f.total),
    pendiente: formatearImporte(f.pendiente),
  }));
}

export type MovimientoDeLaCuenta = Readonly<{
  asientoId: string;
  clase: string;
  naturaleza: "ORIGINAL" | "ANULACION";
  importe: string;
  saldoAcumulado: string;
  fechaNegocio: string;
  registradoEnArgentina: string;
  registradoPorCorreo: string | null;
  detalle: string | null;
  anulado: boolean;
  anula: Readonly<{ clase: string; importe: string; registradoEnArgentina: string }> | null;
  anulable: boolean;
  /** `true` solo en un reintegro vigente: `origenId` es el reintegro que se anula. */
  reintegroAnulable: boolean;
  origenTipo: string;
  origenId: string;
}>;

const ORIGEN_DE_LA_FACTURA = "compras.factura";

/** El nombre de una clase del libro con un texto ya aprobado; las que no lo tienen salen con una raya (nunca se inventa). El ajuste lo dice su signo: positivo «Debemos más», negativo «Debemos menos». */
function nombreDeLaClase(clase: string, importe: string, t: TextosDeSaldos): string {
  switch (clase) {
    case "CARGO_DE_FACTURA_DE_COMPRA":
      return t.factura;
    case "NOTA_DE_CREDITO_DE_COMPRA":
      return t.notaDeCredito;
    case "NOTA_DE_DEBITO_DE_COMPRA":
      return t.notaDeDebito;
    case "PAGO_A_PROVEEDOR":
      return t.pagos;
    case "CREDITO_A_FAVOR":
      return t.saldoAFavor;
    case "RETENCION_PRACTICADA":
      return t.retenciones;
    case "REINTEGRO_DE_PROVEEDOR":
      return t.reintegroDelProveedor;
    case "AJUSTE_DE_SALDO":
      return importe.startsWith("-") ? t.debemosMenos : t.debemosMas;
    default:
      return "—";
  }
}

export type MovimientoArmado = Readonly<{
  asientoId: string;
  /** La fecha del comprobante, con formato. */
  fecha: string;
  /** Qué es: la clase o, en el registro que anula, «Anulación · <qué anula> · <cuándo se registró>». */
  descripcion: string;
  /** El motivo (en un ajuste y en su anulación). */
  motivo: string | null;
  /** SOLO el movimiento original ya anulado; el registro que lo anula nunca lleva la marca. */
  anulado: boolean;
  /** El correo de quien lo cargó; `null` si no se pudo leer (no se muestra nada, nunca el id). */
  quien: string | null;
  /** «Registrado» + fecha y hora de Argentina; `null` si el instante no tiene la forma esperada. */
  registrado: string | null;
  importe: string;
  saldo: string;
  /** Se puede ofrecer «Anular» un ajuste: solo un ajuste vigente. */
  anulable: boolean;
  /** El reintegro vigente que se puede ofrecer «Anular» (su id); `null` si el movimiento no es uno. */
  reintegroId: string | null;
}>;

/**
 * El estado de cuenta tal cual lo entrega el servidor (en orden, con el saldo corrido real de cada movimiento): la fecha del comprobante y, aparte, quién lo cargó y cuándo se registró (hora de Argentina). Una factura de noviembre
 * cargada en diciembre muestra las dos fechas. Una factura que sigue pendiente se nombra con su tipo y número; las demás, con la clase.
 */
export function armarLosMovimientos(
  movimientos: readonly MovimientoDeLaCuenta[],
  facturas: readonly FacturaAPagarDeLaCuenta[],
  t: TextosDeSaldos,
): readonly MovimientoArmado[] {
  const facturasPorId = new Map(facturas.map((f) => [f.comprobanteId, f]));
  return movimientos.map((m) => {
    const factura =
      m.origenTipo === ORIGEN_DE_LA_FACTURA ? facturasPorId.get(m.origenId) : undefined;
    const original =
      m.anula === null
        ? null
        : `${nombreDeLaClase(m.anula.clase, m.anula.importe, t)} · ${fechaYHoraDeArgentina(m.anula.registradoEnArgentina) ?? "—"}`;
    const nombre =
      factura !== undefined && m.clase === "CARGO_DE_FACTURA_DE_COMPRA"
        ? nombreDeLaFactura(factura)
        : nombreDeLaClase(m.clase, m.importe, t);
    const cuando = fechaYHoraDeArgentina(m.registradoEnArgentina);
    return {
      asientoId: m.asientoId,
      fecha: formatearFecha(m.fechaNegocio),
      descripcion: original === null ? nombre : `${t.anulacion} · ${original}`,
      motivo: m.detalle,
      anulado: m.naturaleza === "ORIGINAL" && m.anulado,
      quien: m.registradoPorCorreo,
      registrado: cuando === null ? null : `${t.registrado} ${cuando}`,
      importe: formatearImporte(m.importe),
      saldo: formatearImporte(m.saldoAcumulado),
      anulable: m.anulable && m.naturaleza === "ORIGINAL" && !m.anulado,
      reintegroId:
        m.reintegroAnulable && m.naturaleza === "ORIGINAL" && !m.anulado ? m.origenId : null,
    };
  });
}

type FilaDelDesglose = Readonly<{ clave: string; nombre: string; saldo: string }>;
export type DesgloseArmado = Readonly<{
  filas: readonly FilaDelDesglose[];
  /** La suma de las filas, tal cual da: es exactamente el saldo (lo comprueba la prueba de paridad del servidor). */
  total: string;
}>;

/** El desglose por sucursal: el nombre de cada una («Sin sucursal (administración central)» para `null`; una sucursal que ya no se puede nombrar, una raya) y la suma exacta, con sus negativos (a favor en esa sucursal). */
export function armarElDesglose(
  sucursales: readonly Readonly<{ sucursalId: string | null; saldo: string }>[],
  nombres: ReadonlyMap<string, string>,
  t: TextosDeSaldos,
): DesgloseArmado {
  let suma = 0n;
  const filas = sucursales.map((s) => {
    suma += enCentavos(s.saldo) ?? 0n;
    return {
      clave: s.sucursalId ?? "sin-sucursal",
      nombre: s.sucursalId === null ? t.sinSucursal : (nombres.get(s.sucursalId) ?? "—"),
      saldo: formatearImporte(s.saldo),
    };
  });
  return { filas, total: formatearImporte(comoTexto(suma)) };
}
