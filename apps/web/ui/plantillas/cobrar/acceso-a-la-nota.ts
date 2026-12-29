import { texto } from "../../../../../src/capacidades/vocabulario/vocabulario";
import { direccionDeAnular } from "../facturacion/filtros-del-listado";

/** Lo que se ofrece junto al aviso de la nota parcial: ir a hacer la nota o, sin permiso, a quién pedírselo (DEC-PAN-138). El servidor decide igual. */
export type AccesoALaNota = Readonly<{
  enlace?: Readonly<{ href: string; texto: string }>;
  motivo?: string;
}>;

export function accesoALaNotaDeCredito(
  oferta: Readonly<{ permitida: boolean; motivo: string | null }>,
  facturaId: string,
): AccesoALaNota | undefined {
  if (oferta.permitida) {
    const rotulo = texto({}, "fiscal.pantalla.detalle_anular");
    return { enlace: { href: direccionDeAnular(facturaId), texto: rotulo } };
  }
  return oferta.motivo === null ? undefined : { motivo: oferta.motivo };
}
