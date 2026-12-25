import type { ContextoOperativo } from "../../../contexto/contexto";
import { err, ok } from "../../../primitivas/resultado/resultado";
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
  /** Con qué se puede confirmar: los contactos de la ficha; `reciente` marca el editado hace poco. */
  contactos: readonly Readonly<{
    medio: "EMAIL" | "TELEFONO";
    contacto: string;
    reciente: boolean;
  }>[];
  ultimoPago: string | null;
}>;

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
      contactos: [
        ...(contactos?.email == null
          ? []
          : [
              {
                medio: "EMAIL" as const,
                contacto: contactos.email,
                reciente: contactos.cambiados.email,
              },
            ]),
        ...(contactos?.telefono == null
          ? []
          : [
              {
                medio: "TELEFONO" as const,
                contacto: contactos.telefono,
                reciente: contactos.cambiados.telefono,
              },
            ]),
      ],
      ultimoPago:
        cuenta === null ? null : await tx.cuentasBancarias.ultimoPagoCon(empresaId, cuenta.id),
    });
  });
}
