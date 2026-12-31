"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { Boton } from "../../componentes/Boton.cliente";
import { Campo } from "../../componentes/Campo";
import { Icono } from "../../iconos/Icono";
import { Superposicion } from "../../patrones/Superposicion";
import { aplicarEstilos } from "../../primitivas/aplicar-estilos";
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

/** Las medidas de la grilla van por CSSOM, no con `style=` (la CSP real de la app los bloquea): cada elemento recibe sus variables (`--n`, `--i`, `--l`, `--p`) y la hoja de estilos hace la cuenta. */
const con =
  (variables: Readonly<Record<string, number>>) =>
  (elemento: HTMLElement | null): void =>
    aplicarEstilos(
      elemento,
      Object.fromEntries(Object.entries(variables).map(([k, v]) => [k, String(v)])),
    );
const si = (valor: boolean): "si" | "no" => (valor ? "si" : "no");

function BarraDeEstadia({
  barra,
  apagada,
  alTocar,
}: Readonly<{ barra: BarraDelCalendario; apagada: boolean; alTocar: () => void }>) {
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
      ref={con({ "--i": barra.inicio, "--l": barra.largo })}
      onClick={alTocar}
    >
      <span className={estilos["linea-uno"]}>
        <Icono clave={ICONO_DEL_ESTADO[barra.estado]} decorativo tamano="chico" />
        {barra.grupo ? <Icono clave={ICONO_DEL_ESTADO.grupo} decorativo tamano="chico" /> : null}
        <span className={estilos["huesped"]}>{barra.huesped}</span>
      </span>
      <span className={estilos["linea-dos"]}>{barra.segundaLinea}</span>
      <span className={estilos["solo-lector"]}>{barra.descripcion}</span>
    </button>
  );
}

/** ¿Algún bloqueo de la fila pisa a alguna reserva? Entonces las reservas se achican y el bloqueo va en una franja propia: se ven y se tocan los dos (0314). */
const sePisan = (fila: FilaDeHabitacion): boolean =>
  fila.bloqueos.some((x) =>
    fila.barras.some((r) => r.inicio < x.inicio + x.largo && x.inicio < r.inicio + r.largo),
  );

function BarraDeBloqueo({
  bloqueo,
  etiqueta,
  alTocar,
}: Readonly<{
  bloqueo: BloqueoDelCalendarioArmado;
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
      ref={con({ "--i": bloqueo.inicio, "--l": bloqueo.largo })}
      onClick={alTocar}
    >
      <span className={estilos["linea-uno"]}>
        <Icono clave={ICONO_DEL_ESTADO.bloqueo} decorativo tamano="chico" />
        <span className={estilos["huesped"]}>{etiqueta}</span>
      </span>
      <span className={estilos["linea-dos"]}>{bloqueo.motivo}</span>
      <span className={estilos["solo-lector"]}>{bloqueo.descripcion}</span>
    </button>
  );
}

export function CalendarioDeHabitaciones({
  calendario: c,
}: Readonly<{ calendario: CalendarioArmado }>) {
  const [filtro, setFiltro] = useState<FiltroDeLosCuadros>(null);
  const [consulta, setConsulta] = useState("");
  const [fecha, setFecha] = useState(c.irAFecha.valor);
  const router = useRouter();
  /** Elegir un día lleva a su semana o su mes; el servidor valida el día y, si no es una fecha admitida, muestra el período de hoy. */
  const irA = (valor: string) => {
    setFecha(valor);
    if (/^\d{4}-\d{2}-\d{2}$/.test(valor)) router.push(`${c.irAFecha.base}${valor}`);
  };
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
      <div className={estilos["pista"]} data-con-franja={si(sePisan(fila))}>
        {c.dias.map((dia, i) =>
          dia.esFinDeSemana || dia.esHoy ? (
            <span
              key={dia.fecha}
              aria-hidden="true"
              className={estilos["sombra"]}
              data-hoy={si(dia.esHoy)}
              ref={con({ "--i": i })}
            />
          ) : null,
        )}
        {fila.bloqueos.map((bloqueo) => (
          <BarraDeBloqueo
            key={bloqueo.id}
            bloqueo={bloqueo}
            etiqueta={c.textos.bloqueo}
            alTocar={() => setVentana({ tipo: "bloqueo", bloqueo })}
          />
        ))}
        {fila.barras.map((barra) => (
          <BarraDeEstadia
            key={barra.id}
            barra={barra}
            apagada={!coincideLaBarra(barra, consulta, filtro)}
            alTocar={() => setVentana({ tipo: "reserva", barra })}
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
        <span className={estilos["fecha"]}>
          <Campo
            dato="fecha-del-calendario"
            etiqueta={c.textos.fecha}
            tipo="date"
            valor={fecha}
            alCambiar={irA}
          />
        </span>
        <span className={estilos["espacio"]} />
        {c.bloquear === null ? null : (
          <a className={estilos["enlace"]} href={c.bloquear.href}>
            {c.bloquear.texto}
          </a>
        )}
        {c.nuevaReserva === null ? null : (
          <a className={estilos["enlace"]} href={c.nuevaReserva.href}>
            {c.nuevaReserva.texto}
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
        <div className={estilos["caja"]} role="region" aria-label={c.textos.titulo}>
          <div className={estilos["cuadricula"]} ref={con({ "--n": n })}>
            <div className={`${estilos["fila"]} ${estilos["cabecera"]}`}>
              <div className={estilos["rotulo"]}>{c.textos.habitacion}</div>
              <div className={estilos["dias"]}>
                {c.dias.map((dia, i) => (
                  <button
                    key={dia.fecha}
                    type="button"
                    className={estilos["dia"]}
                    data-hoy={si(dia.esHoy)}
                    data-fin-de-semana={si(dia.esFinDeSemana)}
                    onClick={() => {
                      const resumen = c.resumenes[i];
                      if (resumen !== undefined) setVentana({ tipo: "resumen", resumen });
                    }}
                  >
                    <span className={estilos["dow"]}>{dia.diaDeLaSemana}</span>
                    <b>{dia.numero}</b>
                    <span className={estilos["medidor"]} aria-hidden="true">
                      <i ref={con({ "--p": dia.porcentaje })} />
                    </span>
                    <span className={estilos["porcentaje"]} aria-hidden="true">
                      {dia.textoDelPorcentaje}
                    </span>
                    <span className={estilos["solo-lector"]}>{dia.descripcion}</span>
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
                        <span className={estilos["pliegue-fila"]}>
                          <Icono clave="desplegar" decorativo tamano="chico" />
                          <span>{t.nombre}</span>
                        </span>
                        <span className={estilos["subtitulo"]}>{t.subtitulo}</span>
                      </button>
                    </div>
                    <div className={estilos["cupos"]}>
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
