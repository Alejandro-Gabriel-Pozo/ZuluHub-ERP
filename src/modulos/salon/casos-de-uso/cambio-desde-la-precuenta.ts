import type { ContextoOperativo } from "../../../contexto/contexto";
import { importeATexto, importeDesdeTexto, sumar } from "../../../primitivas/dinero/importe";
import { ARS } from "../../../primitivas/dinero/moneda";
import { ok, type Resultado } from "../../../primitivas/resultado/resultado";
import { huellaDeFotoDePrecuenta, huellaDeRenglones } from "../../comandas/publico";
import {
  calcularLasLineas,
  cuentaPorId,
  lineasDeCuenta,
  type Cuenta,
  type HabitacionDelTicket,
} from "../../ventas/publico";
import type { ClaseDeCuenta } from "./cuenta-de-mesa";
import type { TxDeSalon } from "./contrato";
import type { ErrorDeSalon } from "./errores";
import { fotoDeLaCuenta } from "./foto-de-la-cuenta";

type R = Resultado<boolean, ErrorDeSalon>;

/** Lo que suman HOY todas las partes de una división, cobradas o no y aun con el ticket anulado: un pago o una anulación no lo mueven. */
async function consumoDeLaDivision(
  tx: TxDeSalon,
  contexto: ContextoOperativo,
  divisionId: string,
): Promise<string> {
  const { empresaId } = contexto;
  let total = importeDesdeTexto(ARS, "0");
  for (const parte of await tx.unionesYDivisiones.partesDeDivision(empresaId, divisionId)) {
    const hija = await cuentaPorId(tx, empresaId, parte.cuentaId);
    if (hija === null || hija.estado === "ANULADA") continue;
    const vigentes = (await lineasDeCuenta(tx, empresaId, hija.id)).filter(
      (l) => l.estado === "VIGENTE",
    );
    if (vigentes.length > 0) total = sumar(total, calcularLasLineas(vigentes).total);
  }
  return importeATexto(total);
}

/**
 * Al cobrar UNA PARTE se compara solo esa parte contra el último papel que la incluyó, el suyo o el de «Toda la mesa»: lo pagado y las otras partes no
 * avisan (DEC-VEN-153). El papel de antes de dividir no tiene partes: ahí se compara el consumo de la mesa entera.
 */
async function cambioEnLaParte(
  tx: TxDeSalon,
  contexto: ContextoOperativo,
  cuenta: Cuenta,
  habitaciones: HabitacionDelTicket<TxDeSalon> | undefined,
): Promise<R> {
  const { empresaId } = contexto;
  const propia = await tx.precuentas.ultimaDeCuenta(empresaId, cuenta.id);
  const hija = await tx.unionesYDivisiones.divisionPorHija(empresaId, cuenta.id);
  const deLaMesa =
    hija === null
      ? null
      : await tx.precuentas.ultimaDeCuenta(empresaId, hija.division.cuentaMadreId);
  const mandaLaMesa =
    deLaMesa !== null && (propia === null || deLaMesa.solicitadaEn > propia.solicitadaEn);
  const ultima = mandaLaMesa ? deLaMesa : propia;
  if (ultima === null) return ok(false);
  if (mandaLaMesa && hija !== null && ultima.foto.partes.every((p) => p.titulo === null)) {
    return ok((await consumoDeLaDivision(tx, contexto, hija.division.id)) !== ultima.foto.total);
  }
  const hoy = await fotoDeLaCuenta(tx, contexto, cuenta, habitaciones);
  if (!hoy.ok) return hoy;
  const enElPapel = mandaLaMesa
    ? ultima.foto.partes.find((p) => p.titulo === cuenta.etiqueta)
    : ultima.foto.partes[0];
  return ok(
    huellaDeRenglones(hoy.valor.partes[0]?.lineas ?? []) !==
      huellaDeRenglones(enElPapel?.lineas ?? []),
  );
}

/** ¿La cuenta cambió desde la última precuenta que la incluye? Sin ninguna impresa, no. */
export async function cambioDesdeLaUltimaImpresion(
  tx: TxDeSalon,
  contexto: ContextoOperativo,
  cuenta: Cuenta,
  clase: ClaseDeCuenta,
  habitaciones: HabitacionDelTicket<TxDeSalon> | undefined,
): Promise<R> {
  if (clase.clase === "HIJA") return cambioEnLaParte(tx, contexto, cuenta, habitaciones);
  const ultima = await tx.precuentas.ultimaDeCuenta(contexto.empresaId, cuenta.id);
  if (ultima === null) return ok(false);
  const hoy = await fotoDeLaCuenta(tx, contexto, cuenta, habitaciones);
  if (!hoy.ok) return hoy;
  return ok(huellaDeFotoDePrecuenta(hoy.valor) !== ultima.huella);
}
