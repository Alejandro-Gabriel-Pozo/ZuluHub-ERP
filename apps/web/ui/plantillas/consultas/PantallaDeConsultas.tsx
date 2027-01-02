import { fechaParaMostrar } from "../../../../../src/primitivas/tiempo/fecha-para-mostrar";
import { Boton } from "../../componentes/Boton.cliente";
import { EnlaceDeAccion } from "../../componentes/EnlaceDeAccion";
import { Insignia } from "../../componentes/Insignia";
import { civil } from "../reservas/fechas-del-calendario";
import estilos from "./Consultas.module.css";
import { RUTA_DE_CONSULTAS, RUTA_DE_NUEVA_CONSULTA, rutaDeLaConsulta } from "./rutas-de-consultas";
import type { TextosDeConsultas } from "./textos-de-consultas";

export type FilaDeConsulta = Readonly<{
  id: string;
  nombre: string;
  entrada: string;
  salida: string;
  adultos: number;
  menores: number;
  estado: "NUEVA" | "EN_SEGUIMIENTO" | "RESERVADA" | "DESCARTADA";
  /** Ya con la hora de Argentina. */
  recibidaEl: string;
  /** `null`: la persona ve una sola sucursal. */
  sucursal: string | null;
  entradaPasada: boolean;
}>;

/** La bandeja de consultas: las abiertas o las descartadas, las más nuevas primero, con lo que delata una demorada. */
export function PantallaDeConsultas({
  filas,
  descartadas,
  hayMas,
  motivoSinCargar,
  textos,
}: Readonly<{
  filas: readonly FilaDeConsulta[];
  descartadas: boolean;
  hayMas: boolean;
  /** `null`: puede cargar consultas; si no, a quién pedirlo. */
  motivoSinCargar: string | null;
  textos: TextosDeConsultas;
}>) {
  const vacio = descartadas ? textos.vacioDescartadas : textos.vacioAbiertas;
  return (
    <div className={estilos["raiz"]}>
      {motivoSinCargar === null ? (
        <EnlaceDeAccion href={RUTA_DE_NUEVA_CONSULTA}>{textos.cargar}</EnlaceDeAccion>
      ) : (
        <Boton deshabilitado motivo={motivoSinCargar}>
          {textos.cargar}
        </Boton>
      )}
      <nav className={estilos["barra"]} aria-label={textos.titulo}>
        <EnlaceDeAccion variante="secundaria" href={RUTA_DE_CONSULTAS} actual={!descartadas}>
          {textos.abiertas}
        </EnlaceDeAccion>
        <EnlaceDeAccion
          variante="secundaria"
          href={`${RUTA_DE_CONSULTAS}?ver=descartadas`}
          actual={descartadas}
        >
          {textos.descartadas}
        </EnlaceDeAccion>
      </nav>
      {hayMas ? <p>{textos.hayMas}</p> : null}
      {filas.length === 0 ? (
        <p>{vacio}</p>
      ) : (
        <ul className={estilos["lista"]} aria-label={textos.titulo}>
          {filas.map((f) => (
            <li key={f.id}>
              <a className={estilos["fila"]} href={rutaDeLaConsulta(f.id)}>
                <span className={estilos["nombre"]}>{f.nombre}</span>
                <span>
                  {fechaParaMostrar(civil(f.entrada))} – {fechaParaMostrar(civil(f.salida))}
                </span>
                <span>
                  {textos.adultos}: {f.adultos} · {textos.menores}: {f.menores}
                </span>
                <span>
                  {textos.recibida}: {f.recibidaEl}
                </span>
                {f.sucursal === null ? null : <span>{f.sucursal}</span>}
                <span className={estilos["estado"]}>
                  <Insignia tono="neutro">{textos.estados[f.estado]}</Insignia>
                </span>
                {f.entradaPasada ? <span>{textos.entradaPasada}</span> : null}
              </a>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
