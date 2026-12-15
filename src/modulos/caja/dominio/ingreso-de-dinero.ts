import { importeATexto, type Importe, type ImporteJson } from "../../../primitivas/dinero/importe";
import { tipoAdmitido } from "../../../primitivas/identificacion/exigencia-de-tercero";
import {
  terceroDesdeEntrada,
  type ErrorDeTercero,
  type TerceroIdentificado,
} from "../../../primitivas/identificacion/tercero-identificado";
import { err, ok, type Resultado } from "../../../primitivas/resultado/resultado";
import { datosEnFormaCompleta, type DatosDelCobro } from "./datos-del-cobro";
import { huellaDeCampos } from "./huella";
import { importeConRegla, importeDeEntrada, sumarImportes, type ErrorDeImporte } from "./importes";
import { conceptoDesdeTexto } from "./movimiento-de-dinero";

/**
 * El INGRESO de dinero (PR-E1; dueño, 18/11/2026 y 08/12/2026): plata que entra a la caja sin ticket ni factura (una seña, una deuda, un adelanto), con cualquier medio de la empresa y,
 * si se dice, quién pagó. Es el acto «movimiento de dinero» con sentido ENTRADA: su importe es la suma de sus cobros (de 1 a 50, uno por medio) y cada cobro lo escribe el puerto de cobrar de
 * Caja con el origen del acto. Puro: sin reloj ni azar.
 */
export const MAXIMO_DE_COBROS_DE_UN_INGRESO = 50;

export type ErrorDeIngresoDeDinero =
  ErrorDeImporte | ErrorDeTercero | "CONCEPTO_INVALIDO" | "COBROS_INVALIDOS";

export type IngresoDeDineroArmado = Readonly<{
  concepto: string | null;
  /** Solo un nombre: la entrada no admite un empleado (`tipoAdmitido("ENTRADA", …)`). `null`: no se dijo quién pagó. */
  tercero: Extract<TerceroIdentificado, { tipo: "NOMBRE" }> | null;
  /** Los importes de los cobros, en el orden del pedido (el cobro `i` es el orden `i + 1`). Positivos y en ARS. */
  importes: readonly Importe[];
  /** La suma exacta de los cobros: el importe del acto. */
  total: Importe;
}>;

/**
 * Lo que valida un ingreso antes de tocar la base: de 1 a 50 cobros con importe positivo y en ARS, el concepto («por qué se cobró», opcional y libre dentro de la lista de permitidos) y quién
 * pagó (un nombre, con las reglas del tercero; nunca un empleado). El total tiene que entrar en el tope de un importe. Que el medio exista y admita la cuenta y los datos lo decide el puerto de cobrar.
 */
export function decidirIngresoDeDinero(
  entrada: Readonly<{
    concepto?: string | null | undefined;
    tercero: Readonly<{ nombre?: string | undefined; personaId?: string | undefined }> | null;
    cobros: readonly Readonly<{ importe: ImporteJson }>[];
  }>,
): Resultado<IngresoDeDineroArmado, ErrorDeIngresoDeDinero> {
  if (entrada.cobros.length < 1 || entrada.cobros.length > MAXIMO_DE_COBROS_DE_UN_INGRESO) {
    return err("COBROS_INVALIDOS");
  }
  const importes: Importe[] = [];
  for (const cobro of entrada.cobros) {
    const importe = importeDeEntrada(cobro.importe, "POSITIVO");
    if (!importe.ok) return importe;
    importes.push(importe.valor);
  }
  const total = importeConRegla(sumarImportes(importes), "POSITIVO");
  if (!total.ok) return total;
  const concepto = conceptoDesdeTexto(entrada.concepto);
  if (!concepto.ok) return concepto;
  const tercero = terceroDesdeEntrada(entrada.tercero);
  if (!tercero.ok) return tercero;
  if (tercero.valor !== null && !tipoAdmitido("ENTRADA", tercero.valor)) {
    return err("TERCERO_INVALIDO");
  }
  return ok({
    concepto: concepto.valor,
    tercero: tercero.valor as IngresoDeDineroArmado["tercero"],
    importes,
    total: total.valor,
  });
}

/**
 * La huella de un ingreso: la caja (la sesión todavía no se conoce al buscar por clave, y una repetición tras el cierre sigue siendo la misma), el concepto, quién pagó y cada cobro con su
 * medio, su cuenta, su importe y sus datos en forma completa (lo que no vino es `null`: la misma huella antes y después de decidir qué datos habilita el medio). La misma clave con otro
 * contenido es `CLAVE_REUTILIZADA`, no una repetición.
 */
export function huellaDelIngresoDeDinero(
  entrada: Readonly<{
    cajaId: string;
    concepto: string | null;
    terceroNombre: string | null;
    cobros: readonly Readonly<{
      medioDePagoId: string;
      cuentaDeCobroId: string | null;
      importe: Importe;
      datos: DatosDelCobro;
    }>[];
  }>,
): string {
  return huellaDeCampos([
    "caja.ingreso_de_dinero",
    entrada.cajaId,
    entrada.concepto,
    entrada.terceroNombre,
    entrada.cobros.length,
    ...entrada.cobros.map((c) =>
      JSON.stringify([
        c.medioDePagoId,
        c.cuentaDeCobroId,
        c.importe.moneda,
        importeATexto(c.importe),
        datosEnFormaCompleta(c.datos),
      ]),
    ),
  ]);
}

/** La clave de la anulación del cobro `orden` (desde 1) de un ingreso: derivada de la clave del pedido de anular, una por cobro. Determinística. */
export function claveDeAnulacionDeCobroDeIngreso(claveDelPedido: string, orden: number): string {
  return `ingr_a_${huellaDeCampos(["caja.ingreso_de_dinero.anulacion.cobro", claveDelPedido, orden])}`;
}
