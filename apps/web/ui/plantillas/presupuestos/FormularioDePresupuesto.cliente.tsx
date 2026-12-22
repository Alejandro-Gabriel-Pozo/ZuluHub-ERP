"use client";

import { useState, useTransition } from "react";
import type { ErrorPublico } from "../../../../../src/capacidades/experiencia/respuesta";
import {
  TOPE_DE_CARACTERES_DE_LA_DESCRIPCION_DE_SECCION,
  TOPE_DE_CARACTERES_DEL_MOTIVO_DE_PRESUPUESTO,
  TOPE_DE_CARACTERES_DEL_TITULO_DE_PRESUPUESTO,
} from "../../../../../src/primitivas/texto/textos-de-presupuesto";
import { AreaDeTexto } from "../../componentes/AreaDeTexto";
import { Boton } from "../../componentes/Boton.cliente";
import { Campo } from "../../componentes/Campo";
import { Selector } from "../../componentes/Selector";
import { ErrorDeRespuesta } from "../../patrones/ErrorDeRespuesta";
import {
  conRenglon,
  idSiguiente,
  renglonVacio,
  sinRenglon,
} from "../facturacion/eleccion-de-emision";
import { PasoDeLosRenglones } from "../facturacion/PasosDeEmision";
import {
  contenidoDelFormulario,
  seccionVacia,
  t,
  vistaDeLosRenglonesDelPresupuesto,
  type Formulario,
  type SeccionEscrita,
} from "./modelo-de-presupuestos";
import estilos from "./Presupuestos.module.css";
import { rutaDelPresupuesto } from "./rutas-de-presupuestos";

type Contenido = ReturnType<typeof contenidoDelFormulario>;

/** Qué se está haciendo. Las claves las fija la página en el servidor: repetir el envío no duplica. */
export type Operacion =
  | Readonly<{ tipo: "CREAR"; claveDeCreacion: string }>
  | Readonly<{ tipo: "EDITAR"; presupuestoId: string; versionEsperada: number }>
  | Readonly<{
      tipo: "REEMPLAZAR";
      claveDeCreacion: string;
      reemplazaA: string;
      versionEsperada: number;
    }>;

export type GuardarPresupuesto = (
  pedido: Readonly<Record<string, unknown>>,
) => Promise<
  | Readonly<{ ok: true; dato: Readonly<{ presupuestoId: string }> }>
  | Readonly<{ ok: false; error: ErrorPublico }>
>;

export type ClienteParaElegir = Readonly<{ id: string; nombre: string }>;

const pedidoDe = (operacion: Operacion, contenido: Contenido, motivo: string) => {
  const { tipo, ...claves } = operacion;
  return { ...claves, ...(tipo === "REEMPLAZAR" ? { motivo } : {}), contenido };
};

/** El alta, la edición de un borrador y el reemplazo de un presupuesto (P3). El total y los importes los calcula el servidor al guardar. */
export function FormularioDePresupuesto({
  operacion,
  inicial,
  clientes,
  discriminaIva,
  guardar,
}: Readonly<{
  operacion: Operacion;
  inicial: Formulario;
  clientes: readonly ClienteParaElegir[];
  discriminaIva: boolean;
  guardar: GuardarPresupuesto;
}>) {
  const [f, setF] = useState<Formulario>(inicial);
  const [motivo, setMotivo] = useState("");
  const [error, setError] = useState<ErrorPublico | null>(null);
  const [enviando, empezar] = useTransition();
  const vista = vistaDeLosRenglonesDelPresupuesto(discriminaIva);

  const cambiar = (cambios: Partial<Formulario>) => {
    setF((previo) => ({ ...previo, ...cambios }));
  };
  const cambiarSeccion = (id: number, cambios: (s: SeccionEscrita) => Partial<SeccionEscrita>) => {
    setF((previo) => ({
      ...previo,
      secciones: previo.secciones.map((s) => (s.id === id ? { ...s, ...cambios(s) } : s)),
    }));
  };

  function enviar(): void {
    setError(null);
    empezar(async () => {
      const respuesta = await guardar(
        pedidoDe(operacion, contenidoDelFormulario(f, discriminaIva), motivo),
      );
      if (respuesta.ok) window.location.assign(rutaDelPresupuesto(respuesta.dato.presupuestoId));
      else setError(respuesta.error);
    });
  }

  return (
    <form
      className={estilos["raiz"]}
      onSubmit={(evento) => {
        evento.preventDefault();
        if (!enviando) enviar();
      }}
    >
      <Selector
        dato="cliente-del-presupuesto"
        etiqueta={t("presupuestos.campo.cliente")}
        textoDeElegir={t("presupuestos.campo.cliente")}
        valor={f.parteId}
        opciones={clientes.map((c) => ({ valor: c.id, etiqueta: c.nombre }))}
        alCambiar={(parteId) => {
          cambiar({ parteId });
        }}
        requerido
      />
      <Campo
        dato="titulo-del-presupuesto"
        etiqueta={t("presupuestos.campo.titulo")}
        valor={f.titulo}
        largoMaximo={TOPE_DE_CARACTERES_DEL_TITULO_DE_PRESUPUESTO}
        alCambiar={(titulo) => {
          cambiar({ titulo });
        }}
      />
      <Campo
        dato="titulo-del-presupuesto"
        etiqueta={t("presupuestos.campo.subtitulo")}
        valor={f.subtitulo}
        largoMaximo={TOPE_DE_CARACTERES_DEL_TITULO_DE_PRESUPUESTO}
        alCambiar={(subtitulo) => {
          cambiar({ subtitulo });
        }}
      />
      <Campo
        dato="titulo-del-presupuesto"
        etiqueta={t("presupuestos.campo.destinatario")}
        valor={f.destinatario}
        largoMaximo={TOPE_DE_CARACTERES_DEL_TITULO_DE_PRESUPUESTO}
        alCambiar={(destinatario) => {
          cambiar({ destinatario });
        }}
      />
      <Campo
        dato="servicio-del-presupuesto"
        tipo="date"
        etiqueta={t("presupuestos.campo.servicio_desde")}
        valor={f.servicioDesde}
        alCambiar={(servicioDesde) => {
          cambiar({ servicioDesde });
        }}
      />
      <Campo
        dato="servicio-del-presupuesto"
        tipo="date"
        etiqueta={t("presupuestos.campo.servicio_hasta")}
        valor={f.servicioHasta}
        alCambiar={(servicioHasta) => {
          cambiar({ servicioHasta });
        }}
      />
      <Campo
        dato="validez-del-presupuesto"
        tipo="date"
        etiqueta={t("presupuestos.campo.vale_hasta")}
        valor={f.validezHasta}
        alCambiar={(validezHasta) => {
          cambiar({ validezHasta });
        }}
      />
      {f.secciones.map((s) => (
        <section key={s.id} className={estilos["seccion"]}>
          <Campo
            dato="seccion-del-presupuesto"
            etiqueta={t("presupuestos.campo.seccion")}
            valor={s.titulo}
            largoMaximo={TOPE_DE_CARACTERES_DEL_TITULO_DE_PRESUPUESTO}
            alCambiar={(titulo) => {
              cambiarSeccion(s.id, () => ({ titulo }));
            }}
          />
          <AreaDeTexto
            dato="seccion-del-presupuesto"
            etiqueta={t("presupuestos.campo.descripcion_de_seccion")}
            valor={s.descripcion}
            alCambiar={(descripcion) => {
              cambiarSeccion(s.id, () => ({
                descripcion: descripcion.slice(0, TOPE_DE_CARACTERES_DE_LA_DESCRIPCION_DE_SECCION),
              }));
            }}
          />
          <PasoDeLosRenglones
            vista={vista}
            renglones={s.renglones}
            alCambiar={(id, cambios) => {
              cambiarSeccion(s.id, (x) => ({ renglones: conRenglon(x.renglones, id, cambios) }));
            }}
            alAgregar={() => {
              cambiarSeccion(s.id, (x) => ({
                renglones: [...x.renglones, renglonVacio(idSiguiente(x.renglones))],
              }));
            }}
            alQuitar={(id) => {
              cambiarSeccion(s.id, (x) => ({ renglones: sinRenglon(x.renglones, id) }));
            }}
          />
          {f.secciones.length > 1 ? (
            <Boton
              variante="secundaria"
              ancho="completo"
              alTocar={() => {
                cambiar({ secciones: f.secciones.filter((x) => x.id !== s.id) });
              }}
            >
              {t("presupuestos.accion.quitar_seccion")}
            </Boton>
          ) : null}
        </section>
      ))}
      <Boton
        variante="secundaria"
        ancho="completo"
        alTocar={() => {
          cambiar({
            secciones: [
              ...f.secciones,
              seccionVacia(f.secciones.reduce((m, s) => Math.max(m, s.id), 0) + 1),
            ],
          });
        }}
      >
        {t("presupuestos.accion.agregar_seccion")}
      </Boton>
      {operacion.tipo === "REEMPLAZAR" ? (
        <Campo
          dato="motivo-del-presupuesto"
          etiqueta={t("presupuestos.campo.motivo")}
          valor={motivo}
          largoMaximo={TOPE_DE_CARACTERES_DEL_MOTIVO_DE_PRESUPUESTO}
          alCambiar={setMotivo}
        />
      ) : null}
      {error === null ? null : <ErrorDeRespuesta error={error} />}
      <Boton tipo="submit" ancho="completo" deshabilitado={enviando}>
        {t("presupuestos.accion.guardar")}
      </Boton>
    </form>
  );
}
