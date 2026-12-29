import { texto } from "../../../../../../src/capacidades/vocabulario/vocabulario";
import { Aviso } from "../../../componentes/Aviso";
import { ErrorDeRespuesta } from "../../../patrones/ErrorDeRespuesta";
import { formatearImporte } from "../../../patrones/formato-fiscal";
import { Texto } from "../../../primitivas/Texto";
import { esElAvisoDeOtroPago } from "./lo-que-se-vio";
import type { ResultadoDeCuenta } from "./resultado-de-cuenta";

/** El rechazo de «Pagar a cuenta» o «Registrar anticipo». El de otro pago deja seguir: va en tono de aviso y con el importe como el resto de la pantalla. */
export function ErrorDelPago({ resultado }: Readonly<{ resultado: ResultadoDeCuenta }>) {
  if (resultado.estado !== "ERROR") return null;
  const { error } = resultado;
  if (!esElAvisoDeOtroPago(resultado)) return <ErrorDeRespuesta error={error} />;
  // El texto aprobado ya trae el «$».
  const importe = formatearImporte(String(error.parametros?.["importe"])).replace("$ ", "");
  return (
    <Aviso tono="aviso">
      <Texto>{texto({}, error.clave, { importe })}</Texto>
    </Aviso>
  );
}
