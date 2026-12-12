import { errorDeCodigo } from "../../../../../../../../src/capacidades/experiencia/respuesta";
import { pantallaDeOperacion } from "../../../../../../pantallas/operacion";
import { puedeAdministrarMesas } from "../../../../../../servidor/modulos";
import { cargarElPlano, medidasDelSalon } from "../../../../../../servidor/salon";
import { ErrorDelDetalle } from "../../../../../../ui/patrones/ErrorDelDetalle";
import { EditorDelSalon } from "../../../../../../ui/plantillas/salon/EditorDelSalon.cliente";
import { firmaDelPlano } from "../../../../../../ui/plantillas/salon/modelo-del-editor";
import { armarLosTextosDelEditor } from "../../../../../../ui/plantillas/salon/textos-del-editor";
import { guardarElPlanoAccion } from "../../../acciones-de-salon";

// `/salon/plano`: «Armar el salón» (etapa 2 del plano vivo; maqueta aprobada «Armar el salón», 11 y 12/12/2026): el gerente arma el plano con figuras y ve cómo lo ve el mozo. La empresa, la persona y la sucursal las pone el
// servidor y el permiso (`mesas.ver` para leer, `mesas.editar` para guardar), la perilla `salon` y el módulo los deciden la consulta y el caso de uso. Sin `mesas.editar` la pantalla cierra con el genérico (todo nace cerrado: el
// editor solo se arma para quien puede guardar). La clave del editor cambia con lo guardado (ids y versiones): tras «Guardar» se arma de nuevo con lo que dejó el servidor.
export default async function PaginaDelEditorDelSalon() {
  return pantallaDeOperacion(
    { titulo: "salon.texto.plano_editor_titulo" },
    async ({ contexto }) => {
      if (!(await puedeAdministrarMesas(contexto))) {
        return <ErrorDelDetalle error={errorDeCodigo("CATALOGO_ACCION_NO_PERMITIDA")} />;
      }
      const plano = await cargarElPlano(contexto);
      if (!plano.ok) return <ErrorDelDetalle error={plano.error} />;
      return (
        <EditorDelSalon
          key={firmaDelPlano(plano.dato)}
          plano={plano.dato}
          medidas={medidasDelSalon()}
          textos={armarLosTextosDelEditor({})}
          guardar={guardarElPlanoAccion}
        />
      );
    },
  );
}
