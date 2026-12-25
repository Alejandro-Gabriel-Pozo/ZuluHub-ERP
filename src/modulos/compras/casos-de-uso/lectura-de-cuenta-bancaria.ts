import type { ContextoOperativo } from "../../../contexto/contexto";
import { err, ok } from "../../../primitivas/resultado/resultado";
import { hoyEnArgentina } from "../../../primitivas/tiempo/fecha-civil-hasta-hoy";
import { crearDirectorioDePartes } from "../../clientes/publico";
import { estadoDeLaCuenta, type EstadoDeLaCuenta } from "../dominio/cuenta-bancaria";
import { esUuid } from "../dominio/identificadores";
import type { CuentaGuardada } from "../persistencia/repositorio-de-cuentas-bancarias";
import { conAlcanceTotal, type RLectura } from "./lectura-de-pagos-a-cuenta";
import type { TxDeConsultasDeCompras } from "./contrato";
import { desdeContactoReciente } from "./cuentas-bancarias";

export type { EstadoDeLaCuenta };

const directorio = crearDirectorioDePartes();

/** El estado de la cuenta, sin ningún número: lo que puede leer quien no tiene el permiso de la cuenta. */
export async function estadoDeLaCuentaDentro(
  tx: TxDeConsultasDeCompras,
  contexto: ContextoOperativo,
  proveedorId: string,
): Promise<EstadoDeLaCuenta> {
  const v = await tx.cuentasBancarias.vigente(contexto.empresaId, proveedorId);
  return estadoDeLaCuenta(
    v === null ? null : { confirmada: v.confirmacion !== null, conProblema: v.problema !== null },
  );
}

export type CuentaBancariaDelProveedor = Readonly<{
  estado: EstadoDeLaCuenta;
  cuenta: CuentaGuardada | null;
  /** El CUIT del titular difiere del de la ficha del proveedor. Avisa; no traba. */
  cuitNoCoincide: boolean;
  /** Con qué se puede confirmar. `anterior`: el que había antes de un cambio reciente. `bloqueo`: por qué quien mira no puede usar ese. */
  contactos: readonly OpcionDeContacto[];
  /** Todavía no tuvo ninguna confirmación: se pide de dónde salió el contacto. */
  primeraConfirmacion: boolean;
  /** El día (hora de Argentina) en que ese mismo número ya tuvo un problema antes de esta versión, o `null`. */
  problemaAnterior: string | null;
  ultimoPago: string | null;
}>;

export type OpcionDeContacto = Readonly<{
  medio: "EMAIL" | "TELEFONO";
  contacto: string;
  anterior: boolean;
  bloqueo: "CON_ANTERIOR" | "SIN_ANTERIOR" | null;
}>;

/** Las opciones de un medio: el actual (bloqueado si quien mira lo cambió hace poco) y el anterior, si quedó guardado. */
function opcionesDe(
  medio: "EMAIL" | "TELEFONO",
  actual: string | null,
  cambio: Readonly<{ cambiado: boolean; por: readonly string[]; anterior: string | null }>,
  quienMira: string | null,
): readonly OpcionDeContacto[] {
  const bloqueado = cambio.cambiado && quienMira !== null && cambio.por.includes(quienMira);
  return [
    ...(actual === null
      ? []
      : [
          {
            medio,
            contacto: actual,
            anterior: false,
            bloqueo: !bloqueado
              ? null
              : cambio.anterior === null
                ? ("SIN_ANTERIOR" as const)
                : ("CON_ANTERIOR" as const),
          },
        ]),
    ...(cambio.cambiado && cambio.anterior !== null && cambio.anterior !== actual
      ? [{ medio, contacto: cambio.anterior, anterior: true, bloqueo: null }]
      : []),
  ];
}

/** La cuenta con sus números, para quien tiene el permiso de la cuenta y alcance sobre todas las sucursales. */
export async function cuentaBancariaDentro(
  tx: TxDeConsultasDeCompras,
  contexto: ContextoOperativo,
  proveedorId: string,
): Promise<RLectura<CuentaBancariaDelProveedor>> {
  const { empresaId } = contexto;
  return conAlcanceTotal(tx, contexto, async () => {
    if (!esUuid(proveedorId)) return err("IDENTIFICADOR_INVALIDO");
    const parte = await directorio.parteParaOperacion(tx, empresaId, proveedorId, "PROVEEDOR");
    if (!parte.ok) return err("IDENTIFICADOR_INVALIDO");
    const cuenta = await tx.cuentasBancarias.vigente(empresaId, proveedorId);
    const contactos = await directorio.contactosDe(
      tx,
      empresaId,
      proveedorId,
      desdeContactoReciente(contexto.ahora),
    );
    const documento = parte.valor.documento;
    const cuitDeLaFicha =
      documento !== null && (documento.tipo === "CUIT" || documento.tipo === "CUIL")
        ? documento.numero
        : null;
    return ok({
      estado: estadoDeLaCuenta(
        cuenta === null
          ? null
          : { confirmada: cuenta.confirmacion !== null, conProblema: cuenta.problema !== null },
      ),
      cuenta,
      cuitNoCoincide:
        cuenta !== null && cuitDeLaFicha !== null && cuitDeLaFicha !== cuenta.cuitDelTitular,
      contactos:
        contactos === null
          ? []
          : [
              ...opcionesDe("EMAIL", contactos.email, contactos.cambios.email, contexto.personaId),
              ...opcionesDe(
                "TELEFONO",
                contactos.telefono,
                contactos.cambios.telefono,
                contexto.personaId,
              ),
            ],
      primeraConfirmacion: !(await tx.cuentasBancarias.tuvoConfirmacion(empresaId, proveedorId)),
      problemaAnterior: await diaDelProblemaAnterior(tx, empresaId, cuenta),
      ultimoPago:
        cuenta === null ? null : await tx.cuentasBancarias.ultimoPagoCon(empresaId, cuenta.id),
    });
  });
}

/** Solo se avisa sobre una versión SIN problema propio cuyo número ya falló antes: el problema de la vigente ya se dice aparte. */
async function diaDelProblemaAnterior(
  tx: TxDeConsultasDeCompras,
  empresaId: ContextoOperativo["empresaId"],
  cuenta: CuentaGuardada | null,
): Promise<string | null> {
  if (cuenta === null || cuenta.problema !== null) return null;
  const cuando = await tx.cuentasBancarias.problemaAnteriorDe(
    empresaId,
    cuenta.proveedorId,
    cuenta.cbu,
  );
  if (cuando === null) return null;
  const dia = hoyEnArgentina(cuando);
  return dia.ok ? dia.valor : null;
}
