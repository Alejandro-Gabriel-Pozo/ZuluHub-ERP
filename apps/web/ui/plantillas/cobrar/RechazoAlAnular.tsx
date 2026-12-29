import type { ErrorPublico } from "../../../../../src/capacidades/experiencia/respuesta";
import { texto } from "../../../../../src/capacidades/vocabulario/vocabulario";
import { Aviso } from "../../componentes/Aviso";
import { EnlaceDeAccion } from "../../componentes/EnlaceDeAccion";
import { ErrorDeRespuesta } from "../../patrones/ErrorDeRespuesta";
import { conImportesDeLaPantalla } from "../../patrones/importes-del-rechazo";
import type { AccesoALaNota } from "./acceso-a-la-nota";
import type { TextosDeCobrar } from "./textos-de-cobrar";

const enlace = (a: Readonly<{ href: string; texto: string }>) => (
  <EnlaceDeAccion href={a.href}>{a.texto}</EnlaceDeAccion>
);

/** Por qué no se anuló, con la salida que tenga esta persona: ir a compensar, ir a hacer la nota o saber a quién pedírselo. */
export function RechazoAlAnular({
  rechazo,
  textos,
  accesoACompensar,
  accesoALaNota,
}: Readonly<{
  rechazo: ErrorPublico;
  textos: TextosDeCobrar;
  accesoACompensar?: Readonly<{ href: string; texto: string }> | undefined;
  accesoALaNota?: AccesoALaNota | undefined;
}>) {
  if (accesoACompensar !== undefined && rechazo.clave === "ventas.error.venta_compensada") {
    return (
      <Aviso tono="aviso" accion={enlace(accesoACompensar)}>
        {textos.ventaCompensadaConAcceso}
      </Aviso>
    );
  }
  if (accesoALaNota !== undefined && rechazo.clave === "ventas.error.ticket_con_nota_parcial") {
    return (
      <Aviso
        tono="aviso"
        {...(accesoALaNota.enlace === undefined ? {} : { accion: enlace(accesoALaNota.enlace) })}
      >
        <p>{texto({}, rechazo.clave)}</p>
        {accesoALaNota.motivo === undefined ? null : <p>{accesoALaNota.motivo}</p>}
      </Aviso>
    );
  }
  const conImportes = conImportesDeLaPantalla(rechazo);
  // La nota en trámite es un aviso (como en la pantalla de anular el comprobante), no una falla.
  if (rechazo.clave === "error.fiscal_nota_en_tramite") {
    return (
      <Aviso tono="aviso">
        <p>{texto({}, conImportes.clave, conImportes.parametros)}</p>
      </Aviso>
    );
  }
  return <ErrorDeRespuesta error={conImportes} />;
}
