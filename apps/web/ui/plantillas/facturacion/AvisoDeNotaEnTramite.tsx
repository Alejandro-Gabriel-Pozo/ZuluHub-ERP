import { texto } from "../../../../../src/capacidades/vocabulario/vocabulario";
import { EnlaceDeAccion } from "../../componentes/EnlaceDeAccion";
import { ErrorDelDetalle } from "../../patrones/ErrorDelDetalle";
import { errorDeNotaEnTramite } from "../../patrones/importes-del-rechazo";
import { direccionDelDetalle } from "./filtros-del-listado";

/** Lo que falta ya está en trámite en ARCA: se dice cuánto y cómo volver al comprobante; no se pide otra nota (DEC-PAN-138: nunca sin salida). */
export function AvisoDeNotaEnTramite({
  comprobanteId,
  importe,
}: Readonly<{ comprobanteId: string; importe: string }>) {
  return (
    <>
      <ErrorDelDetalle error={errorDeNotaEnTramite(importe)} />
      <p>
        <EnlaceDeAccion href={direccionDelDetalle(comprobanteId)}>
          {texto({}, "fiscal.pantalla.anular_volver")}
        </EnlaceDeAccion>
      </p>
    </>
  );
}
