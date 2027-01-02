import type { ConsultarElConsejo } from "./modelo-del-consejo";
import type { ReactNode } from "react";
import { Aviso } from "../../componentes/Aviso";
import { EnlaceDeAccion } from "../../componentes/EnlaceDeAccion";
import type { AvisoDeCargarReserva } from "./modelo-de-cargar-reserva";
import type { AccionDeFormulario } from "../../patrones/FormularioDeAccion.cliente";
import { FormularioDeCargarReserva } from "./FormularioDeCargarReserva.cliente";
import type { FormularioDeReservaArmado } from "./modelo-de-cargar-reserva";
import type { PedidoDelAviso } from "./modelo-del-aviso-de-huesped";
import estilos from "./Reservas.module.css";

/**
 * «Cargar reserva» (maqueta v1, DEC-RES-043): un formulario que crea UNA reserva con varias habitaciones. Sin la oferta o sin una habitación que admita algún armado activo (`formulario` en `null`)
 * no dibuja el formulario: queda el error que armó la página o el aviso de qué falta, si lo hay. La acción ya viene ligada con el id de la reserva y el de cada estadía (la página los crea por vista). El `h1` lo pone
 * el armazón. Sin textos propios: todos llegan resueltos.
 */
export function PantallaDeCargarReserva({
  formulario,
  accion,
  avisarSiYaSeAlojo,
  consultarElConsejo,
  error,
  avisos = [],
}: Readonly<{
  formulario: FormularioDeReservaArmado | null;
  accion: AccionDeFormulario;
  avisarSiYaSeAlojo: (pedido: PedidoDelAviso) => Promise<boolean>;
  consultarElConsejo?: ConsultarElConsejo | undefined;
  error?: ReactNode;
  /** Qué falta para poder cargar (ya resuelto), con su salida. */
  avisos?: readonly AvisoDeCargarReserva[];
}>) {
  return (
    <div className={estilos["raiz"]}>
      {error ?? null}
      {avisos.map((a) => (
        <Aviso
          key={a.texto}
          tono="aviso"
          accion={
            a.enlace === null ? undefined : (
              <EnlaceDeAccion variante="secundaria" href={a.enlace.href}>
                {a.enlace.texto}
              </EnlaceDeAccion>
            )
          }
        >
          {a.texto}
          {a.pedir === null ? null : ` ${a.pedir}`}
        </Aviso>
      ))}
      {formulario === null ? null : (
        <FormularioDeCargarReserva
          formulario={formulario}
          accion={accion}
          avisarSiYaSeAlojo={avisarSiYaSeAlojo}
          consultarElConsejo={consultarElConsejo}
        />
      )}
    </div>
  );
}
