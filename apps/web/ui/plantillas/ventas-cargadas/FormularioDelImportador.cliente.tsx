"use client";

import { useActionState, useState, useTransition } from "react";
import { Aviso } from "../../componentes/Aviso";
import { Boton } from "../../componentes/Boton.cliente";
import { CampoDeArchivo } from "../../componentes/CampoDeArchivo.cliente";
import { EnlaceDeAccion } from "../../componentes/EnlaceDeAccion";
import { ErrorDeRespuesta } from "../../patrones/ErrorDeRespuesta";
import { ProveedorDeEnvioDeFormulario } from "../../patrones/EnvioDeFormulario.cliente";
import { sinReiniciar } from "../../patrones/sin-reinicio";
import { Pila } from "../../primitivas/Pila";
import { Texto } from "../../primitivas/Texto";
import estilos from "./Importador.module.css";
import {
  hayAlgoNuevo,
  partirLasFilas,
  puntoEnCincoDigitos,
  totalDeProblemas,
  type ErrorDeArchivoDeLaPantalla,
  type FilaConProblemaDeLaPantalla,
  type GrupoDeLaVistaPrevia,
  type ResultadoDeConfirmar,
  type ResultadoDeSubir,
  type VistaPreviaDeLaPantalla,
} from "./modelo-de-importar-comprobantes";
import type { TextosDeImportarComprobantes } from "./textos-de-importar-comprobantes";

export type PropsDeFormularioDelImportador = Readonly<{
  /** `subirReporteAccion` con la sucursal de trabajo ya ligada (`.bind`): lee el archivo y devuelve la vista previa sin escribir comprobantes. */
  subir: (previo: ResultadoDeSubir, datos: FormData) => Promise<ResultadoDeSubir>;
  /** `confirmarImportacionAccion` con la sucursal ya ligada: vuelve a recibir el archivo y confirma un lote por punto. */
  confirmar: (datos: FormData) => Promise<ResultadoDeConfirmar>;
  textos: TextosDeImportarComprobantes;
  /** A dónde lleva «Ir a Puntos de venta» (`null`: no se ofrece, porque la persona no puede mirar los puntos). */
  rutaDePuntos: string | null;
}>;

const SIN_RESULTADO: ResultadoDeSubir = { error: null, vista: null };

const completar = (plantilla: string, marcador: string, valor: string): string =>
  plantilla.replace(`{${marcador}}`, valor);

function MotivoDelArchivo({
  error,
  textos,
}: Readonly<{ error: ErrorDeArchivoDeLaPantalla; textos: TextosDeImportarComprobantes }>) {
  const motivo = textos.motivosDeArchivo[error.codigo] ?? textos.noSePudoLeer;
  const faltan = error.faltan ?? [];
  const sobran = error.sobran ?? [];
  return (
    <Aviso tono="peligro">
      <Pila separacion={1}>
        <Texto>{motivo}</Texto>
        {faltan.length === 0 ? null : (
          <Texto>{completar(textos.faltan, "lista", faltan.join(", "))}</Texto>
        )}
        {sobran.length === 0 ? null : (
          <Texto>{completar(textos.sobran, "lista", sobran.join(", "))}</Texto>
        )}
      </Pila>
    </Aviso>
  );
}

/** Las filas con problema (con su número de fila del archivo; el código nunca se muestra crudo) y «Ver las {n} restantes». */
function FilasConProblema({
  filas,
  textos,
}: Readonly<{
  filas: readonly FilaConProblemaDeLaPantalla[];
  textos: TextosDeImportarComprobantes;
}>) {
  const [desplegado, setDesplegado] = useState(false);
  const { visibles, restantes } = partirLasFilas(filas, desplegado);
  if (filas.length === 0) return null;
  return (
    <>
      <ul className={estilos["filas"]}>
        {visibles.map((f) => (
          <li key={f.filaDeOrigen} className={estilos["fila"]}>
            <span className={estilos["numeroDeFila"]}>{f.filaDeOrigen}</span>
            <span>{textos.motivosDeFila[f.motivo] ?? textos.datoInvalido}</span>
          </li>
        ))}
      </ul>
      {restantes === 0 ? null : (
        <Boton
          variante="secundaria"
          alTocar={() => {
            setDesplegado(true);
          }}
        >
          {completar(textos.verRestantes, "n", String(restantes))}
        </Boton>
      )}
    </>
  );
}

function Grupo({
  grupo,
  textos,
  rutaDePuntos,
}: Readonly<{
  grupo: GrupoDeLaVistaPrevia;
  textos: TextosDeImportarComprobantes;
  rutaDePuntos: string | null;
}>) {
  const titulo = `${textos.puntoDeVenta} ${puntoEnCincoDigitos(grupo.puntoDeVenta)}`;
  if (grupo.estado === "DE_OTRA_SUCURSAL") {
    return (
      <section className={estilos["grupo"]}>
        <h2>{titulo}</h2>
        <Texto>{textos.otraSucursal}</Texto>
        <Texto>{textos.cambiarSucursal}</Texto>
      </section>
    );
  }
  if (grupo.estado !== "DE_LA_SUCURSAL") {
    // Sin registrar o desactivado: no se importa nada de este punto (supuesto de la ficha: el inactivo usa el mismo texto).
    return (
      <section className={estilos["grupo"]}>
        <h2>{titulo}</h2>
        <Texto>{textos.puntoNoRegistrado}</Texto>
        {rutaDePuntos === null ? null : (
          <EnlaceDeAccion href={rutaDePuntos} variante="secundaria">
            {textos.irAPuntos}
          </EnlaceDeAccion>
        )}
      </section>
    );
  }
  return (
    <section className={estilos["grupo"]}>
      <h2>{titulo}</h2>
      <dl className={estilos["contadores"]}>
        <div className={estilos["contador"]}>
          <dt>{textos.nuevas}</dt>
          <dd>{grupo.nuevas}</dd>
        </div>
        <div className={estilos["contador"]}>
          <dt>{textos.yaCargadas}</dt>
          <dd>{grupo.yaCargadas}</dd>
        </div>
        <div className={estilos["contador"]}>
          <dt>{textos.conProblemas}</dt>
          <dd>{grupo.conProblemas.length}</dd>
        </div>
      </dl>
      <FilasConProblema filas={grupo.conProblemas} textos={textos} />
    </section>
  );
}

function VistaPrevia({
  vista,
  textos,
  rutaDePuntos,
}: Readonly<{
  vista: Extract<VistaPreviaDeLaPantalla, { archivo: "LEIDO" }>;
  textos: TextosDeImportarComprobantes;
  rutaDePuntos: string | null;
}>) {
  return (
    <Pila separacion={3}>
      {vista.grupos.map((g) => (
        <Grupo key={g.puntoDeVenta} grupo={g} textos={textos} rutaDePuntos={rutaDePuntos} />
      ))}
      {vista.conProblemasDelArchivo.length === 0 ? null : (
        <section className={estilos["grupo"]}>
          <h2>{textos.conProblemas}</h2>
          <FilasConProblema filas={vista.conProblemasDelArchivo} textos={textos} />
        </section>
      )}
      {totalDeProblemas(vista) === 0 ? null : <Texto>{textos.conProblemasNoSeImportan}</Texto>}
    </Pila>
  );
}

/**
 * El importador de ARCA (CVC-7c; maqueta v14, estados 13 a 13e; ficha 7c): elegir el archivo → vista previa por punto de venta (nada se escribe) → confirmar → resultado. El archivo se elige UNA vez y la pantalla lo retiene para
 * volver a mandarlo al confirmar (el servidor no lo guarda: compara su sha256 con el de la vista previa). «Ver vista previa» y «Confirmar importación» se apagan mientras envían (el segundo toque no manda otro pedido; aunque
 * llegara, subir el mismo archivo devuelve la misma importación y confirmar un lote ya confirmado no escribe de nuevo). Un archivo rechazado entero no importa nada. Confirmar es por punto de venta: un lote que falla lo dice y se
 * puede volver a confirmar; los otros quedan importados. Mostrar no es autorizar: el servidor valida todo.
 */
export function FormularioDelImportador({
  subir,
  confirmar,
  textos,
  rutaDePuntos,
}: PropsDeFormularioDelImportador) {
  const [archivo, setArchivo] = useState<File | null>(null);
  const [lotes, setLotes] = useState<ResultadoDeConfirmar | null>(null);
  const [descartado, setDescartado] = useState<ResultadoDeSubir | null>(null);
  const [resultado, enviar, subiendo] = useActionState(
    async (previo: ResultadoDeSubir, datos: FormData) => {
      setLotes(null);
      return subir(previo, datos);
    },
    SIN_RESULTADO,
  );
  const [confirmando, iniciar] = useTransition();
  const vista = descartado === resultado ? null : resultado.vista;

  const confirmarLaImportacion = () => {
    if (archivo === null) return;
    iniciar(async () => {
      const datos = new FormData();
      datos.set("archivo", archivo);
      setLotes(await confirmar(datos));
    });
  };

  return (
    <Pila separacion={4}>
      <form action={enviar} onReset={sinReiniciar}>
        <ProveedorDeEnvioDeFormulario value={subiendo}>
          <Pila separacion={3}>
            <CampoDeArchivo
              dato="archivo-del-reporte-de-arca"
              etiqueta={textos.archivo}
              nombre="archivo"
              aceptar=".csv,.xlsx"
              ayuda={textos.elegir}
              alElegir={setArchivo}
            />
            {archivo === null ? (
              <Boton tipo="submit" deshabilitado>
                {textos.verVistaPrevia}
              </Boton>
            ) : (
              <Boton tipo="submit" enviando={subiendo}>
                {textos.verVistaPrevia}
              </Boton>
            )}
          </Pila>
        </ProveedorDeEnvioDeFormulario>
      </form>
      {resultado.error === null ? null : <ErrorDeRespuesta error={resultado.error} />}
      {vista === null ? null : vista.archivo === "RECHAZADO" ? (
        <MotivoDelArchivo error={vista.error} textos={textos} />
      ) : lotes === null ? (
        <Pila separacion={3}>
          <VistaPrevia vista={vista} textos={textos} rutaDePuntos={rutaDePuntos} />
          {hayAlgoNuevo(vista.grupos) ? (
            <Pila separacion={2}>
              <Boton enviando={confirmando} alTocar={confirmarLaImportacion}>
                {textos.confirmar}
              </Boton>
              <Boton
                variante="secundaria"
                alTocar={() => {
                  setDescartado(resultado);
                }}
              >
                {textos.descartar}
              </Boton>
            </Pila>
          ) : (
            <Pila separacion={2}>
              <Texto>{textos.nadaNuevo}</Texto>
              <Texto>{textos.mismoArchivo}</Texto>
              <Boton
                variante="secundaria"
                alTocar={() => {
                  setDescartado(resultado);
                }}
              >
                {textos.descartar}
              </Boton>
            </Pila>
          )}
        </Pila>
      ) : (
        <Resultado lotes={lotes} textos={textos} />
      )}
    </Pila>
  );
}

function Resultado({
  lotes,
  textos,
}: Readonly<{ lotes: ResultadoDeConfirmar; textos: TextosDeImportarComprobantes }>) {
  if (lotes.error !== null) return <ErrorDeRespuesta error={lotes.error} />;
  return (
    <Pila separacion={3}>
      <Aviso tono="exito">{textos.confirmada}</Aviso>
      {lotes.lotes.map((l) => (
        <section key={l.puntoDeVenta} className={estilos["grupo"]}>
          <h2>{`${textos.puntoDeVenta} ${puntoEnCincoDigitos(l.puntoDeVenta)}`}</h2>
          {l.fallo ? (
            <Aviso tono="peligro">{textos.loteNoSePudo}</Aviso>
          ) : (
            <dl className={estilos["contadores"]}>
              <div className={estilos["contador"]}>
                <dt>{textos.importadas}</dt>
                <dd>{l.nuevas}</dd>
              </div>
              <div className={estilos["contador"]}>
                <dt>{textos.yaCargadas}</dt>
                <dd>{l.yaCargadas}</dd>
              </div>
            </dl>
          )}
        </section>
      ))}
    </Pila>
  );
}
