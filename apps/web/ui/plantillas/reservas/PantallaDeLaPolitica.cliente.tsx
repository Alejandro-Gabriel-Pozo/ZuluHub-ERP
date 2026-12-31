"use client";

import { useRef, useState } from "react";
import type { ErrorPublico, Respuesta } from "../../../../../src/capacidades/experiencia/respuesta";
import type { DiccionarioResuelto } from "../../../../../src/capacidades/vocabulario/vocabulario";
import { texto } from "../../../../../src/capacidades/vocabulario/vocabulario";
import { textoDePoliticaDeCancelacionDesdeTexto } from "../../../../../src/primitivas/texto/texto-de-politica-de-cancelacion";
import { AreaDeTexto } from "../../componentes/AreaDeTexto";
import { Aviso } from "../../componentes/Aviso";
import { Boton } from "../../componentes/Boton.cliente";
import { CampoNumero } from "../../componentes/CampoNumero";
import { GrupoDeOpciones } from "../../componentes/GrupoDeOpciones";
import { ErrorDelDetalle } from "../../patrones/ErrorDelDetalle";
import { useEnvioConClave } from "../../patrones/useEnvioConClave";
import { useEsperaTrasElAviso } from "../../patrones/useEsperaTrasElAviso";
import estilos from "./Reservas.module.css";

/** La misma forma que arma `politica-de-cancelacion-web.ts` (la UI no importa la composición). */
export type PoliticaDeLaPantalla = Readonly<{
  sucursalId: string;
  politicaId: string | null;
  texto: string;
  tramos: readonly Readonly<{ dias: number; porcentaje: number; destino: string }>[];
  diasMaximos: number;
  tramosMaximos: number;
  largoMaximoDelTexto: number;
}>;

export type PropsDePantallaDeLaPolitica = Readonly<{
  inicial: PoliticaDeLaPantalla;
  guardar: (pedido: unknown) => Promise<Respuesta<Readonly<{ politicaId: string }>>>;
  /** Vuelve a leer la vigente, cuando otra persona la cambió. */
  ver: () => Promise<Respuesta<PoliticaDeLaPantalla>>;
  diccionario?: DiccionarioResuelto;
  esperaEntreVerificacionesMs?: number;
}>;

const ENTERO = { decimales: 0, enterosMaximos: 3 } as const;
const CAMBIO = "RESERVAS_POLITICA_CAMBIO";

type Fila = Readonly<{ clave: number; dias: string; porcentaje: string; destino: string }>;

const aFilas = (p: PoliticaDeLaPantalla): Fila[] =>
  p.tramos.map((t, i) => ({
    clave: i,
    dias: String(t.dias),
    porcentaje: String(t.porcentaje),
    destino: t.destino,
  }));

const entero = (escrito: string, maximo: number): number | null => {
  if (!/^\d{1,3}$/.test(escrito)) return null;
  const n = Number(escrito);
  return n <= maximo ? n : null;
};

/**
 * La política de cancelación de la sucursal: sus tramos, el texto del hotel y «Guardar». Guarda una versión NUEVA diciendo cuál veía: si otra persona guardó antes, no la pisa, muestra la vigente y
 * deja volver a intentar. Un doble toque o un corte de red reusan la misma clave: una sola versión.
 */
export function PantallaDeLaPolitica({
  inicial,
  guardar,
  ver,
  diccionario = {},
  esperaEntreVerificacionesMs,
}: PropsDePantallaDeLaPolitica) {
  const [anteriorId, setAnteriorId] = useState(inicial.politicaId);
  const [filas, setFilas] = useState<readonly Fila[]>(() => aFilas(inicial));
  const [mensaje, setMensaje] = useState(inicial.texto);
  const [intento, setIntento] = useState(false);
  const [error, setError] = useState<ErrorPublico | null>(null);
  const [guardado, setGuardado] = useState<object | null>(null);
  /** La que guardó otra persona: se muestra al lado de lo escrito, que no se pierde. */
  const [deOtro, setDeOtro] = useState<PoliticaDeLaPantalla | null>(null);
  // Un segundo toque justo después de un aviso no cuenta: ni repite lo guardado ni pisa lo que todavía no se leyó.
  const recienAvisado = useEsperaTrasElAviso(deOtro ?? guardado);
  const siguienteClave = useRef(filas.length);
  const delToque = useRef<object | null>(null);
  const fijado = useRef<object | null>(null);

  const envio = useEnvioConClave<Readonly<{ politicaId: string }>, ErrorPublico>({
    textos: {
      sinConexion: texto(diccionario, "conexion.no_se_puede_enviar"),
      verificando: texto(diccionario, "conexion.verificando"),
    },
    ...(esperaEntreVerificacionesMs === undefined ? {} : { esperaEntreVerificacionesMs }),
    enviar: async (clave) => {
      // El pedido se fija con la clave: un reintento manda lo mismo aunque la pantalla haya cambiado.
      fijado.current ??= delToque.current;
      const respuesta = await guardar({ ...fijado.current, clave });
      if (!respuesta.ok && respuesta.error.presentacion === "INESPERADO") {
        throw new Error("Resultado inesperado: se reintenta con la misma clave");
      }
      fijado.current = null;
      if (respuesta.ok) {
        setAnteriorId(respuesta.dato.politicaId);
        setGuardado(respuesta.dato);
        setDeOtro(null);
        return { ok: true, valor: respuesta.dato };
      }
      setError(respuesta.error);
      if (respuesta.error.codigo === CAMBIO) {
        const vigente = await ver();
        if (vigente.ok && vigente.dato.sucursalId === inicial.sucursalId) {
          setAnteriorId(vigente.dato.politicaId);
          setDeOtro(vigente.dato);
        }
      }
      return { ok: false, rechazo: respuesta.error };
    },
  });

  const incierto = envio.estado.tipo === "incierto";
  const editable = !envio.enCurso && !incierto;
  const leido = textoDePoliticaDeCancelacionDesdeTexto(mensaje, inicial.largoMaximoDelTexto);
  const diasRepetidos = new Set(filas.map((f) => Number(f.dias))).size !== filas.length;
  const invalida =
    !leido.ok ||
    diasRepetidos ||
    filas.some(
      (f) =>
        entero(f.dias, inicial.diasMaximos) === null ||
        entero(f.porcentaje, 100) === null ||
        f.destino === "",
    );

  function editar(): void {
    setGuardado(null);
    setError(null);
    envio.reiniciar();
  }
  function cambiar(clave: number, cambios: Partial<Fila>): void {
    setFilas((previas) => previas.map((f) => (f.clave === clave ? { ...f, ...cambios } : f)));
    editar();
  }

  function tocarGuardar(): void {
    if (!editable || recienAvisado()) return;
    setIntento(true);
    if (invalida) return;
    setError(null);
    delToque.current = {
      anteriorId,
      sucursalId: inicial.sucursalId,
      texto: mensaje,
      tramos: filas.map((f) => ({
        dias: Number(f.dias),
        porcentaje: Number(f.porcentaje),
        destino: f.destino,
      })),
    };
    envio.enviar();
  }

  const avisoDelTexto = leido.ok
    ? undefined
    : texto(
        diccionario,
        leido.error === "DEMASIADO_LARGO"
          ? "reservas.politica.error.largo"
          : "reservas.politica.error.caracter",
      );
  const opciones = [
    { id: "RETENCION", etiqueta: texto(diccionario, "reservas.politica.retener") },
    { id: "A_FAVOR", etiqueta: texto(diccionario, "reservas.politica.a_favor") },
  ];

  return (
    <div className={estilos["raiz"]}>
      {filas.map((f, i) => {
        const numero = String(i + 1);
        return (
          <section
            key={f.clave}
            className={estilos["fila"]}
            aria-label={texto(diccionario, "reservas.politica.tramo", { numero })}
          >
            <h2>{texto(diccionario, "reservas.politica.tramo", { numero })}</h2>
            <CampoNumero
              dato="dias-de-aviso-de-un-tramo-de-cancelacion"
              etiqueta={texto(diccionario, "reservas.politica.dias")}
              valor={f.dias}
              regla={ENTERO}
              deshabilitado={!editable}
              error={
                intento && entero(f.dias, inicial.diasMaximos) === null
                  ? texto(diccionario, "reservas.politica.error.dias")
                  : undefined
              }
              alCambiar={(dias) => cambiar(f.clave, { dias })}
            />
            <CampoNumero
              dato="porcentaje-que-se-devuelve-de-un-tramo"
              etiqueta={texto(diccionario, "reservas.politica.porcentaje")}
              valor={f.porcentaje}
              regla={ENTERO}
              deshabilitado={!editable}
              error={
                intento && entero(f.porcentaje, 100) === null
                  ? texto(diccionario, "reservas.politica.error.porcentaje")
                  : undefined
              }
              alCambiar={(porcentaje) => cambiar(f.clave, { porcentaje })}
            />
            <GrupoDeOpciones
              dato="destino-de-lo-no-devuelto-de-un-tramo"
              nombre={texto(diccionario, "reservas.politica.destino")}
              varias={false}
              opciones={opciones}
              valor={f.destino === "" ? [] : [f.destino]}
              alCambiar={(ids) => cambiar(f.clave, { destino: ids.at(-1) ?? "" })}
              deshabilitado={!editable}
              notaDelGrupo={
                intento && f.destino === ""
                  ? texto(diccionario, "reservas.politica.error.destino")
                  : undefined
              }
            />
            {filas.length > 1 ? (
              <Boton
                variante="secundaria"
                deshabilitado={!editable}
                alTocar={() => {
                  setFilas((previas) => previas.filter((x) => x.clave !== f.clave));
                  editar();
                }}
              >
                {texto(diccionario, "reservas.politica.quitar", { numero })}
              </Boton>
            ) : null}
          </section>
        );
      })}
      {filas.length < inicial.tramosMaximos ? (
        <Boton
          variante="secundaria"
          deshabilitado={!editable}
          alTocar={() => {
            const clave = siguienteClave.current++;
            setFilas((previas) => [...previas, { clave, dias: "", porcentaje: "", destino: "" }]);
            editar();
          }}
        >
          {texto(diccionario, "reservas.politica.agregar")}
        </Boton>
      ) : null}
      <AreaDeTexto
        dato="texto-de-la-politica-de-cancelacion"
        etiqueta={texto(diccionario, "reservas.politica.texto")}
        valor={mensaje}
        filas={6}
        largoMaximo={inicial.largoMaximoDelTexto}
        deshabilitado={!editable}
        error={avisoDelTexto}
        alCambiar={(valor) => {
          setMensaje(valor);
          editar();
        }}
      />
      {intento && diasRepetidos ? (
        <Aviso tono="aviso">{texto(diccionario, "reservas.politica.error.repetidos")}</Aviso>
      ) : null}
      {error === null ? null : <ErrorDelDetalle error={error} diccionario={diccionario} />}
      {deOtro === null ? null : (
        <section className={estilos["fila"]}>
          {deOtro.tramos.map((t, i) => (
            <p key={t.dias}>
              {[
                texto(diccionario, "reservas.politica.tramo", { numero: String(i + 1) }),
                `${texto(diccionario, "reservas.politica.dias")}: ${String(t.dias)}`,
                `${texto(diccionario, "reservas.politica.porcentaje")}: ${String(t.porcentaje)}`,
                `${texto(diccionario, "reservas.politica.destino")}: ${opciones.find((o) => o.id === t.destino)?.etiqueta ?? ""}`,
              ].join(" · ")}
            </p>
          ))}
          {deOtro.texto === "" ? null : (
            <p>{`${texto(diccionario, "reservas.politica.texto")}: ${deOtro.texto}`}</p>
          )}
        </section>
      )}
      {incierto ? (
        <Aviso
          tono="aviso"
          accion={
            envio.enCurso ? undefined : (
              <Boton variante="secundaria" alTocar={envio.enviar}>
                {texto(diccionario, "estado.reintentar")}
              </Boton>
            )
          }
        >
          {texto(diccionario, "conexion.verificando")}
        </Aviso>
      ) : null}
      {guardado !== null ? (
        <Aviso tono="exito">{texto(diccionario, "catalogo.ficha.guardada")}</Aviso>
      ) : null}
      <Boton
        ancho="completo"
        alTocar={tocarGuardar}
        enviando={envio.enCurso}
        textoEnviando={texto(diccionario, "catalogo.accion.guardar")}
        deshabilitado={!envio.enCurso && envio.bloqueado}
        motivo={incierto ? undefined : envio.motivoQueNoPuede}
      >
        {texto(diccionario, "catalogo.accion.guardar")}
      </Boton>
    </div>
  );
}
