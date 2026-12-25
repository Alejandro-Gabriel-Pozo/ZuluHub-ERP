import type { ContextoOperativo } from "../contexto/contexto";
import type { Respuesta } from "../capacidades/experiencia/respuesta";
import type { CasosDeUsoDeSalon } from "../modulos/salon/publico";
import type { DependenciasDeRespuesta } from "./a-respuesta";
import {
  leerElPedidoDeImprimirCuenta,
  leerElPedidoDeUnaCuenta,
} from "./entradas-de-cuenta-de-mesa";
import { accionDelSalon } from "./errores-de-salon";

/**
 * La precuenta y la marca «cuenta mostrada» (dueño, 25/12/2026; DEC-VEN-150). La sucursal la pone el servidor; que la cuenta sea de ella, el permiso y lo que se imprime los decide el caso de uso
 * dentro de su transacción. No entra ni sale ningún importe: el papel lo arma el servidor y se pide como cualquier documento.
 */
export type DependenciasDePrecuentaWeb = Readonly<{
  casosDeUso: () => Pick<CasosDeUsoDeSalon, "imprimirCuenta" | "registrarCuentaMostrada">;
  respuesta: DependenciasDeRespuesta;
}>;

export type PrecuentaParaLaPantalla = Readonly<{
  precuentaId: string;
  numero: number;
  trabajoId: string;
  sinImpresora: boolean;
}>;

export function imprimirLaCuenta(
  d: DependenciasDePrecuentaWeb,
  contexto: ContextoOperativo,
  sucursalId: string,
  crudo: unknown,
): Promise<Respuesta<PrecuentaParaLaPantalla>> {
  return accionDelSalon(
    d.respuesta,
    sucursalId,
    crudo,
    leerElPedidoDeImprimirCuenta,
    (pedido) =>
      d.casosDeUso().imprimirCuenta(contexto, { ...pedido, sucursalDeTrabajo: sucursalId }),
    (s) => ({
      precuentaId: s.precuentaId,
      numero: s.numero,
      trabajoId: s.trabajoId,
      sinImpresora: s.sinImpresora,
    }),
  );
}

export function registrarLaCuentaMostrada(
  d: DependenciasDePrecuentaWeb,
  contexto: ContextoOperativo,
  sucursalId: string,
  crudo: unknown,
): Promise<Respuesta<Readonly<{ cambioDesdeQueSeImprimio: boolean }>>> {
  return accionDelSalon(
    d.respuesta,
    sucursalId,
    crudo,
    leerElPedidoDeUnaCuenta,
    (pedido) =>
      d.casosDeUso().registrarCuentaMostrada(contexto, {
        cuentaId: pedido.cuentaId,
        sucursalDeTrabajo: sucursalId,
      }),
    (s) => ({ cambioDesdeQueSeImprimio: s.cambioDesdeQueSeImprimio }),
  );
}
