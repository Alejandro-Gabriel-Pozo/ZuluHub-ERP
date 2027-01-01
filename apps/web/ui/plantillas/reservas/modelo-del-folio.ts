import {
  texto,
  type DiccionarioResuelto,
} from "../../../../../src/capacidades/vocabulario/vocabulario";
import type {
  FolioDeLaEstadia,
  LineaDelFolio,
} from "../../../../../src/composicion/folio-de-la-estadia";
import { formatearImporte } from "../../patrones/formato-fiscal";

/** El modelo de vista de los motivos del folio abierto: solo da formato a lo que entrega el servidor (que ya recortó lo que la persona no puede ver). */
export type LineaArmada = Readonly<{
  clave: string;
  rotulo: string;
  importe: string | null;
  verFactura: Readonly<{ texto: string; href: string }> | null;
}>;

function armar(linea: LineaDelFolio, d: DiccionarioResuelto): Omit<LineaArmada, "clave"> {
  const sinEnlace = { importe: null, verFactura: null };
  switch (linea.tipo) {
    case "FALTA_COBRAR":
      return {
        ...sinEnlace,
        rotulo: texto(d, "ventas.cobro.falta_cobrar"),
        importe: formatearImporte(linea.importe),
      };
    case "A_FAVOR":
      return {
        ...sinEnlace,
        rotulo: texto(d, "reservas.folio.a_favor"),
        importe: formatearImporte(linea.importe),
      };
    case "A_CUENTA":
      return {
        rotulo:
          linea.cliente === null || linea.numero === null
            ? texto(d, "reservas.folio.pendiente_a_cuenta")
            : texto(d, "reservas.folio.factura_pendiente", {
                cliente: linea.cliente,
                numero: linea.numero,
              }),
        importe: formatearImporte(linea.importe),
        verFactura:
          linea.comprobanteId === null
            ? null
            : {
                texto: texto(d, "reservas.folio.ver_factura"),
                href: `/facturacion/comprobantes/${linea.comprobanteId}`,
              },
      };
    case "RESTO_A_CUENTA":
      return { ...sinEnlace, rotulo: texto(d, "reservas.folio.resto_a_cuenta") };
    case "SIN_PRECIO":
      return {
        ...sinEnlace,
        rotulo: texto(d, "catalogo.precio.sin_precio"),
      };
  }
}

const conClave = (lineas: readonly LineaDelFolio[], d: DiccionarioResuelto) =>
  lineas.map((l, i) => ({ clave: `${l.tipo}-${i}`, ...armar(l, d) }));

/**
 * Los motivos de una cuenta de la lista «Cuentas abiertas». Quien no ve cuentas corrientes lee primero lo que debe el huésped, aunque sea cero, para que «El resto está a cuenta» se entienda (como en «Cuenta de la estadía»).
 */
export function lineasDeLosMotivos(
  motivos: readonly LineaDelFolio[],
  d: DiccionarioResuelto = {},
): readonly LineaArmada[] {
  const faltaElDirecto =
    motivos.some((l) => l.tipo === "RESTO_A_CUENTA") &&
    !motivos.some((l) => l.tipo === "FALTA_COBRAR");
  return conClave(
    faltaElDirecto ? [{ tipo: "FALTA_COBRAR", importe: "0.00" }, ...motivos] : motivos,
    d,
  );
}

/**
 * Lo que «Cuenta de la estadía» muestra EN LUGAR del saldo: solo cuando hay algo a cuenta, porque ahí el saldo incluye lo que paga otro y se le cobraría al huésped. `null`: el saldo de siempre alcanza.
 */
export function lineasEnLugarDelSaldo(
  folio: FolioDeLaEstadia,
  d: DiccionarioResuelto = {},
): readonly LineaArmada[] | null {
  const aCuenta = folio.lineas.some((l) => l.tipo === "A_CUENTA" || l.tipo === "RESTO_A_CUENTA");
  if (!aCuenta) return null;
  const lineas: readonly LineaDelFolio[] = folio.lineas.some((l) => l.tipo === "FALTA_COBRAR")
    ? folio.lineas
    : [{ tipo: "FALTA_COBRAR", importe: "0.00" }, ...folio.lineas];
  // Las noches sin precio ya tienen su aviso en la cuenta.
  return conClave(
    lineas.filter((l) => l.tipo !== "SIN_PRECIO"),
    d,
  );
}
