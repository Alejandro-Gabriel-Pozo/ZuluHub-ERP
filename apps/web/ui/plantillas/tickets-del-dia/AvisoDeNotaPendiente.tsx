import { Aviso } from "../../componentes/Aviso";
import { EnlaceDeAccion } from "../../componentes/EnlaceDeAccion";

/** «Nota de crédito pendiente» (DEC-CAJ-179) y, a quien puede verlo, el enlace al comprobante donde se hace. */
export function AvisoDeNotaPendiente({
  texto,
  enlace,
}: Readonly<{ texto: string; enlace?: Readonly<{ href: string; texto: string }> | undefined }>) {
  return (
    <Aviso
      tono="aviso"
      {...(enlace === undefined
        ? {}
        : {
            accion: (
              <EnlaceDeAccion href={enlace.href} variante="secundaria">
                {enlace.texto}
              </EnlaceDeAccion>
            ),
          })}
    >
      {texto}
    </Aviso>
  );
}
