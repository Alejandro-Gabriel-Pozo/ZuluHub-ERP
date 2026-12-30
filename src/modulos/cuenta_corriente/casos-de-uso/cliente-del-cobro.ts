import type { ContextoOperativo } from "../../../contexto/contexto";
import {
  importeAJson,
  importeCero,
  type Importe,
  type ImporteJson,
} from "../../../primitivas/dinero/importe";
import { ARS } from "../../../primitivas/dinero/moneda";
import { err, ok, type Resultado } from "../../../primitivas/resultado/resultado";
import { esUuidCanonico } from "../../../primitivas/identificadores/marca";
import type { TxDeCuentaCorriente } from "./contrato";

export type SalidaDeCobrarACuenta = Readonly<{
  /** El ingreso de dinero de Caja: el origen de los asientos y lo que identifica a la cobranza para anularla. */
  ingresoId: string;
  total: ImporteJson;
  /** Cuánto se imputó a la deuda y a qué cargos, lo más antiguo primero. */
  imputado: ImporteJson;
  imputaciones: readonly Readonly<{ cargoId: string; importe: ImporteJson }>[];
  /** Lo que quedó a favor del cliente (cero si no sobró). */
  aFavor: ImporteJson;
  yaExistia: boolean;
  /** Solo en una seña: su asiento en la cuenta del cliente. */
  asientoDeSenaId?: string;
}>;

/** A quién se le puede cobrar. `TAMBIEN_ALTA_RAPIDA` vale solo para una seña (acta A-94, punto 11): el huésped cargado al paso, sin rol de cliente. */
export type QuienPuedeCobrarse = "CLIENTE_IDENTIFICADO" | "TAMBIEN_ALTA_RAPIDA";

/**
 * El cliente de la cobranza (CC-015 del dueño): existe en la empresa (si no, `CLIENTE_NO_ENCONTRADO`: otra empresa es inexistente), está activo, no es un atajo y tiene el rol de cliente activo
 * (si no, `CLIENTE_NO_IDENTIFICADO`). Con `admiteAltaRapida` no pide ni el atajo ni el rol; sí que esté activo y con nombre. Devuelve el nombre con que Caja anota quién pagó.
 * Con `admiteDeBaja` (cobrar lo que debe) entra también el desactivado, y lo dice en `deBaja`: puede pagar, no puede tomar deuda ni dejar plata a favor, y no se lo reactiva (DEC-CCL-056).
 */
export async function clienteIdentificado(
  tx: TxDeCuentaCorriente,
  contexto: ContextoOperativo,
  clienteId: string,
  admiteAltaRapida: boolean,
  admiteDeBaja = false,
): Promise<
  Resultado<
    Readonly<{ nombre: string; deBaja: boolean }>,
    "CLIENTE_NO_ENCONTRADO" | "CLIENTE_NO_IDENTIFICADO"
  >
> {
  if (!esUuidCanonico(clienteId)) return err("CLIENTE_NO_ENCONTRADO");
  const parte = await tx.partes.obtener(contexto.empresaId, clienteId);
  if (parte === null) return err("CLIENTE_NO_ENCONTRADO");
  const deBaja = parte.estado === "INACTIVA";
  if ((parte.estado !== "ACTIVA" && !(deBaja && admiteDeBaja)) || parte.nombre === null) {
    return err("CLIENTE_NO_IDENTIFICADO");
  }
  const nombre = parte.apellido === null ? parte.nombre : `${parte.nombre} ${parte.apellido}`;
  if (admiteAltaRapida) return ok({ nombre, deBaja });
  if (parte.esAtajo) return err("CLIENTE_NO_IDENTIFICADO");
  const roles = await tx.partes.rolesDe(contexto.empresaId, [clienteId]);
  if (!roles.some((r) => r.rol === "CUSTOMER" && r.activo)) return err("CLIENTE_NO_IDENTIFICADO");
  return ok({ nombre, deBaja });
}

/** La seña no salda deuda ni queda como saldo a favor: todo el total es la seña. */
export function salidaDeLaSena(
  ingresoId: string,
  total: Importe,
  yaExistia: boolean,
  asientoDeSenaId: string,
): SalidaDeCobrarACuenta {
  const cero = importeAJson(importeCero(ARS));
  return {
    ingresoId,
    total: importeAJson(total),
    imputado: cero,
    imputaciones: [],
    aFavor: cero,
    yaExistia,
    asientoDeSenaId,
  };
}
