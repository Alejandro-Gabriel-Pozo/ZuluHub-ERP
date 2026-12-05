import { EnlaceDeAccion } from "../../../componentes/EnlaceDeAccion";
import estilos from "../Compras.module.css";
import { RUTA_DE_RETENCIONES_INCOMPLETAS } from "../rutas-de-compras";
import { FormularioDeFiltrosDeRetenciones } from "./FormularioDeFiltrosDeRetenciones.cliente";
import { HojaDeCompletarDatos } from "./HojaDeCompletarDatos.cliente";
import {
  armarLasIncompletas,
  datosParaCompletar,
  type CeldaDelCertificado,
  type PaginaDeIncompletasParaLaPantalla,
} from "./modelo-de-retenciones-incompletas";
import type { ResultadoDeCuenta } from "./resultado-de-cuenta";
import type { TextosDeCuenta } from "./textos-de-cuenta";

type Accion = (previo: ResultadoDeCuenta, datos: FormData) => Promise<ResultadoDeCuenta>;

export type PropsDePantallaDeRetencionesIncompletas = Readonly<{
  pagina: PaginaDeIncompletasParaLaPantalla;
  hoy: string;
  /** La acción de «Completar datos» de cada fila, ya ligada a la retención, a la versión que se ve, a la clave de ese intento y a la ruta de la lista (`.bind` en la página). */
  completar: (retencionId: string, versionVista: number) => Accion;
  textos: TextosDeCuenta;
}>;

const Celda = ({ celda, falta }: Readonly<{ celda: CeldaDelCertificado; falta: string }>) =>
  celda.falta ? <strong>{falta}</strong> : celda.texto;

/**
 * «Retenciones con datos incompletos» (Compras CP-2c-2; maqueta `pago-a-cuenta-y-retenciones.html`, vista «lista»): el período por fecha del pago, cuántas son incompletas y, por cada una, el proveedor, el tipo, el importe y cada dato
 * del certificado con su valor o «Falta», con «Completar datos». Es una página de servidor: la hoja que escribe es un componente de cliente. La lectura exige gerente o administrador y alcance sobre todas las sucursales (el servidor lo
 * decide: lo que no se puede mostrar sale como el genérico, nunca una lista que parezca completa). Sin filas, «Sin resultados».
 */
export function PantallaDeRetencionesIncompletas({
  pagina,
  hoy,
  completar,
  textos,
}: PropsDePantallaDeRetencionesIncompletas) {
  const m = armarLasIncompletas(pagina, textos);
  return (
    <div className={estilos["cuerpo"]}>
      <FormularioDeFiltrosDeRetenciones
        key={`${m.periodo.desde}|${m.periodo.hasta}`}
        accion={RUTA_DE_RETENCIONES_INCOMPLETAS}
        periodo={m.periodo}
        textos={{ desde: textos.desde, hasta: textos.hasta, aplicar: textos.aplicarFiltros }}
      />
      <p className={estilos["renglon"]}>
        <span className={estilos["suave"]}>{textos.incompletas}</span> {m.incompletas}
      </p>
      {m.filas.length === 0 ? <p className={estilos["suave"]}>{textos.sinResultados}</p> : null}
      {m.filas.map((f, i) => {
        const original = pagina.filas[i];
        return (
          <section key={f.retencionId} className={estilos["tarjeta"]}>
            <p className={estilos["renglon"]}>
              <span>{f.fecha}</span> · <span>{f.proveedor}</span>
            </p>
            <p className={estilos["renglon"]}>
              <span>{f.tipo}</span> · <span className={estilos["importe"]}>{f.importe}</span>
            </p>
            <dl>
              <dt>{textos.numeroDeCertificado}</dt>
              <dd>
                <Celda celda={f.numero} falta={textos.falta} />
              </dd>
              <dt>{textos.fechaDelCertificado}</dt>
              <dd>
                <Celda celda={f.fechaDelCertificado} falta={textos.falta} />
              </dd>
              <dt>{textos.regimen}</dt>
              <dd>
                <Celda celda={f.regimen} falta={textos.falta} />
              </dd>
              <dt>{textos.base}</dt>
              <dd>
                <Celda celda={f.base} falta={textos.falta} />
              </dd>
              <dt>{textos.alicuota}</dt>
              <dd>
                <Celda celda={f.alicuota} falta={textos.falta} />
              </dd>
            </dl>
            {original === undefined ? null : (
              <HojaDeCompletarDatos
                accion={completar(f.retencionId, original.versionDeLosDatos)}
                resumen={`${f.tipo} · ${f.importe}`}
                actual={datosParaCompletar(original.datos)}
                hoy={hoy}
                textos={textos}
              />
            )}
          </section>
        );
      })}
      {m.siguiente === null ? null : (
        <EnlaceDeAccion href={m.siguiente.href} variante="secundaria">
          {m.siguiente.texto}
        </EnlaceDeAccion>
      )}
    </div>
  );
}
