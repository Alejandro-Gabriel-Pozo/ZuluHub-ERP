import type { ContextoOperativo } from "../contexto/contexto";
import type { DependenciasDeReservasWeb } from "./reservas-web-listas";

/** El aviso «ya se alojó antes» con los datos del titular de la primera habitación: una ayuda, nunca bloquea ni muestra error (sin permiso o ante cualquier fallo, `false`). */
export async function yaSeAlojoElTitular(
  d: DependenciasDeReservasWeb,
  contexto: ContextoOperativo,
  sucursalId: string,
  reservaId: string,
  titular: Readonly<{
    documentoTipo: string | null;
    documentoNumero: string | null;
    telefono: string | null;
    email: string | null;
  }>,
): Promise<boolean> {
  try {
    const hecho = await d.consultas().huespedYaSeAlojo(contexto, {
      ...(titular.documentoTipo === null ? {} : { documentoTipo: titular.documentoTipo }),
      ...(titular.documentoNumero === null ? {} : { documentoNumero: titular.documentoNumero }),
      ...(titular.telefono === null ? {} : { telefono: titular.telefono }),
      ...(titular.email === null ? {} : { email: titular.email }),
      sucursalId,
      excluirReservaId: reservaId,
    });
    return hecho.ok && hecho.valor.yaSeAlojo;
  } catch {
    return false;
  }
}
