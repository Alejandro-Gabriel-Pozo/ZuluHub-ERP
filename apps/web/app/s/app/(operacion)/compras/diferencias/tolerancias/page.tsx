import { pantallaDeOperacion } from "../../../../../../../pantallas/operacion";
import {
  cargarTolerancias,
  puedeConfigurarTolerancias,
} from "../../../../../../../servidor/tolerancias-de-compras";
import { EnlaceDeAccion } from "../../../../../../../ui/componentes/EnlaceDeAccion";
import { ErrorDelDetalle } from "../../../../../../../ui/patrones/ErrorDelDetalle";
import { FormularioDeTolerancias } from "../../../../../../../ui/plantillas/compras/diferencias/FormularioDeTolerancias.cliente";
import { textosDeTolerancias } from "../../../../../../../ui/plantillas/compras/diferencias/textos-de-tolerancias";
import { RUTA_DE_DIFERENCIAS } from "../../../../../../../ui/plantillas/compras/rutas-de-compras";
import estilos from "../../../../../../../ui/plantillas/compras/Compras.module.css";
import { guardarToleranciasAccion } from "../../../../acciones-de-tolerancias-de-compras";

// `/compras/diferencias/tolerancias`: los márgenes que se aceptan solos al conciliar y al recibir. La empresa y el permiso los decide el servidor.
export default async function PaginaDeLasTolerancias() {
  return pantallaDeOperacion(
    { titulo: "roles.accion.compras.configurar_tolerancias", actual: "diferencias-de-compra" },
    async ({ contexto }) => {
      const tolerancias = await cargarTolerancias(contexto);
      if (!tolerancias.ok) return <ErrorDelDetalle error={tolerancias.error} />;
      const textos = textosDeTolerancias();
      return (
        <div className={estilos["cuerpo"]}>
          <EnlaceDeAccion href={RUTA_DE_DIFERENCIAS} variante="secundaria">
            {textos.diferencias}
          </EnlaceDeAccion>
          {(await puedeConfigurarTolerancias(contexto)) ? (
            <FormularioDeTolerancias
              key={tolerancias.dato.version}
              accion={guardarToleranciasAccion}
              inicial={tolerancias.dato}
              textos={textos}
            />
          ) : null}
        </div>
      );
    },
  );
}
