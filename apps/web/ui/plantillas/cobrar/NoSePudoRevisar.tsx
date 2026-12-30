import { Aviso } from "../../componentes/Aviso";
import { Boton } from "../../componentes/Boton.cliente";
import { Texto } from "../../primitivas/Texto";
import type { TextosDeCobrar } from "./textos-de-cobrar";

/** La pantalla recargada no pudo preguntar si el cobro entró (DEC-VEN-169): no afirma nada y deja volver a preguntar. */
export function NoSePudoRevisar({
  textos,
  alReintentar,
}: Readonly<{ textos: TextosDeCobrar; alReintentar: () => void }>) {
  return (
    <Aviso
      tono="aviso"
      accion={
        <Boton variante="secundaria" alTocar={alReintentar}>
          {textos.reintentar}
        </Boton>
      }
    >
      <Texto>{textos.noSePudoRevisar}</Texto>
    </Aviso>
  );
}
