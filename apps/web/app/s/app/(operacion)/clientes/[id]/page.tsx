import { conTitulo, pantallaDeOperacion } from "../../../../../../pantallas/operacion";
import {
  anonimizacionDisponibleEnLaWeb,
  cargarLaParte,
  nuevaClaveDeParte,
} from "../../../../../../servidor/directorio";
import { accionesDelDirectorio } from "../../../../../../servidor/ofertas-de-clientes";
import { puedeVerComprobantes } from "../../../../../../servidor/ofertas-de-facturacion";
import { texto } from "../../../../../../../../src/capacidades/vocabulario/vocabulario";
import { MOTIVOS_DE_ANONIMIZACION } from "../../../../../../../../src/modulos/clientes/publico";
import { EnlaceDeAccion } from "../../../../../../ui/componentes/EnlaceDeAccion";
import { direccionDeLosComprobantesDeUnCliente } from "../../../../../../ui/plantillas/facturacion/modelo-de-comprobantes-de-un-cliente";
import { rutaDeLaFichaDelProveedor } from "../../../../../../ui/plantillas/compras/proveedor/modelo-de-ficha-de-proveedor";
import { ErrorDelDetalle } from "../../../../../../ui/patrones/ErrorDelDetalle";
import { FormularioDeParte } from "../../../../../../ui/plantillas/clientes/FormularioDeParte.cliente";
import { HojaDeAnonimizarParte } from "../../../../../../ui/plantillas/clientes/HojaDeAnonimizarParte.cliente";
import { ofreceAnonimizar } from "../../../../../../ui/plantillas/clientes/modelo-de-anonimizar";
import { textosDeAnonimizar } from "../../../../../../ui/plantillas/clientes/textos-de-anonimizar";
import { VistaDePersonaAnonimizada } from "../../../../../../ui/plantillas/clientes/VistaDePersonaAnonimizada";
import {
  armarElFormularioDeParte,
  nombreDeLaFicha,
} from "../../../../../../ui/plantillas/clientes/modelo-de-formulario-de-parte";
import {
  anonimizarParteAccion,
  desactivarParteAccion,
  editarParteAccion,
  reactivarParteAccion,
} from "../../../acciones-de-directorio";

type PropsDePagina = Readonly<{ params: Promise<{ id: string }> }>;

// `/clientes/[id]`: la ficha de una persona o empresa, editable (maqueta `directorio.html`). El id de la dirección es lo único que viene del navegador: se busca entre las partes de la empresa;
// una que no está (ajena, inexistente, mal escrita) sale como el genérico y no dice cuál de los casos es. La versión que se vio viaja ligada a la acción: si otra persona cambió la parte
// antes, el servidor rechaza sin escribir. «Desactivar» y «Reactivar» se ofrecen según el estado y salen apagados sin el permiso. Sin el bloque «Contactos» (PR aparte).
export default async function PaginaDeLaParte({ params }: PropsDePagina) {
  const { id } = await params;
  return pantallaDeOperacion(
    { titulo: "clientes.lista.clientes_y_proveedores" },
    async ({ contexto }) => {
      const respuesta = await cargarLaParte(id);
      if (!respuesta.ok) return <ErrorDelDetalle error={respuesta.error} />;
      const ficha = respuesta.dato;
      const textos = textosDeAnonimizar({});
      // Una persona anonimizada ya no tiene datos que mostrar ni que editar: se ve como anonimizada y nada más (anonimizar no se deshace).
      if (ficha.anonimizada) {
        return conTitulo(textos.hechaTitulo, <VistaDePersonaAnonimizada textos={textos} />);
      }
      const acciones = await accionesDelDirectorio(contexto);
      // Los comprobantes de un cliente: solo para quien puede mirar comprobantes (la consulta lo vuelve a exigir) y solo si la parte es cliente.
      const verComprobantes =
        ficha.roles.includes("CUSTOMER") && (await puedeVerComprobantes(contexto));
      return conTitulo(
        nombreDeLaFicha(ficha),
        <>
          {verComprobantes ? (
            <EnlaceDeAccion
              href={direccionDeLosComprobantesDeUnCliente(ficha.id, null)}
              variante="secundaria"
            >
              {texto({}, "fiscal.pantalla.listado_titulo")}
            </EnlaceDeAccion>
          ) : null}
          {ficha.roles.includes("PROVEEDOR") ? (
            <EnlaceDeAccion href={rutaDeLaFichaDelProveedor(ficha.id)} variante="secundaria">
              {texto({}, "compras.ficha.facturas_y_notas")}
            </EnlaceDeAccion>
          ) : null}
          <FormularioDeParte
            formulario={armarElFormularioDeParte(ficha, acciones)}
            accion={editarParteAccion.bind(null, ficha.id, ficha.version, nuevaClaveDeParte())}
            accionDeEstado={(ficha.activa ? desactivarParteAccion : reactivarParteAccion).bind(
              null,
              ficha.id,
            )}
          />
          {ofreceAnonimizar({
            puede: acciones.anonimizar,
            anonimizada: ficha.anonimizada,
            disponible: anonimizacionDisponibleEnLaWeb,
          }) ? (
            <HojaDeAnonimizarParte
              accion={anonimizarParteAccion.bind(null, ficha.id)}
              motivos={MOTIVOS_DE_ANONIMIZACION}
              textos={textos}
              etiquetaDeCerrar={textos.cerrar}
            />
          ) : null}
        </>,
      );
    },
  );
}
