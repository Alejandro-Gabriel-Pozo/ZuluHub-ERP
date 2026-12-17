import { Aviso } from "../../componentes/Aviso";
import { EnlaceDeAccion } from "../../componentes/EnlaceDeAccion";
import { Texto } from "../../primitivas/Texto";
import type { AccionDeFormulario } from "../../patrones/FormularioDeAccion.cliente";
import type { RecetaArmada } from "./modelo-de-receta";
import { VolverALaCentral } from "./VolverALaCentral.cliente";
import estilos from "./PantallaDeUnaReceta.module.css";

export type PropsDePantallaDeUnaReceta = Readonly<{
  receta: RecetaArmada;
  /** «Volver a la central» (ya ligada al producto y a la última versión propia que se vio); solo se usa si `receta.volver` no es `null`. */
  accionVolver?: AccionDeFormulario | undefined;
}>;

/**
 * La ficha de una receta (maqueta `receta.html`, 15/11/2026), solo lectura: «Versión N · vigente», «Rinde» y «Costo de la comida» (si la consulta lo trajo), los ingredientes con su clase,
 * bruto, merma y neto (y el costo de la línea si lo trajo), los pasos y el enlace a la ficha de cocina. Un producto sin receta dice «Este producto no tiene receta». «Editar» (o «Nueva receta» si no tiene) solo si el modelo lo ofrece. Sin textos propios: todos llegan resueltos. El `h1` (el nombre del producto) lo pone el armazón.
 */
export function PantallaDeUnaReceta({ receta, accionVolver }: PropsDePantallaDeUnaReceta) {
  if (receta.sinReceta !== null) {
    return (
      <div className={estilos["raiz"]}>
        <Aviso tono="info">{receta.sinReceta}</Aviso>
        {receta.editar === null ? null : (
          <div className={estilos["acciones"]}>
            <EnlaceDeAccion href={receta.editar.href}>{receta.editar.texto}</EnlaceDeAccion>
          </div>
        )}
      </div>
    );
  }
  const aviso = receta.ambito?.aviso ?? null;
  const elecciones = receta.elecciones;
  return (
    <div className={estilos["raiz"]}>
      {receta.ambito === null ? null : (
        <Texto como="h2" variante="subtitulo">
          {receta.ambito.rotulo}
        </Texto>
      )}
      {aviso === null ? null : (
        <Aviso
          tono="info"
          accion={
            receta.ambito?.comparar == null ? undefined : (
              <EnlaceDeAccion href={receta.ambito.comparar.href} variante="secundaria">
                {receta.ambito.comparar.texto}
              </EnlaceDeAccion>
            )
          }
        >
          {aviso}
        </Aviso>
      )}
      {receta.version === null ? null : <Texto>{receta.version}</Texto>}
      <div className={estilos["resumen"]}>
        {receta.datos.map((dato) => (
          <div key={dato.rotulo} className={estilos["renglon"]}>
            <span className={dato.fuerte ? estilos["fuerte"] : estilos["rotulo"]}>
              {dato.rotulo}
            </span>
            <span
              className={`${estilos["valor"] ?? ""} ${dato.fuerte ? (estilos["fuerte"] ?? "") : ""}`}
            >
              {dato.valor}
            </span>
          </div>
        ))}
      </div>
      {receta.ingredientes === null ? null : (
        <>
          <Texto como="h2" variante="subtitulo">
            {receta.ingredientes.titulo}
          </Texto>
          <ul className={estilos["lista"]}>
            {receta.ingredientes.filas.map((fila) => (
              <li key={fila.clave} className={estilos["linea"]}>
                <span className={estilos["renglon"]}>
                  <span className={estilos["nombre"]}>{fila.nombre}</span>
                  {fila.costo === null ? null : (
                    <span className={`${estilos["valor"] ?? ""} ${estilos["fuerte"] ?? ""}`}>
                      {fila.costo}
                    </span>
                  )}
                </span>
                <span className={estilos["detalle"]}>{fila.detalle}</span>
              </li>
            ))}
          </ul>
        </>
      )}
      {elecciones === null ? null : (
        <>
          <Texto como="h2" variante="subtitulo">
            {elecciones.titulo}
          </Texto>
          {elecciones.grupos.map((grupo) => (
            <div key={grupo.clave} className={estilos["grupo"]}>
              <span className={estilos["renglon"]}>
                <span className={estilos["nombre"]}>{grupo.nombre}</span>
                {grupo.reglas === null ? null : (
                  <span className={estilos["rotulo"]}>{grupo.reglas}</span>
                )}
              </span>
              <ul className={estilos["lista"]}>
                {grupo.filas.map((fila) => (
                  <li key={fila.clave} className={estilos["linea"]}>
                    <span className={estilos["nombre"]}>{fila.nombre}</span>
                    {fila.recargo === null ? null : (
                      <span className={estilos["detalle"]}>{fila.recargo}</span>
                    )}
                    {[
                      [elecciones.columnas.costo, fila.costo],
                      [elecciones.columnas.plato, fila.plato],
                      [elecciones.columnas.foodCost, fila.foodCost],
                      [elecciones.columnas.margen, fila.margen],
                    ].map(([rotulo, valor]) => (
                      <span key={rotulo} className={estilos["renglon"]}>
                        <span className={estilos["rotulo"]}>{rotulo}</span>
                        <span className={estilos["valor"]}>{valor}</span>
                      </span>
                    ))}
                  </li>
                ))}
              </ul>
            </div>
          ))}
        </>
      )}
      {receta.pasos === null ? null : (
        <>
          <Texto como="h2" variante="subtitulo">
            {receta.pasos.titulo}
          </Texto>
          <p className={estilos["pasos"]}>{receta.pasos.texto}</p>
        </>
      )}
      {receta.volver === null || accionVolver === undefined ? null : (
        <VolverALaCentral texto={receta.volver.texto} accion={accionVolver} />
      )}
      {receta.cocina === null && receta.editar === null && receta.versiones === null ? null : (
        <div className={estilos["acciones"]}>
          {receta.editar === null ? null : (
            <EnlaceDeAccion href={receta.editar.href}>{receta.editar.texto}</EnlaceDeAccion>
          )}
          {receta.versiones === null ? null : (
            <EnlaceDeAccion href={receta.versiones.href} variante="secundaria">
              {receta.versiones.texto}
            </EnlaceDeAccion>
          )}
          {receta.cocina === null ? null : (
            <EnlaceDeAccion href={receta.cocina.href} variante="secundaria">
              {receta.cocina.texto}
            </EnlaceDeAccion>
          )}
        </div>
      )}
    </div>
  );
}
