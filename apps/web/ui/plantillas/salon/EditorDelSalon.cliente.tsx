"use client";

import { useRouter } from "next/navigation";
import { useRef, useState, useSyncExternalStore, type KeyboardEvent } from "react";
import type { ErrorPublico, Respuesta } from "../../../../../src/capacidades/experiencia/respuesta";
import { Boton } from "../../componentes/Boton.cliente";
import { Campo } from "../../componentes/Campo";
import { ErrorDeRespuesta } from "../../patrones/ErrorDeRespuesta";
import { LienzoDelPlano } from "./LienzoDelPlano";
import estilos from "./EditorDelSalon.module.css";
import { CuerpoDeLaFigura, PatronDeRayas, UNIDAD } from "./DibujoDelPlano";
import {
  OPCIONES,
  agregar,
  alargar,
  analizar,
  armarElEditor,
  firmaDelPlano,
  cambiosParaGuardar,
  girar,
  mover,
  opcionDe,
  quitar,
  renumerar,
  sePuedeGirar,
  type EstadoDelEditor,
  type Opcion,
  type PlanoParaElEditor,
} from "./modelo-del-editor";
import type { MedidasDelSalon } from "./modelo-del-plano";
import {
  guardarLaOrientacion,
  leerLaOrientacion,
  orientacionDelServidor,
  suscribirseALaOrientacion,
} from "./orientacion-guardada";
import type { TextosDelEditor } from "./textos-del-editor";

export type PropsDelEditorDelSalon = Readonly<{
  plano: PlanoParaElEditor;
  medidas: MedidasDelSalon;
  textos: TextosDelEditor;
  /** `guardarElPlanoAccion`: recibe `{ cambios }` y devuelve la respuesta del servidor (que decide todo: permiso, versión, cuenta abierta, no pisarse). */
  guardar: (pedido: unknown) => Promise<Respuesta<unknown>>;
}>;

const nuevoId = (): string => crypto.randomUUID();
const conNumero = (plantilla: string, numero: number | null): string =>
  plantilla.replace("{numero}", String(numero ?? ""));

/** La miniatura de una figura de la paleta, dibujada como en el plano. */
function Miniatura({ opcion, medidas }: Readonly<{ opcion: Opcion; medidas: MedidasDelSalon }>) {
  const huella =
    opcion.clase === "MESA"
      ? medidas.huellas.find((h) => h.forma === opcion.tipo && h.tamano === opcion.tamano)
      : undefined;
  const ancho = huella?.ancho ?? opcion.ancho;
  const alto = huella?.alto ?? opcion.alto;
  const w = ancho * UNIDAD + 16;
  const h = alto * UNIDAD + 16;
  const id = `mini-${opcion.id}`;
  return (
    <svg
      viewBox={`${String(-8)} ${String(-8)} ${String(w)} ${String(h)}`}
      aria-hidden="true"
      focusable="false"
    >
      <PatronDeRayas id={id} />
      <CuerpoDeLaFigura
        idDeRayas={id}
        e={{
          clave: opcion.id,
          clase: opcion.clase,
          tipo: opcion.tipo,
          tamano: opcion.tamano,
          columna: 1,
          fila: 1,
          ancho,
          alto,
          numero: null,
          version: null,
          estado: null,
          conCuenta: false,
        }}
      />
    </svg>
  );
}

/** El número de la mesa elegida: se escribe y, si es de 1 a 99, se aplica (lo que el servidor valida de nuevo al guardar). */
function CampoDeNumero({
  valor,
  etiqueta,
  deshabilitado,
  alCambiar,
}: Readonly<{
  valor: number;
  etiqueta: string;
  deshabilitado: boolean;
  alCambiar: (n: number) => void;
}>) {
  const [escrito, setEscrito] = useState(String(valor));
  return (
    <Campo
      dato="numero-de-mesa"
      etiqueta={etiqueta}
      valor={escrito}
      inputMode="numeric"
      deshabilitado={deshabilitado}
      alCambiar={(v) => {
        setEscrito(v);
        if (/^[0-9]{1,2}$/.test(v)) alCambiar(Number(v));
      }}
    />
  );
}

/**
 * «Armar el salón» (etapa 2 del plano vivo; maqueta aprobada «Armar el salón», 11 y 12/12/2026): el gerente arma el plano con figuras sobre una cuadrícula de 14 × 9 y a la derecha ve cómo lo ve el mozo, con la orientación que
 * elija. Arrastrar con el puntero, o con las flechas, R (girar) y Supr (quitar). Lo ya guardado lleva la versión que se vio y lo nuevo su id desde que se crea: guardar dos veces es una sola vez, y dos editores a la vez no se pisan
 * (gana el primero; el otro recibe el rechazo). Solo propone: marca lo que se pisa o se repite y apaga «Guardar»; lo que vale lo decide el servidor, que rechaza lo que toca una mesa con cuenta abierta. Los avisos van en la barra
 * fija de abajo, junto a «Descartar» y «Guardar» (sin texto de ayuda). Tras guardar, la página se arma de nuevo con lo que dejó el servidor.
 */
export function EditorDelSalon({ plano, medidas, textos, guardar }: PropsDelEditorDelSalon) {
  const router = useRouter();
  // Lo guardado: se rearma cuando el servidor trae otra cosa (tras «Guardar» la página se recarga y llegan los ids y las versiones nuevos), sin perder el aviso «Guardado».
  const firma = firmaDelPlano(plano);
  const [firmaVista, setFirmaVista] = useState(firma);
  const [inicial, setInicial] = useState<EstadoDelEditor>(() => armarElEditor(plano, medidas));
  const [estado, setEstado] = useState<EstadoDelEditor>(inicial);
  const [elegida, setElegida] = useState<string | null>(null);
  const [avisoDeCuenta, setAvisoDeCuenta] = useState<number | null>(null);
  const [error, setError] = useState<ErrorPublico | null>(null);
  const [guardando, setGuardando] = useState(false);
  const [guardado, setGuardado] = useState(false);
  /** Un guardado a la vez: el segundo toque de un doble toque llega antes de que el estado se actualice. */
  const enCurso = useRef(false);
  /** Lo último que el servidor aceptó: el mismo pedido no se manda dos veces (el segundo toque llega antes de que la página se recargue). */
  const aceptado = useRef<string | null>(null);
  const arrastre = useRef<{ clave: string; dx: number; dy: number } | null>(null);
  const giro = useSyncExternalStore(
    suscribirseALaOrientacion,
    leerLaOrientacion,
    orientacionDelServidor,
  );

  if (firma !== firmaVista) {
    const nuevo = armarElEditor(plano, medidas);
    setFirmaVista(firma);
    setInicial(nuevo);
    setEstado(nuevo);
    setElegida(null);
    setAvisoDeCuenta(null);
  }

  const analisis = analizar(estado);
  const cambios = cambiosParaGuardar(inicial, estado);
  const hayCambios = cambios.length > 0;
  const hayErrores = analisis.superpuestos.size > 0 || analisis.repetidos.size > 0;
  const elemento = estado.elementos.find((e) => e.clave === elegida) ?? null;
  const opcion = elemento === null ? undefined : opcionDe(elemento);

  const elegir = (clave: string | null) => {
    setElegida(clave);
    setGuardado(false);
    const e = estado.elementos.find((x) => x.clave === clave);
    setAvisoDeCuenta(e?.conCuenta === true ? e.numero : null);
  };
  const cambiar = (siguiente: EstadoDelEditor) => {
    setEstado(siguiente);
    setGuardado(false);
    setAvisoDeCuenta(null);
  };
  const tecla = (clave: string, ev: KeyboardEvent<SVGGElement>) => {
    const e = estado.elementos.find((x) => x.clave === clave);
    if (e === undefined) return;
    const pasos: Readonly<Record<string, readonly [number, number]>> = {
      ArrowLeft: [-1, 0],
      ArrowRight: [1, 0],
      ArrowUp: [0, -1],
      ArrowDown: [0, 1],
    };
    const paso = pasos[ev.key];
    if (ev.key === "Enter" || ev.key === " ") {
      ev.preventDefault();
      elegir(clave);
    } else if (paso !== undefined) {
      ev.preventDefault();
      elegir(clave);
      if (!e.conCuenta)
        cambiar(mover(estado, clave, e.columna + paso[0], e.fila + paso[1], medidas));
    } else if (ev.key === "r" || ev.key === "R") {
      ev.preventDefault();
      elegir(clave);
      cambiar(girar(estado, clave, medidas));
    } else if (ev.key === "Delete" || ev.key === "Backspace") {
      ev.preventDefault();
      if (!e.conCuenta) {
        cambiar(quitar(estado, clave));
        setElegida(null);
      } else elegir(clave);
    }
  };
  const agregarDeLaPaleta = (o: Opcion) => {
    const id = nuevoId();
    const r = agregar(estado, o, medidas, id);
    if (r === null) return;
    cambiar(r.estado);
    setElegida(r.clave);
  };
  const guardarTodo = async () => {
    if (enCurso.current || !hayCambios || hayErrores) return;
    if (aceptado.current === JSON.stringify(cambios)) return;
    enCurso.current = true;
    setGuardando(true);
    setError(null);
    try {
      // Los ids de lo nuevo ya están fijados en el estado: repetir el guardado (corte de red, doble toque) no duplica nada.
      const r = await guardar({ cambios });
      if (r.ok) {
        aceptado.current = JSON.stringify(cambios);
        setGuardado(true);
        router.refresh();
      } else setError(r.error);
    } finally {
      enCurso.current = false;
      setGuardando(false);
    }
  };
  const descartar = () => {
    setEstado(inicial);
    setElegida(null);
    setAvisoDeCuenta(null);
    setError(null);
    setGuardado(false);
  };

  let mensaje = "";
  let tono = "";
  if (avisoDeCuenta !== null) {
    mensaje = conNumero(textos.avisoCuentaAbierta, avisoDeCuenta);
    tono = "aviso";
  } else if (analisis.superpuestos.size > 0) {
    mensaje = textos.avisoSuperpuestas;
    tono = "mal";
  } else if (analisis.repetidos.size > 0) {
    mensaje = textos.avisoNumeros;
    tono = "mal";
  } else if (hayCambios) mensaje = textos.avisoSinGuardar;
  else if (guardado) {
    mensaje = textos.guardado;
    tono = "ok";
  }
  const deshabilitada = elemento === null || elemento.conCuenta;

  return (
    <>
      <div className={estilos["raiz"]}>
        <section className={estilos["panel"]} aria-labelledby="plano-editor">
          <h2 id="plano-editor" className={estilos["titulo"]}>
            {textos.salon}
          </h2>
          <ul className={estilos["paleta"]}>
            {OPCIONES.map((o) => (
              <li key={o.id}>
                <button
                  type="button"
                  className={estilos["opcion"]}
                  onClick={() => agregarDeLaPaleta(o)}
                >
                  <Miniatura opcion={o} medidas={medidas} />
                  <span>{textos.opciones[o.id]}</span>
                </button>
              </li>
            ))}
          </ul>
          <div className={estilos["elegida"]}>
            {elemento !== null ? (
              <span className={estilos["nombre"]}>
                {elemento.clase === "MESA"
                  ? conNumero(textos.mesaN, elemento.numero)
                  : (textos.opciones[elemento.tipo] ?? "")}
              </span>
            ) : null}
            {elemento?.clase === "MESA" && elemento.numero !== null ? (
              <CampoDeNumero
                key={elemento.clave}
                valor={elemento.numero}
                etiqueta={textos.numero}
                deshabilitado={elemento.conCuenta}
                alCambiar={(n) => cambiar(renumerar(estado, elemento.clave, n))}
              />
            ) : null}
            <Boton
              variante="secundaria"
              deshabilitado={elemento === null || !sePuedeGirar(elemento)}
              alTocar={() => elemento !== null && cambiar(girar(estado, elemento.clave, medidas))}
            >
              {textos.girar}
            </Boton>
            <Boton
              variante="secundaria"
              deshabilitado={deshabilitada || opcion?.largo == null}
              alTocar={() =>
                elemento !== null && cambiar(alargar(estado, elemento.clave, 1, medidas))
              }
            >
              {textos.masLargo}
            </Boton>
            <Boton
              variante="secundaria"
              deshabilitado={deshabilitada || opcion?.largo == null}
              alTocar={() =>
                elemento !== null && cambiar(alargar(estado, elemento.clave, -1, medidas))
              }
            >
              {textos.masCorto}
            </Boton>
            <Boton
              variante="peligro"
              deshabilitado={deshabilitada}
              alTocar={() => {
                if (elemento !== null) {
                  cambiar(quitar(estado, elemento.clave));
                  setElegida(null);
                }
              }}
            >
              {textos.quitar}
            </Boton>
          </div>
          <div className={estilos["lienzo"]}>
            <LienzoDelPlano
              modo="editor"
              elementos={estado.elementos}
              columnas={medidas.columnas}
              filas={medidas.filas}
              textos={textos}
              elegida={elegida}
              analisis={analisis}
              alElegir={elegir}
              alEmpezarAArrastrar={(clave, dx, dy) => {
                arrastre.current = { clave, dx, dy };
              }}
              alArrastrar={(x, y) => {
                const a = arrastre.current;
                if (a === null) return;
                setEstado((previo) =>
                  mover(
                    previo,
                    a.clave,
                    Math.round(x - a.dx) + 1,
                    Math.round(y - a.dy) + 1,
                    medidas,
                  ),
                );
                setGuardado(false);
              }}
              alSoltar={() => {
                arrastre.current = null;
              }}
              alTocarUnaTecla={tecla}
            />
          </div>
        </section>
        <section className={estilos["panel"]} aria-labelledby="plano-mozo">
          <h2 id="plano-mozo" className={estilos["titulo"]}>
            {textos.mozo}
          </h2>
          <fieldset className={estilos["lados"]}>
            <legend>{textos.orientacion}</legend>
            {textos.lados.map((l) => (
              <Boton
                key={l.giro}
                variante="secundaria"
                presionado={l.giro === giro}
                alTocar={() => guardarLaOrientacion(l.giro)}
              >
                {l.texto}
              </Boton>
            ))}
          </fieldset>
          <div className={estilos["lienzo"]}>
            <LienzoDelPlano
              modo="mozo"
              elementos={estado.elementos}
              columnas={medidas.columnas}
              filas={medidas.filas}
              textos={textos}
              giro={giro}
            />
          </div>
          <ul className={estilos["leyenda"]}>
            <li>{textos.libre}</li>
            <li>{textos.enPedido}</li>
            <li>{textos.ocupada}</li>
          </ul>
        </section>
      </div>
      <div className={estilos["barra-de-guardado"]}>
        <p className={estilos["estado"]} role="status" data-tono={tono}>
          {mensaje}
        </p>
        {error === null ? null : <ErrorDeRespuesta error={error} />}
        <Boton variante="secundaria" deshabilitado={!hayCambios || guardando} alTocar={descartar}>
          {textos.descartar}
        </Boton>
        <Boton
          deshabilitado={!hayCambios || hayErrores}
          enviando={guardando}
          alTocar={() => void guardarTodo()}
        >
          {textos.guardar}
        </Boton>
      </div>
    </>
  );
}
