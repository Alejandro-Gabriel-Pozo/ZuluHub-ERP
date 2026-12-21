import { pantallaDeOperacion } from "../../../../../../../../pantallas/operacion";
import {
  leerLaHojaDeLaCompensacion,
  puedeCompensar,
} from "../../../../../../../../servidor/compensacion";
import { ErrorDelDetalle } from "../../../../../../../../ui/patrones/ErrorDelDetalle";
import { textosDeCobrar } from "../../../../../../../../ui/plantillas/cobrar/textos-de-cobrar";
import { PantallaDeCompensar } from "../../../../../../../../ui/plantillas/cuenta-corriente/PantallaDeCompensar.cliente";
import { rutaDeLaFichaDeCuenta } from "../../../../../../../../ui/plantillas/cuenta-corriente/rutas-de-cuenta-corriente";
import { textosDeCompensar } from "../../../../../../../../ui/plantillas/cuenta-corriente/textos-de-compensar";
import {
  anularCompensacionAccion,
  compensarCuentasAccion,
} from "../../../../../acciones-de-compensacion";

type PropsDePagina = Readonly<{ params: Promise<{ parteId: string }> }>;

// `/caja/cuenta-corriente/[parteId]/compensar`: «Compensar cuentas» (D), desde la ficha. Del navegador viene solo el id de la parte: el servidor lo valida contra la empresa y la sucursal.
// «Compensar» y «Anular» salen apagados sin `cuenta_corriente.compensar` (ayuda: el servidor decide).
export default async function PaginaDeCompensar({ params }: PropsDePagina) {
  const { parteId } = await params;
  const textos = textosDeCompensar();
  const cobrar = textosDeCobrar();
  return pantallaDeOperacion(
    { titulo: "cuenta_corriente.compensar.titulo" },
    async ({ contexto }) => {
      const respuesta = await leerLaHojaDeLaCompensacion(contexto, parteId);
      if (!respuesta.ok) return <ErrorDelDetalle error={respuesta.error} />;
      const hoja = respuesta.dato;
      return (
        <PantallaDeCompensar
          // Después de compensar o anular la página se relee: una hoja nueva es un formulario nuevo (y una clave nueva).
          key={hoja.compensaciones
            .map((c) => `${c.compensacionId}${c.anulada ? "x" : ""}`)
            .join("|")}
          hoja={hoja}
          textos={textos}
          conexion={{
            sinConexion: cobrar.noSePuedeEnviar,
            verificando: cobrar.verificando,
            enviando: cobrar.enviando,
          }}
          puedeCompensar={await puedeCompensar(contexto)}
          compensar={compensarCuentasAccion}
          anular={anularCompensacionAccion}
          hrefDeLaFicha={rutaDeLaFichaDeCuenta(parteId)}
        />
      );
    },
  );
}
