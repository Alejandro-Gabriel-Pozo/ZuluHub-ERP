import { fechaParaMostrar } from "../../../../../src/primitivas/tiempo/fecha-para-mostrar";
import { EnlaceDeAccion } from "../../componentes/EnlaceDeAccion";
import { Insignia } from "../../componentes/Insignia";
import { civil } from "../reservas/fechas-del-calendario";
import {
  AccionesDeLaConsulta,
  type PropsDeAccionesDeLaConsulta,
} from "./AccionesDeLaConsulta.cliente";
import estilos from "./Consultas.module.css";
import type { FilaDeConsulta } from "./PantallaDeConsultas";
import { RUTA_DE_CONSULTAS } from "./rutas-de-consultas";
import type { TextosDeConsultas } from "./textos-de-consultas";

export type FichaDeConsulta = FilaDeConsulta &
  Readonly<{
    telefono: string | null;
    email: string | null;
    mensaje: string | null;
    motivoDeDescarte: string | null;
  }>;

/** La ficha de una consulta: primero cómo contactar, después qué pidió y qué se puede hacer. */
export function PantallaDeLaConsulta({
  consulta,
  rutaDelCliente,
  acciones,
  textos,
}: Readonly<{
  consulta: FichaDeConsulta;
  /** `null`: sin cliente, o la persona no puede abrirlo. */
  rutaDelCliente: string | null;
  acciones: Omit<PropsDeAccionesDeLaConsulta, "estado" | "textos">;
  textos: TextosDeConsultas;
}>) {
  return (
    <div className={estilos["raiz"]}>
      <EnlaceDeAccion variante="secundaria" href={RUTA_DE_CONSULTAS}>
        {textos.titulo}
      </EnlaceDeAccion>
      <h2 className={estilos["datos"]}>{consulta.nombre}</h2>
      <div>
        <Insignia tono="neutro">{textos.estados[consulta.estado]}</Insignia>
      </div>
      {consulta.entradaPasada ? <p>{textos.entradaPasada}</p> : null}
      <dl className={estilos["datos"]}>
        {consulta.telefono === null ? null : (
          <>
            <dt>{textos.telefono}</dt>
            <dd>
              <a className={estilos["contacto"]} href={`tel:${consulta.telefono}`}>
                {consulta.telefono}
              </a>
            </dd>
          </>
        )}
        {consulta.email === null ? null : (
          <>
            <dt>{textos.email}</dt>
            <dd>
              <a className={estilos["contacto"]} href={`mailto:${consulta.email}`}>
                {consulta.email}
              </a>
            </dd>
          </>
        )}
        <dt>{textos.entrada}</dt>
        <dd>{fechaParaMostrar(civil(consulta.entrada))}</dd>
        <dt>{textos.salida}</dt>
        <dd>{fechaParaMostrar(civil(consulta.salida))}</dd>
        <dt>{textos.adultos}</dt>
        <dd>{consulta.adultos}</dd>
        <dt>{textos.menores}</dt>
        <dd>{consulta.menores}</dd>
        {consulta.mensaje === null ? null : (
          <>
            <dt>{textos.mensaje}</dt>
            <dd>{consulta.mensaje}</dd>
          </>
        )}
        <dt>{textos.recibida}</dt>
        <dd>
          {consulta.recibidaEl}
          {consulta.sucursal === null ? "" : ` · ${consulta.sucursal}`}
        </dd>
        {consulta.motivoDeDescarte === null ? null : (
          <>
            <dt>{textos.motivo}</dt>
            <dd>{consulta.motivoDeDescarte}</dd>
          </>
        )}
      </dl>
      {rutaDelCliente === null ? null : (
        <EnlaceDeAccion variante="secundaria" href={rutaDelCliente}>
          {textos.verCliente}
        </EnlaceDeAccion>
      )}
      <AccionesDeLaConsulta estado={consulta.estado} textos={textos} {...acciones} />
    </div>
  );
}
