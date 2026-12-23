import { pantallaDeOperacion } from "../../../../../../../pantallas/operacion";
import {
  cargarLaDiferencia,
  puedeResolverDiferencias,
} from "../../../../../../../servidor/diferencias";
import { EnlaceDeAccion } from "../../../../../../../ui/componentes/EnlaceDeAccion";
import { ErrorDelDetalle } from "../../../../../../../ui/patrones/ErrorDelDetalle";
import { FormularioDeVincularDocumento } from "../../../../../../../ui/plantillas/compras/diferencias/FormularioDeVincularDocumento.cliente";
import {
  filasDeDiferencias,
  opcionesDeDocumentos,
} from "../../../../../../../ui/plantillas/compras/diferencias/modelo-de-diferencias";
import { ListaDeFilas } from "../../../../../../../ui/plantillas/compras/diferencias/PantallaDeListaDeDiferencias";
import { textosDeDiferencias } from "../../../../../../../ui/plantillas/compras/diferencias/textos-de-diferencias";
import { direccionDeLasDiferencias } from "../../../../../../../ui/plantillas/compras/rutas-de-compras";
import estilos from "../../../../../../../ui/plantillas/compras/Compras.module.css";
import { vincularDocumentoAccion } from "../../../../acciones-de-diferencias";

// `/compras/diferencias/[id]`: una diferencia que espera un documento, con los que se le pueden vincular. El id es lo único que viene de la dirección: la empresa, el permiso y el alcance los decide el servidor.
export default async function PaginaDeLaDiferencia({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  return pantallaDeOperacion(
    { titulo: "roles.accion.diferencias_de_compra.ver", actual: "diferencias-de-compra" },
    async ({ contexto }) => {
      const ficha = await cargarLaDiferencia(contexto, id);
      if (!ficha.ok) return <ErrorDelDetalle error={ficha.error} />;
      const textos = textosDeDiferencias();
      const puede = await puedeResolverDiferencias(contexto);
      const { diferencia, documentos } = ficha.dato;
      const [fila] = filasDeDiferencias([diferencia], textos);
      const opciones = opcionesDeDocumentos(documentos, textos);
      return (
        <div className={estilos["cuerpo"]}>
          <EnlaceDeAccion href={direccionDeLasDiferencias(diferencia.estado)} variante="secundaria">
            {textos.titulo}
          </EnlaceDeAccion>
          <ListaDeFilas filas={fila === undefined ? [] : [fila]} accionDe={() => null} />
          {!puede || diferencia.estado !== "ESPERANDO_DOCUMENTO" ? null : opciones.length === 0 ? (
            <p className={estilos["suave"]}>{textos.sinResultados}</p>
          ) : (
            <FormularioDeVincularDocumento
              accion={vincularDocumentoAccion.bind(null, id)}
              opciones={opciones}
              textos={{ vincular: textos.vincular, sinElegir: textos.sinElegir }}
            />
          )}
        </div>
      );
    },
  );
}
