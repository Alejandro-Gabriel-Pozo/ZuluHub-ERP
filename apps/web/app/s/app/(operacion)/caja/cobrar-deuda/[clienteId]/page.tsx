import { pantallaDeOperacion } from "../../../../../../../pantallas/operacion";
import {
  leerLaHojaDeLaDeuda,
  permisoParaCobrarDeuda,
} from "../../../../../../../servidor/cobrar-deuda";
import { errorConElPermisoQueFalta } from "../../../../../../../servidor/permisos-de-la-persona";
import { PERMISOS_PARA_VER_LA_DEUDA } from "../../../../../../../servidor/cobrar-deuda";
import { puedeAplicarSaldoAFavor } from "../../../../../../../servidor/saldo-a-favor";
import { ErrorDelDetalle } from "../../../../../../../ui/patrones/ErrorDelDetalle";
import { textosDeCobrar } from "../../../../../../../ui/plantillas/cobrar/textos-de-cobrar";
import { PantallaDeCobrarDeuda } from "../../../../../../../ui/plantillas/cuenta-corriente/PantallaDeCobrarDeuda.cliente";
import { textosDeCobrarDeuda } from "../../../../../../../ui/plantillas/cuenta-corriente/textos-de-cobrar-deuda";
import { rutaDelSaldoAFavorAlCobrar } from "../../../../../../../ui/plantillas/cuenta-corriente/rutas-de-cuenta-corriente";
import {
  buscarCobroDeDeudaAccion,
  cobrarDeudaAccion,
  cobroRecienteAccion,
  previsualizarDeudaAccion,
} from "../../../../acciones-de-cobrar-deuda";

type PropsDePagina = Readonly<{
  params: Promise<{ clienteId: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}>;

// `/caja/cobrar-deuda/[clienteId]`: la hoja. Del navegador viene solo el id del cliente (y, opcional, el ticket por el que se llegó, para marcarlo): el servidor valida todo contra la empresa y la
// sucursal es la de la barra.
export default async function PaginaDeCobrarDeuda({ params, searchParams }: PropsDePagina) {
  const { clienteId } = await params;
  const { ticket } = await searchParams;
  return pantallaDeOperacion(
    { titulo: "cuenta_corriente.cobrar_deuda.titulo" },
    async ({ contexto }) => {
      const respuesta = await leerLaHojaDeLaDeuda(contexto, clienteId);
      if (!respuesta.ok) {
        return (
          // Sin permiso se nombra cuál pedir (DEC-PAN-138); cualquier otro error sale como llegó.
          <ErrorDelDetalle
            error={await errorConElPermisoQueFalta(
              contexto,
              respuesta.error,
              PERMISOS_PARA_VER_LA_DEUDA,
            )}
          />
        );
      }
      const permiso = await permisoParaCobrarDeuda(contexto);
      const aplica = await puedeAplicarSaldoAFavor(contexto);
      return (
        <PantallaDeCobrarDeuda
          // Cada cliente que se abre es un intento nuevo: la clave del formulario no se arrastra.
          key={clienteId}
          hoja={respuesta.dato}
          textos={textosDeCobrarDeuda()}
          textosDeCobrar={textosDeCobrar()}
          puedeCobrar={permiso.puede}
          motivoSinPermiso={permiso.motivo}
          cobrar={cobrarDeudaAccion}
          previsualizar={previsualizarDeudaAccion}
          buscarElCobro={buscarCobroDeDeudaAccion}
          // Identificadores opacos: otro usuario en el mismo dispositivo no lee ni reintenta el intento ajeno.
          intentoDe={`${contexto.empresaId}:${contexto.personaId ?? ""}:${clienteId}`}
          cobroReciente={cobroRecienteAccion}
          hrefDeAplicarSaldo={aplica ? rutaDelSaldoAFavorAlCobrar(clienteId) : null}
          ticketId={typeof ticket === "string" ? ticket : undefined}
        />
      );
    },
  );
}
