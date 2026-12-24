import type { AccionDeFormulario } from "../../patrones/FormularioDeAccion.cliente";
import { AvisoDeAlcance } from "./AvisoDeAlcance.cliente";
import { SeccionDeVinculos, type AccionesDeVinculos } from "./SeccionDeVinculos";
import type { TarifaArmada } from "./modelo-de-tarifas";
import { ReglasDeLaTemporada } from "./ReglasDeLaTemporada";
import estilos from "./Reservas.module.css";
import {
  VentanaDeBajaDeTemporada,
  VentanaDeConcepto,
  VentanaDeEdicion,
  VentanaDeEstado,
  VentanaDeQuitarConcepto,
  VentanaDeTemporada,
} from "./VentanasDeTarifas.cliente";
import type { QuitarRegla } from "./VentanasDeReglas.cliente";
import {
  VentanaDePrecios,
  VentanaDePreciosDeLectura,
  type GuardarPrecios,
} from "./VentanasDePrecios.cliente";

/** La ficha de una tarifa (maqueta aprobada, DEC-RES-077): su nombre, el redondeo, «Editar», «Pausar» o «Reactivar» y sus conceptos y temporadas. Cada temporada con sus precios y sus reglas. */
export function PantallaDeLaTarifa({
  tarifa,
  acciones,
  accionesDeVinculos,
  nuevaClave,
}: Readonly<{
  tarifa: TarifaArmada;
  acciones: Readonly<{
    editar: AccionDeFormulario;
    cambiarEstado: (reactivar: boolean) => AccionDeFormulario;
    agregarConcepto: (claveDeCreacion: string) => AccionDeFormulario;
    quitarConcepto: (conceptoId: string) => AccionDeFormulario;
    agregarTemporada: (claveDeCreacion: string) => AccionDeFormulario;
    darDeBajaTemporada: (temporadaId: string) => AccionDeFormulario;
    guardarPrecios: (claveDeCreacion: string, temporadaId: string) => GuardarPrecios;
    agregarRegla: (claveDeCreacion: string, temporadaId: string) => AccionDeFormulario;
    quitarRegla: (claveDeCreacion: string, temporadaId: string) => QuitarRegla;
  }>;
  accionesDeVinculos: AccionesDeVinculos;
  /** Una clave de creación nueva por cada vista: un doble clic o un reintento son un solo concepto. */
  nuevaClave: () => string;
}>) {
  const clave = nuevaClave();
  const claveDeTemporada = nuevaClave();
  const claveDeVinculo = nuevaClave();
  return (
    <div className={estilos["raiz"]}>
      <a href={tarifa.volver.href}>{tarifa.volver.texto}</a>
      <AvisoDeAlcance aviso={tarifa.alcance}>
        <div className={estilos["cabecera"]}>
          <h2>{tarifa.nombre}</h2>
          {tarifa.pausada === null ? null : <span>{tarifa.pausada}</span>}
        </div>
        <p className={estilos["detalle"]}>{tarifa.detalle}</p>
        <div className={estilos["acciones"]}>
          {tarifa.editar === null ? null : (
            <VentanaDeEdicion
              key={`editar-${String(tarifa.version)}`}
              abrir={tarifa.editar.texto}
              titulo={tarifa.editar.titulo}
              accion={acciones.editar}
              textos={tarifa.textos}
              nombre={tarifa.nombre}
              redondeo={tarifa.redondeo}
            />
          )}
          {tarifa.estado === null ? null : (
            <VentanaDeEstado
              key={`estado-${String(tarifa.version)}`}
              texto={tarifa.estado.texto}
              nombre={tarifa.nombre}
              accion={acciones.cambiarEstado(tarifa.estado.reactivar)}
              textos={tarifa.textos}
            />
          )}
        </div>
      </AvisoDeAlcance>
      <SeccionDeVinculos
        vinculos={tarifa.vinculos}
        acciones={accionesDeVinculos}
        claveDeCreacion={claveDeVinculo}
        version={tarifa.version}
      />
      <AvisoDeAlcance aviso={tarifa.alcance}>
        <h3>{tarifa.tituloDeConceptos}</h3>
        {tarifa.agregarConcepto === null ? null : (
          <div>
            <VentanaDeConcepto
              key={`concepto-${clave}`}
              abrir={tarifa.agregarConcepto.texto}
              accion={acciones.agregarConcepto(clave)}
              textos={tarifa.textos}
              productos={tarifa.agregarConcepto.productos}
            />
          </div>
        )}
        <ul className={estilos["lista"]}>
          {tarifa.conceptos.map((c) => (
            <li key={c.id} className={estilos["fila"]}>
              <div className={estilos["cabecera"]}>
                <span>{c.producto}</span>
              </div>
              <div className={estilos["acciones"]}>
                {c.detalle.map((d) => (
                  <span key={d} className={estilos["detalle"]}>
                    {d}
                  </span>
                ))}
              </div>
              {c.quitar ? (
                <div>
                  <VentanaDeQuitarConcepto
                    key={`quitar-${String(tarifa.version)}`}
                    producto={c.producto}
                    accion={acciones.quitarConcepto(c.id)}
                    textos={tarifa.textos}
                  />
                </div>
              ) : null}
            </li>
          ))}
        </ul>
        <h3>{tarifa.tituloDeTemporadas}</h3>
        {tarifa.agregarTemporada === null ? null : (
          <div>
            <VentanaDeTemporada
              key={`temporada-${claveDeTemporada}`}
              abrir={tarifa.agregarTemporada}
              accion={acciones.agregarTemporada(claveDeTemporada)}
              textos={tarifa.textos}
            />
          </div>
        )}
        {tarifa.sinTemporadas === null ? null : (
          <p className={estilos["detalle"]}>{tarifa.sinTemporadas}</p>
        )}
        <ul className={estilos["lista"]}>
          {tarifa.temporadas.map((p) => (
            <li key={p.id} className={estilos["fila"]}>
              <div className={estilos["cabecera"]}>
                <span>{p.fechas}</span>
              </div>
              {p.faltan.map((linea) => (
                <p key={linea} className={estilos["detalle"]}>
                  {linea}
                </p>
              ))}
              <div className={estilos["acciones"]}>
                {p.precios === null ? null : p.precios.editar ? (
                  <VentanaDePrecios
                    // Con cada versión de la tarifa nace una ventana limpia, con su clave.
                    key={`precios-${String(tarifa.version)}`}
                    fechas={p.fechas}
                    conceptos={p.precios.conceptos}
                    grilla={tarifa.grilla}
                    textos={tarifa.textos}
                    guardar={acciones.guardarPrecios(nuevaClave(), p.id)}
                  />
                ) : (
                  <VentanaDePreciosDeLectura
                    fechas={p.fechas}
                    conceptos={p.precios.conceptos}
                    grilla={tarifa.grilla}
                    textos={tarifa.textos}
                  />
                )}
                {p.darDeBaja ? (
                  <VentanaDeBajaDeTemporada
                    key={`baja-${String(tarifa.version)}`}
                    fechas={p.fechas}
                    accion={acciones.darDeBajaTemporada(p.id)}
                    textos={tarifa.textos}
                  />
                ) : null}
              </div>
              {p.reglas === null ? null : (
                <ReglasDeLaTemporada
                  titulo={p.reglas.titulo}
                  reglas={p.reglas.filas}
                  conceptos={p.reglas.conceptos}
                  editar={p.reglas.editar}
                  textos={tarifa.textosDeReglas}
                  version={tarifa.version}
                  agregar={() => acciones.agregarRegla(nuevaClave(), p.id)}
                  quitar={() => acciones.quitarRegla(nuevaClave(), p.id)}
                />
              )}
            </li>
          ))}
        </ul>
      </AvisoDeAlcance>
    </div>
  );
}
