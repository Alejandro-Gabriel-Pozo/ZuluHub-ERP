import type { ContextoOperativo } from "../../../contexto/contexto";
import type { PersonaId, SucursalId } from "../../../primitivas/identificadores/marca";
import { accionesDeCaso } from "../../../capacidades/permisos/declaracion";
import { err, ok, type Resultado } from "../../../primitivas/resultado/resultado";
import {
  huellaDeFotoDePrecuenta,
  registrarPrecuentaEnTx,
  type SalidaDeRegistrarPrecuenta,
} from "../../comandas/publico";
import { esErrorDePersistencia } from "../../../puertos/transacciones";
import { bloquearCuentas, cuentaPorId, type Cuenta } from "../../ventas/publico";
import { armarComando, exigirAlcance, exigirClave, exigirUuid } from "./comun";
import type { DependenciasDeSalon, TxDeSalon } from "./contrato";
import { claseDeCuenta, exigirCuentaUsable, type ClaseDeCuenta } from "./cuenta-de-mesa";
import { DECLARACIONES } from "./declaraciones";
import type { ErrorDeSalon } from "./errores";
import { cuentasDelPapel, fotoDeLaCuenta } from "./foto-de-la-cuenta";

type R<S> = Resultado<S, ErrorDeSalon>;

export type EntradaDeImprimirCuenta = Readonly<{
  /** La cuenta de una mesa, la de una parte o, para «Toda la mesa», la de la mesa dividida. */
  cuentaId: string;
  claveIdempotencia: string;
  sucursalDeTrabajo: string;
}>;
export type SalidaDeImprimirCuenta = SalidaDeRegistrarPrecuenta;

export type EntradaDeRegistrarCuentaMostrada = Readonly<{
  cuentaId: string;
  sucursalDeTrabajo: string;
}>;
export type SalidaDeRegistrarCuentaMostrada = Readonly<{
  /** `true` si hay una precuenta impresa y lo que se cobraría hoy ya no es eso: se avisa, no se traba. */
  cambioDesdeQueSeImprimio: boolean;
}>;

/**
 * ¿La cuenta cambió desde la última precuenta que la incluye? La propia o, en una parte de una mesa dividida, la de «Toda la mesa» si es posterior.
 */
async function cambioDesdeLaUltimaImpresion(
  tx: TxDeSalon,
  contexto: ContextoOperativo,
  cuenta: Cuenta,
  clase: ClaseDeCuenta,
): Promise<R<boolean>> {
  const { empresaId } = contexto;
  let impresa = cuenta;
  let ultima = await tx.precuentas.ultimaDeCuenta(empresaId, cuenta.id);
  if (clase.clase === "HIJA") {
    const hija = await tx.unionesYDivisiones.divisionPorHija(empresaId, cuenta.id);
    if (hija !== null) {
      const deLaMesa = await tx.precuentas.ultimaDeCuenta(empresaId, hija.division.cuentaMadreId);
      if (deLaMesa !== null && (ultima === null || deLaMesa.solicitadaEn > ultima.solicitadaEn)) {
        const madre = await cuentaPorId(tx, empresaId, hija.division.cuentaMadreId);
        if (madre !== null) {
          impresa = madre;
          ultima = deLaMesa;
        }
      }
    }
  }
  if (ultima === null) return ok(false);
  const hoy = await fotoDeLaCuenta(tx, contexto, impresa);
  if (!hoy.ok) return hoy;
  return ok(huellaDeFotoDePrecuenta(hoy.valor) !== ultima.huella);
}

/** La cuenta abierta de la mesa (o de una parte, o la de la mesa dividida), BLOQUEADA y de la sucursal con la que se trabaja. */
async function cuentaQueSeMuestra(
  tx: TxDeSalon,
  contexto: ContextoOperativo,
  entrada: EntradaDeRegistrarCuentaMostrada,
): Promise<R<Readonly<{ cuenta: Cuenta; clase: ClaseDeCuenta }>>> {
  const ids = exigirUuid(entrada.cuentaId);
  if (!ids.ok) return ids;
  // El mismo bloqueo que toma quien quita, divide o cobra: mostrar y quitar a la vez se turnan.
  const [cuenta] = await bloquearCuentas(tx, contexto.empresaId, [entrada.cuentaId]);
  if (cuenta === undefined) return err("CUENTA_NO_ENCONTRADA");
  const alcance = await exigirAlcance(tx, contexto, cuenta.sucursalId);
  if (!alcance.ok) return alcance;
  if (entrada.sucursalDeTrabajo !== cuenta.sucursalId) return err("CUENTA_NO_ENCONTRADA");
  const clase = await claseDeCuenta(tx, contexto, cuenta);
  if (clase.clase !== "RESERVA_DE_DIVISION") {
    const usable = exigirCuentaUsable(clase, true);
    if (!usable.ok) return usable;
  }
  return ok({ cuenta, clase });
}

/** Deja la marca en la cuenta y, si es la de una mesa dividida, en cada una de sus partes. La primera de cada origen queda; repetir no la pisa. */
async function marcarEnTx(
  tx: TxDeSalon,
  contexto: ContextoOperativo,
  persona: PersonaId,
  cuenta: Cuenta,
  clase: ClaseDeCuenta,
  origen: "PANTALLA" | "IMPRESION",
): Promise<void> {
  const marca = (cuentaId: string, sucursalId: SucursalId) =>
    tx.cuentasMostradas.registrar(contexto.empresaId, {
      cuentaId,
      sucursalId,
      origen,
      por: persona,
      en: contexto.ahora,
    });
  await marca(cuenta.id, cuenta.sucursalId);
  if (clase.clase === "RESERVA_DE_DIVISION") {
    for (const parte of await cuentasDelPapel(tx, contexto, cuenta, clase)) {
      await marca(parte.cuenta.id, parte.cuenta.sucursalId);
    }
  }
}

/**
 * `imprimirCuenta` (dueño, 25/12/2026; DEC-VEN-150): la precuenta. No cobra, no cierra la mesa, no toca stock ni caja y no es un comprobante: guarda la
 * foto de lo que se cobraría HOY, crea su trabajo de impresión y deja la cuenta como mostrada. El doble clic (misma clave) devuelve lo mismo.
 */
async function imprimir(
  tx: TxDeSalon,
  contexto: ContextoOperativo,
  persona: PersonaId,
  entrada: EntradaDeImprimirCuenta,
): Promise<R<SalidaDeImprimirCuenta>> {
  const clave = exigirClave(entrada.claveIdempotencia);
  if (!clave.ok) return clave;
  const mostrada = await cuentaQueSeMuestra(tx, contexto, entrada);
  if (!mostrada.ok) return mostrada;
  const { cuenta, clase } = mostrada.valor;
  // La repetición se resuelve antes de mirar el estado: perdida la respuesta, la cuenta ya puede estar cobrada.
  const repetida = await tx.precuentas.porClave(contexto.empresaId, entrada.claveIdempotencia);
  if (repetida !== null) {
    return registrarPrecuentaEnTx(tx, contexto, persona, {
      claveIdempotencia: entrada.claveIdempotencia,
      sucursalId: cuenta.sucursalId,
      cuentaId: cuenta.id,
      foto: repetida.foto,
    });
  }
  if (cuenta.estado !== "ABIERTA") return err("CUENTA_NO_ABIERTA");
  const foto = await fotoDeLaCuenta(tx, contexto, cuenta);
  if (!foto.ok) return foto;
  if (foto.valor.partes.length === 0) return err("CUENTA_SIN_PLATOS");
  const registrada = await registrarPrecuentaEnTx(tx, contexto, persona, {
    claveIdempotencia: entrada.claveIdempotencia,
    sucursalId: cuenta.sucursalId,
    cuentaId: cuenta.id,
    foto: foto.valor,
  });
  if (!registrada.ok) return registrada;
  await marcarEnTx(tx, contexto, persona, cuenta, clase, "IMPRESION");
  return registrada;
}

/** La pantalla de cobro de esa cuenta se abrió: queda como mostrada (no traba nada; solo hace que lo que se quite después quede registrado). */
async function registrarMostrada(
  tx: TxDeSalon,
  contexto: ContextoOperativo,
  persona: PersonaId,
  entrada: EntradaDeRegistrarCuentaMostrada,
): Promise<R<SalidaDeRegistrarCuentaMostrada>> {
  const mostrada = await cuentaQueSeMuestra(tx, contexto, entrada);
  if (!mostrada.ok) return mostrada;
  const { cuenta, clase } = mostrada.valor;
  if (cuenta.estado !== "ABIERTA") return ok({ cambioDesdeQueSeImprimio: false });
  const cambio = await cambioDesdeLaUltimaImpresion(tx, contexto, cuenta, clase);
  if (!cambio.ok) return cambio;
  await marcarEnTx(tx, contexto, persona, cuenta, clase, "PANTALLA");
  return ok({ cambioDesdeQueSeImprimio: cambio.valor });
}

/** Las únicas con las que pierde quien llega segundo con la misma clave o el mismo número: repetido, ve lo que guardó el primero. */
const UNICAS_DE_LA_PRECUENTA = ["precuenta_pkey", "precuenta_clave_uk", "precuenta_numero_uk"];

export function armarPrecuenta(dependencias: DependenciasDeSalon) {
  const comando = armarComando(dependencias);
  const imprimirCuenta = comando(accionesDeCaso(DECLARACIONES.imprimirCuenta), imprimir);
  return {
    /** Dos toques a la vez: la única de la base deja pasar a uno; el otro se repite una vez y recibe lo mismo (`yaExistia`), no un error. */
    async imprimirCuenta(
      contexto: ContextoOperativo,
      entrada: EntradaDeImprimirCuenta,
    ): Promise<R<SalidaDeImprimirCuenta>> {
      const primero = await imprimirCuenta(contexto, entrada);
      if (primero.ok) return primero;
      const error = primero.error;
      return esErrorDePersistencia(error) &&
        error.tipo === "Unicidad" &&
        UNICAS_DE_LA_PRECUENTA.includes(error.restriccion ?? "")
        ? imprimirCuenta(contexto, entrada)
        : primero;
    },
    registrarCuentaMostrada: comando(
      accionesDeCaso(DECLARACIONES.registrarCuentaMostrada),
      registrarMostrada,
    ),
  };
}
