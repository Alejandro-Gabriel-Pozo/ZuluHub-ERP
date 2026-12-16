"use client";

import { useRouter } from "next/navigation";
import { useRef, useState } from "react";
import type { ErrorPublico } from "../../../../../src/capacidades/experiencia/respuesta";
import { Boton } from "../../componentes/Boton.cliente";
import { Campo } from "../../componentes/Campo";
import { CampoImporte } from "../../componentes/CampoImporte";
import { ErrorDeRespuesta } from "../../patrones/ErrorDeRespuesta";
import { Pila } from "../../primitivas/Pila";
import {
  alternarMedida,
  agregarLista,
  alternarPlato,
  alternarPlatoDeLista,
  alternarSeccionEntera,
  cambiarCantidadDeLaSeccion,
  cambiarCantidadDeLista,
  cambiarCantidadDelPlato,
  estadoInicial,
  fijarModo,
  fijarOpcion,
  quitarLista,
  type CartaParaArmar,
  type EstadoDeLaPromocion,
} from "./modelo-de-promocion";
import {
  dondeFalla,
  pedidoDeEdicion,
  pedidoDeLaPromocion,
  rechazoConNombres,
  resumenDeLaPromocion,
  sePuedeGuardar,
  type DondeFalla,
  type PedidoDeEdicion,
  type PedidoDePromocion,
} from "./armado-de-la-promocion";
import { rutaDeLaPromocionGuardada } from "./modelo-de-lista-de-promociones";
import estilos from "./PantallaDePromocion.module.css";
import { ResumenDeLaPromocion } from "./ResumenDeLaPromocion";
import { ListaDeLaPromocion, type CambiosDeLaLista } from "./ListaDeLaPromocion.cliente";
import { SeccionDeLaPromocion, type CambiosDeLaSeccion } from "./SeccionDeLaPromocion.cliente";
import type { TextosDePromocion } from "./textos-de-promocion";

/** Lo que devuelve la acción de servidor: el error ya traducido, o que quedó guardada (`yaExistia` si era un reintento). */
export type ResultadoDeGuardarLaPromocion = Readonly<
  { error: ErrorPublico } | { error: null; yaExistia: boolean }
>;

export type PropsDePantallaDePromocion = Readonly<{
  carta: CartaParaArmar;
  textos: TextosDePromocion;
  /** La acción de servidor (`crearLaPromocionAccion`): la empresa y la persona no viajan, las decide el servidor. */
  guardar: (pedido: PedidoDePromocion | PedidoDeEdicion) => Promise<ResultadoDeGuardarLaPromocion>;
  /** El mensaje genérico ya traducido (datos, no una función): sale cuando un rechazo dice un lugar o plato que la pantalla no puede nombrar. */
  errorGenerico: ErrorPublico;
  /** Al editar (PR-C2): lo que ya estaba marcado y la promoción con la versión que se vio. Nombre y precio quedan de solo lectura; guardar cambia únicamente «Qué lleva». */
  edicion?: Readonly<{
    estado: EstadoDeLaPromocion;
    promocionId: string;
    versionEsperada: number;
  }>;
}>;

const nuevasClaves = () => ({
  id: crypto.randomUUID(),
  precioId: crypto.randomUUID(),
  versionId: crypto.randomUUID(),
});

/**
 * «Nueva promoción» (E8-T10; maqueta «Armar promoción por secciones», aprobada por el dueño el 15/12/2026): nombre, precio y «Qué lleva» por secciones, con «Así queda» al lado. Todo lo que
 * la persona toca cambia un estado puro (`modelo-de-promocion.ts`) y «Guardar versión» manda el pedido armado con ese modelo. Qué es válido (que el plato exista y se venda, la medida sea suya,
 * los topes) y quién puede lo decide el servidor al guardar: acá solo se frena lo que no tiene sentido mandar (sin nombre, sin precio, sin nada marcado o con una medida sin tocar). Repetir
 * «Guardar versión» (clic doble, reintento) no duplica: los tres identificadores del pedido se generan una vez por promoción y el servidor devuelve la ya creada; el segundo toque mientras se
 * envía se ignora. Al guardar bien vuelve a la lista de promociones con el aviso «Guardado» y la fila nueva resaltada (DEC-CAT-063); si el servidor rechaza un lugar o un plato, el aviso dice cuál (DEC-CAT-064).
 */
export function PantallaDePromocion({
  carta,
  textos,
  guardar,
  errorGenerico,
  edicion,
}: PropsDePantallaDePromocion) {
  const [estado, setEstado] = useState<EstadoDeLaPromocion>(edicion?.estado ?? estadoInicial());
  const [abiertas, setAbiertas] = useState<ReadonlySet<string>>(new Set());
  const [claves] = useState(nuevasClaves);
  const [error, setError] = useState<ErrorPublico | null>(null);
  const [enviando, setEnviando] = useState(false);
  /** Dónde falló el último guardado, mientras no se toque nada (el estado es el mismo objeto): ahí se marca en rojo. */
  const [fallo, setFallo] = useState<Readonly<{
    donde: DondeFalla;
    estado: EstadoDeLaPromocion;
  }> | null>(null);
  const router = useRouter();
  /** El segundo toque no manda un segundo envío: el estado se actualiza después del toque, la marca no. */
  const enCurso = useRef(false);

  const cambios: CambiosDeLaSeccion = {
    alternarEntera: (s) => {
      setEstado((e) => alternarSeccionEntera(e, carta, s));
    },
    alternarPlato: (s, p) => {
      setEstado((e) => alternarPlato(e, carta, s, p));
    },
    fijarModo: (s, m) => {
      setEstado((e) => fijarModo(e, s, m));
    },
    cantidadDeLaSeccion: (s, d) => {
      setEstado((e) => cambiarCantidadDeLaSeccion(e, s, d));
    },
    cantidadDelPlato: (s, p, d) => {
      setEstado((e) => cambiarCantidadDelPlato(e, s, p, d));
    },
    alternarMedida: (s, p, m) => {
      setEstado((e) => alternarMedida(e, carta, s, p, m));
    },
    fijarOpcion: (s, p, g, o) => {
      setEstado((e) => fijarOpcion(e, s, p, g, o));
    },
  };

  const cambiosDeLasListas: CambiosDeLaLista = {
    alternarPlato: (i, p) => {
      setEstado((e) => alternarPlatoDeLista(e, carta, i, p));
    },
    cantidad: (i, d) => {
      setEstado((e) => cambiarCantidadDeLista(e, i, d));
    },
    quitar: (i) => {
      setEstado((e) => quitarLista(e, i));
    },
  };

  const alAbrir = (seccionId: string) => {
    setAbiertas((actuales) => {
      const nuevas = new Set(actuales);
      if (!nuevas.delete(seccionId)) nuevas.add(seccionId);
      return nuevas;
    });
  };

  const guardable = sePuedeGuardar(estado, carta, edicion === undefined);
  const falla = fallo !== null && fallo.estado === estado ? fallo.donde : null;

  const enviar = async () => {
    if (enCurso.current || !guardable) return;
    enCurso.current = true;
    setEnviando(true);
    setError(null);
    setFallo(null);
    let navega = false;
    try {
      const pedido =
        edicion === undefined
          ? pedidoDeLaPromocion(estado, carta, claves)
          : pedidoDeEdicion(estado, carta, edicion, claves.versionId);
      const r = await guardar(pedido);
      if (r.error !== null) {
        setError(rechazoConNombres(r.error, pedido, carta, errorGenerico, textos.lugarAElegir));
        const donde = dondeFalla(r.error, pedido, carta);
        setFallo(donde === null ? null : { donde, estado });
        return;
      }
      // Guardada (o ya existía: un reintento): vuelve a la lista; el aviso y la fila a resaltar viajan por la dirección como texto plano.
      router.push(rutaDeLaPromocionGuardada(edicion?.promocionId ?? claves.id));
      navega = true;
    } finally {
      // Si navega, el botón sigue ocupado hasta que se va la pantalla: un toque más no manda otro envío.
      if (!navega) {
        enCurso.current = false;
        setEnviando(false);
      }
    }
  };

  return (
    <form
      onSubmit={(evento) => {
        evento.preventDefault();
        void enviar();
      }}
    >
      <div className={estilos["escena"]}>
        <section className={estilos["panel"]} aria-labelledby="promocion-que-lleva">
          <div className={estilos["datos"]}>
            <Campo
              dato="nombre-de-la-promocion"
              etiqueta={textos.nombre}
              autoComplete="off"
              valor={estado.nombre}
              alCambiar={(nombre) => {
                setEstado((e) => ({ ...e, nombre }));
              }}
              deshabilitado={enviando || edicion !== undefined}
            />
            <CampoImporte
              dato="precio-de-la-promocion"
              etiqueta={textos.precio}
              valor={estado.precio}
              alCambiar={(precio) => {
                setEstado((e) => ({ ...e, precio }));
              }}
              deshabilitado={enviando || edicion !== undefined}
            />
          </div>
          <h2 id="promocion-que-lleva">{textos.queLleva}</h2>
          <ul className={estilos["lista"]}>
            {carta.secciones.map((s) => (
              <SeccionDeLaPromocion
                key={s.id}
                seccion={s}
                estado={estado}
                carta={carta}
                textos={textos}
                abierta={abiertas.has(s.id)}
                alAbrir={alAbrir}
                cambios={cambios}
                deshabilitado={enviando}
                falla={falla}
              />
            ))}
            {estado.listas.map((l, i) => (
              <ListaDeLaPromocion
                // El lugar no tiene otra identidad que su posición: se agrega al final y se quita por posición.
                key={i}
                indice={i}
                lista={l}
                carta={carta}
                textos={textos}
                cambios={cambiosDeLasListas}
                deshabilitado={enviando}
                falla={falla}
              />
            ))}
          </ul>
          <div>
            <Boton
              variante="secundaria"
              deshabilitado={enviando}
              alTocar={() => {
                setEstado(agregarLista);
              }}
            >
              {textos.agregarLugarAElegir}
            </Boton>
          </div>
        </section>
        <aside
          className={`${estilos["panel"]} ${estilos["resumen"]}`}
          aria-labelledby="promocion-asi-queda"
        >
          <Pila separacion={3}>
            <h2 id="promocion-asi-queda">{textos.asiQueda}</h2>
            <ResumenDeLaPromocion textos={textos} renglones={resumenDeLaPromocion(estado, carta)} />
            {error === null ? null : <ErrorDeRespuesta error={error} />}
            <Boton tipo="submit" ancho="completo" enviando={enviando} deshabilitado={!guardable}>
              {textos.guardarVersion}
            </Boton>
          </Pila>
        </aside>
      </div>
    </form>
  );
}
