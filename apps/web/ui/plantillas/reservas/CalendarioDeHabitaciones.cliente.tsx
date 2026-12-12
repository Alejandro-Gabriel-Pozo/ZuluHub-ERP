"use client";

import { useState } from "react";
import { Boton } from "../../componentes/Boton.cliente";
import { Campo } from "../../componentes/Campo";
import { Icono } from "../../iconos/Icono";
import { Superposicion } from "../../patrones/Superposicion";
import estilos from "./Calendario.module.css";
import {
  coincideLaBarra,
  type BarraDelCalendario,
  type BloqueoDelCalendarioArmado,
  type CalendarioArmado,
  type FiltroDeLosCuadros,
  type FilaDeHabitacion,
  type ResumenDelDia,
} from "./vista-del-calendario";
import { CuerpoDeLaReserva, CuerpoDelBloqueo, CuerpoDelResumen } from "./VentanasDelCalendario";

/**
 * El «Calendario» de habitaciones (maqueta v8 del dueño; DEC-RES-041): la grilla de la semana o del mes con sus cuadros de hoy, sus filtros y sus ventanas. Lo único del navegador es lo que se ve:
 * el cuadro encendido, lo escrito en la búsqueda (EN PANTALLA, no viaja al servidor), los tipos elegidos, los tipos plegados y la ventana abierta. Cambiar de semana, de mes o de vista son enlaces:
 * el servidor lee solo cuando se pide, nunca por su cuenta. Tocar un lugar libre no hace nada; «Bloquear una habitación» es un enlace. Sin textos propios: todo llega resuelto en `calendario`.
 */

type Ventana =
  | Readonly<{ tipo: "resumen"; resumen: ResumenDelDia }>
  | Readonly<{ tipo: "reserva"; barra: BarraDelCalendario }>
  | Readonly<{ tipo: "bloqueo"; bloqueo: BloqueoDelCalendarioArmado }>;

const ICONO_DEL_ESTADO = {
  confirmada: "estado-exito",
  en_casa: "inicio",
  finalizada: "elegido",
  grupo: "cuenta",
  bloqueo: "estado-peligro",
} as const;

const alternar = (conjunto: ReadonlySet<string>, id: string): ReadonlySet<string> => {
  const nuevo = new Set(conjunto);
  if (nuevo.has(id)) nuevo.delete(id);
  else nuevo.add(id);
  return nuevo;
};

const porcentajeDe = (n: number, total: number): string => `${(n / total) * 100}%`;
const si = (valor: boolean): "si" | "no" => (valor ? "si" : "no");

function BarraDeEstadia({
  barra,
  noches,
  apagada,
  alTocar,
}: Readonly<{ barra: BarraDelCalendario; noches: number; apagada: boolean; alTocar: () => void }>) {
  return (
    <button
      type="button"
      className={estilos["barra"]}
      data-estado={barra.estado}
      data-grupo={si(barra.grupo)}
      data-mini={si(barra.mini)}
      data-apagada={si(apagada)}
      data-cortada-izquierda={si(barra.cortadaALaIzquierda)}
      data-cortada-derecha={si(barra.cortadaALaDerecha)}
      aria-label={barra.etiqueta}
      style={{
        left: `calc(${porcentajeDe(barra.inicio, noches)} - var(--aiz))`,
        width: `calc(${porcentajeDe(barra.largo, noches)} + var(--aiz) + var(--ade))`,
      }}
      onClick={alTocar}
    >
      <span className={estilos["linea-uno"]}>
        <Icono clave={ICONO_DEL_ESTADO[barra.estado]} decorativo tamano="chico" />
        {barra.grupo ? <Icono clave={ICONO_DEL_ESTADO.grupo} decorativo tamano="chico" /> : null}
        <span className={estilos["huesped"]}>{barra.huesped}</span>
      </span>
      <span className={estilos["linea-dos"]}>{barra.segundaLinea}</span>
    </button>
  );
}

function BarraDeBloqueo({
  bloqueo,
  noches,
  etiqueta,
  alTocar,
}: Readonly<{
  bloqueo: BloqueoDelCalendarioArmado;
  noches: number;
  etiqueta: string;
  alTocar: () => void;
}>) {
  return (
    <button
      type="button"
      className={estilos["barra"]}
      data-bloqueo="si"
      data-mini={si(bloqueo.mini)}
      data-cortada-izquierda={si(bloqueo.cortadaALaIzquierda)}
      data-cortada-derecha={si(bloqueo.cortadaALaDerecha)}
      aria-label={bloqueo.etiqueta}
      style={{
        left: `calc(${porcentajeDe(bloqueo.inicio, noches)} - var(--aiz))`,
        width: `calc(${porcentajeDe(bloqueo.largo, noches)} + var(--aiz) + var(--ade))`,
      }}
      onClick={alTocar}
    >
      <span className={estilos["linea-uno"]}>
        <Icono clave={ICONO_DEL_ESTADO.bloqueo} decorativo tamano="chico" />
        <span className={estilos["huesped"]}>{etiqueta}</span>
      </span>
      <span className={estilos["linea-dos"]}>{bloqueo.motivo}</span>
    </button>
  );
}

export function CalendarioDeHabitaciones({
  calendario: c,
}: Readonly<{ calendario: CalendarioArmado }>) {
  const [filtro, setFiltro] = useState<FiltroDeLosCuadros>(null);
  const [consulta, setConsulta] = useState("");
  const [elegidos, setElegidos] = useState<ReadonlySet<string>>(new Set());
  const [plegados, setPlegados] = useState<ReadonlySet<string>>(new Set());
  const [ventana, setVentana] = useState<Ventana | null>(null);
  const n = c.noches;
  const tipos = c.tipos.filter((t) => elegidos.size === 0 || elegidos.has(t.id));
  const filas = (fila: FilaDeHabitacion) => (
    <div key={fila.id} className={`${estilos["fila"]} ${estilos["habitacion"]}`}>
      <div className={estilos["rotulo"]}>
        <b>{fila.nombre}</b>
        {fila.subtitulo === null ? null : (
          <span className={estilos["subtitulo"]}>{fila.subtitulo}</span>
        )}
      </div>
      <div className={estilos["pista"]} style={{ backgroundSize: `${100 / n}% 100%` }}>
        {c.dias.map((dia, i) =>
          dia.esFinDeSemana || dia.esHoy ? (
            <span
              key={dia.fecha}
              aria-hidden="true"
              className={estilos["sombra"]}
              data-hoy={si(dia.esHoy)}
              style={{ left: porcentajeDe(i, n), width: `${100 / n}%` }}
            />
          ) : null,
        )}
        {fila.barras.map((barra) => (
          <BarraDeEstadia
            key={barra.id}
            barra={barra}
            noches={n}
            apagada={!coincideLaBarra(barra, consulta, filtro)}
            alTocar={() => setVentana({ tipo: "reserva", barra })}
          />
        ))}
        {fila.bloqueos.map((bloqueo) => (
          <BarraDeBloqueo
            key={bloqueo.id}
            bloqueo={bloqueo}
            noches={n}
            etiqueta={c.textos.bloqueo}
            alTocar={() => setVentana({ tipo: "bloqueo", bloqueo })}
          />
        ))}
      </div>
    </div>
  );
  return (
    <div className={estilos["calendario"]} data-vista={c.vista}>
      <div className={estilos["cuadros"]}>
        {c.cuadros.map((cuadro) => {
          const clave = cuadro.clave;
          return clave === "ocupacion" ? (
            <button
              key={clave}
              type="button"
              className={estilos["cuadro"]}
              onClick={() => setVentana({ tipo: "resumen", resumen: c.resumenDeHoy })}
            >
              <span>{cuadro.texto}</span>
              <b>{cuadro.valor}</b>
            </button>
          ) : (
            <button
              key={clave}
              type="button"
              className={estilos["cuadro"]}
              aria-pressed={filtro === clave}
              onClick={() => setFiltro(filtro === clave ? null : clave)}
            >
              <span>{cuadro.texto}</span>
              <b>{cuadro.valor}</b>
            </button>
          );
        })}
      </div>
      <div className={estilos["navegacion"]}>
        <a
          className={estilos["enlace-con-icono"]}
          href={c.anterior.href}
          aria-label={c.anterior.texto}
        >
          <Icono clave="atras" decorativo />
        </a>
        <span className={estilos["periodo"]} aria-live="polite">
          {c.periodo}
        </span>
        <a
          className={`${estilos["enlace-con-icono"]} ${estilos["siguiente"]}`}
          href={c.siguiente.href}
          aria-label={c.siguiente.texto}
        >
          <Icono clave="atras" decorativo />
        </a>
        <a className={estilos["enlace"]} href={c.hoy.href}>
          {c.hoy.texto}
        </a>
        <span className={estilos["vistas"]}>
          <a
            className={estilos["enlace"]}
            href={c.semana.href}
            aria-current={c.vista === "semana" ? "true" : undefined}
          >
            {c.semana.texto}
          </a>
          <a
            className={estilos["enlace"]}
            href={c.mes.href}
            aria-current={c.vista === "mes" ? "true" : undefined}
          >
            {c.mes.texto}
          </a>
        </span>
        <span className={estilos["espacio"]} />
        {c.bloquear === null ? null : (
          <a className={estilos["enlace"]} href={c.bloquear.href}>
            {c.bloquear.texto}
          </a>
        )}
      </div>
      <div className={estilos["filtros"]}>
        <div className={estilos["buscador"]}>
          <Campo
            dato="buscar-en-el-calendario"
            etiqueta={c.textos.buscar}
            tipo="search"
            valor={consulta}
            alCambiar={setConsulta}
            autoComplete="off"
          />
        </div>
        {c.tipos.map((t) => (
          <Boton
            key={t.id}
            variante="secundaria"
            presionado={elegidos.has(t.id)}
            alTocar={() => setElegidos(alternar(elegidos, t.id))}
          >
            {t.nombre}
          </Boton>
        ))}
      </div>
      {c.vacio === null ? (
        <div className={estilos["caja"]} tabIndex={0} role="region" aria-label={c.textos.titulo}>
          <div
            style={{
              minWidth: `calc(var(--columna-de-habitacion) + ${n} * var(--columna-de-dia))`,
            }}
          >
            <div className={`${estilos["fila"]} ${estilos["cabecera"]}`}>
              <div className={estilos["rotulo"]}>{c.textos.habitacion}</div>
              <div
                className={estilos["dias"]}
                style={{ gridTemplateColumns: `repeat(${n}, minmax(0, 1fr))` }}
              >
                {c.dias.map((dia, i) => (
                  <button
                    key={dia.fecha}
                    type="button"
                    className={estilos["dia"]}
                    data-hoy={si(dia.esHoy)}
                    data-fin-de-semana={si(dia.esFinDeSemana)}
                    aria-label={dia.etiqueta}
                    onClick={() => {
                      const resumen = c.resumenes[i];
                      if (resumen !== undefined) setVentana({ tipo: "resumen", resumen });
                    }}
                  >
                    <span className={estilos["dow"]}>{dia.diaDeLaSemana}</span>
                    <b>{dia.numero}</b>
                    <span className={estilos["medidor"]} aria-hidden="true">
                      <i style={{ width: `${dia.porcentaje}%` }} />
                    </span>
                    <span className={estilos["porcentaje"]} aria-hidden="true">
                      {dia.textoDelPorcentaje}
                    </span>
                  </button>
                ))}
              </div>
            </div>
            {tipos.map((t) => {
              const plegado = plegados.has(t.id);
              return (
                <div key={t.id}>
                  <div className={`${estilos["fila"]} ${estilos["tipo"]}`}>
                    <div className={estilos["rotulo"]}>
                      <button
                        type="button"
                        className={estilos["pliegue"]}
                        aria-expanded={!plegado}
                        onClick={() => setPlegados(alternar(plegados, t.id))}
                      >
                        <Icono clave="desplegar" decorativo tamano="chico" />
                        <span>{t.nombre}</span>
                      </button>
                      <span className={estilos["subtitulo"]}>{t.subtitulo}</span>
                    </div>
                    <div
                      className={estilos["cupos"]}
                      style={{ gridTemplateColumns: `repeat(${n}, minmax(0, 1fr))` }}
                    >
                      {t.cupos.map((cupo, i) => (
                        <div
                          key={c.dias[i]?.fecha ?? i}
                          className={estilos["cupo"]}
                          data-hoy={si(c.dias[i]?.esHoy === true)}
                          data-fin-de-semana={si(c.dias[i]?.esFinDeSemana === true)}
                          data-sin-libres={si(cupo.sinLibres)}
                        >
                          <b aria-hidden="true">{cupo.libres}</b>
                          <span className={estilos["solo-lector"]}>{cupo.etiqueta}</span>
                        </div>
                      ))}
                    </div>
                  </div>
                  {plegado ? null : t.filas.map(filas)}
                </div>
              );
            })}
          </div>
        </div>
      ) : (
        <p className={estilos["vacio"]}>{c.vacio}</p>
      )}
      <ul className={estilos["leyenda"]} aria-label={c.textos.referencias}>
        {c.leyenda.map((l) => (
          <li key={l.clave}>
            <i data-estado={l.clave}>
              <Icono clave={ICONO_DEL_ESTADO[l.clave]} decorativo tamano="chico" />
              {l.texto}
            </i>
          </li>
        ))}
      </ul>
      <Superposicion
        abierta={ventana !== null}
        titulo={
          ventana === null
            ? ""
            : ventana.tipo === "resumen"
              ? ventana.resumen.titulo
              : ventana.tipo === "reserva"
                ? ventana.barra.ventana.titulo
                : ventana.bloqueo.titulo
        }
        proposito="vistazo"
        alCerrar={() => setVentana(null)}
        cerrable
        etiquetaDeCerrar={c.textos.cerrar}
      >
        {ventana === null ? null : ventana.tipo === "resumen" ? (
          <CuerpoDelResumen resumen={ventana.resumen} />
        ) : ventana.tipo === "reserva" ? (
          <CuerpoDeLaReserva barra={ventana.barra} />
        ) : (
          <CuerpoDelBloqueo bloqueo={ventana.bloqueo} />
        )}
      </Superposicion>
    </div>
  );
}
