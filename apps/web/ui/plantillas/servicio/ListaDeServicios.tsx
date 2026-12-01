import { horaParaMostrar } from "../../../../../src/primitivas/tiempo/instante-para-mostrar";
import { EnlaceDeAccion } from "../../componentes/EnlaceDeAccion";
import {
  rutaDeMasServicios,
  rutaDelServicio,
  type ListaDeServiciosParaLaPantalla,
} from "./modelo-del-servicio";
import estilos from "./Servicio.module.css";
import {
  fechaDelServicioParaMostrar,
  rotuloDelServicio,
  type TextosDelServicio,
} from "./textos-del-servicio";

export type PropsDeListaDeServicios = Readonly<{
  lista: ListaDeServiciosParaLaPantalla;
  textos: TextosDelServicio;
}>;

/**
 * «Servicios» (SAL-SRV, D9): un servicio por fila, el más reciente primero, con su número, el día, si está abierto o cerrado, quién lo abrió y a qué hora y, si ya se cerró, quién y a qué hora. Cada fila es un
 * enlace al detalle. Pagina por cursor: «Ver más» pide la página que sigue (la dirección lleva el último que se vio; sin estado en el navegador). Vacía: el texto y nada más. Sin estado ni hooks: es una página de
 * servidor. Los ids de persona no salen: va el correo (o nada, si no se puede mostrar).
 */
export function ListaDeServicios({ lista, textos }: PropsDeListaDeServicios) {
  return (
    <div className={estilos["cuerpo"]}>
      {lista.servicios.length === 0 ? (
        <p className={estilos["vacio"]}>{textos.vacio}</p>
      ) : (
        <ul className={estilos["lista"]}>
          {lista.servicios.map((s) => (
            <li key={s.servicioId}>
              <a className={estilos["fila"]} href={rutaDelServicio(s.servicioId)}>
                <span className={estilos["titulo"]}>
                  {rotuloDelServicio(s.numero)} · {fechaDelServicioParaMostrar(s.fechaNegocio)}
                </span>
                <span>{s.estado === "ABIERTO" ? textos.abierto : textos.cerrado}</span>
                <span className={estilos["suave"]}>
                  {textos.abrio} {horaParaMostrar(s.abiertoEn)}
                  {s.abiertoPor === null ? "" : ` · ${s.abiertoPor}`}
                </span>
                {s.cerradoEn === null ? null : (
                  <span className={estilos["suave"]}>
                    {textos.cerro} {horaParaMostrar(s.cerradoEn)}
                    {s.cerradoPor === null ? "" : ` · ${s.cerradoPor}`}
                  </span>
                )}
              </a>
            </li>
          ))}
        </ul>
      )}
      {lista.siguiente === null ? null : (
        <EnlaceDeAccion href={rutaDeMasServicios(lista.siguiente)}>{textos.verMas}</EnlaceDeAccion>
      )}
    </div>
  );
}
