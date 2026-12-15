import { pantallaDeOperacion } from "../../../../../../../../pantallas/operacion";
import {
  leerLaHojaDeLaCobranza,
  puedeCobrarACuenta,
} from "../../../../../../../../servidor/cobranza-a-cuenta";
import { ErrorDelDetalle } from "../../../../../../../../ui/patrones/ErrorDelDetalle";
import { textosDeCobrar } from "../../../../../../../../ui/plantillas/cobrar/textos-de-cobrar";
import { PantallaDeCobranzaACuenta } from "../../../../../../../../ui/plantillas/cuenta-corriente/PantallaDeCobranzaACuenta.cliente";
import { rutaDeLaFichaDeCuenta } from "../../../../../../../../ui/plantillas/cuenta-corriente/rutas-de-cuenta-corriente";
import { textosDeCobranzaACuenta } from "../../../../../../../../ui/plantillas/cuenta-corriente/textos-de-cobranza-a-cuenta";
import {
  cobrarACuentaAccion,
  previsualizarLaCobranzaAccion,
} from "../../../../../acciones-de-cobranza-a-cuenta";

type PropsDePagina = Readonly<{ params: Promise<{ parteId: string }> }>;

// `/caja/cuenta-corriente/[parteId]/cobrar-a-cuenta`: «Cobrar a cuenta» (T1b-2a; maqueta T1b-2), desde el botón de la ficha. Del navegador viene solo el id del cliente: el servidor lo valida contra la
// empresa (uno ajeno, inexistente o mal escrito es el genérico) y la sucursal es la de la barra. «Cobrar» sale apagado sin `cuenta_corriente.cobrar_a_cuenta` o sin caja abierta hoy (ayuda: el servidor decide).
export default async function PaginaDeCobranzaACuenta({ params }: PropsDePagina) {
  const { parteId } = await params;
  const textos = textosDeCobranzaACuenta();
  return pantallaDeOperacion(
    { titulo: "cuenta_corriente.cobro_a_cuenta.titulo" },
    async ({ contexto }) => {
      const respuesta = await leerLaHojaDeLaCobranza(contexto, parteId);
      if (!respuesta.ok) return <ErrorDelDetalle error={respuesta.error} />;
      return (
        <PantallaDeCobranzaACuenta
          // Cada cliente que se abre es un intento nuevo: la clave del formulario no se arrastra de uno al siguiente.
          key={respuesta.dato.cliente.id}
          hoja={respuesta.dato}
          textos={textos}
          textosDeCobrar={textosDeCobrar()}
          puedeCobrar={await puedeCobrarACuenta(contexto)}
          previsualizar={previsualizarLaCobranzaAccion}
          cobrar={cobrarACuentaAccion}
          hrefDeLaFicha={rutaDeLaFichaDeCuenta(parteId)}
        />
      );
    },
  );
}
