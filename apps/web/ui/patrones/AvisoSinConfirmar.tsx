import { texto } from "../../../../src/capacidades/vocabulario/vocabulario";
import { Aviso } from "../componentes/Aviso";
import { Texto } from "../primitivas/Texto";

/** Lo que se dice cuando lo mandado quedó sin confirmar por un corte (dueño, 28/12/2026; DEC-VEN-166): nunca que no se hizo. */
export function AvisoSinConfirmar() {
  return (
    <Aviso tono="aviso">
      <Texto>{texto({}, "error.envio_sin_respuesta")}</Texto>
    </Aviso>
  );
}
