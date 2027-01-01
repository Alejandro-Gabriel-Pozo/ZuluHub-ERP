import type { ReactNode } from "react";
import { fechaYHoraParaMostrar } from "../../../../../src/primitivas/tiempo/instante-para-mostrar";
import { Aviso } from "../../componentes/Aviso";
import { EnlaceDeAccion } from "../../componentes/EnlaceDeAccion";
import { ROL } from "../cuenta-corriente/roles-de-tabla";
import { nombreDelComprobante } from "../ventas-cargadas/modelo-de-comprobantes-cargados";
import { formatearImporte } from "../../patrones/formato-fiscal";
import type { AccionDeFormulario } from "../../patrones/FormularioDeAccion.cliente";
import { BotonDeRevision } from "./BotonDeRevision.cliente";
import { FiltroDeParaRevisar } from "./FiltroDeParaRevisar.cliente";
import { RUTA_DE_PARA_REVISAR } from "./ruta-de-para-revisar";
import type { TextosDeParaRevisar } from "./textos-de-para-revisar";
import estilos from "./ParaRevisar.module.css";

/** Lo que entrega el servidor (`para-revisar-web.ts`), en la forma que la pantalla dibuja. */
type PaginaParaDibujar = Readonly<{
  filas: readonly Readonly<{
    id: string;
    tipo: keyof TextosDeParaRevisar["tipos"];
    persona: string | null;
    cuando: string;
    detalle: string | null;
    ticket: number | null;
    importe: Readonly<{ moneda: string; monto: string }> | null;
    comprobante: Readonly<{ tipo: string; puntoDeVenta: number; numero: number }> | null;
    numeroDeRevision: number;
    revisada: boolean;
    revisadaPor: string | null;
    propia: boolean;
  }>[];
  siguiente: string | null;
  pendientes: Readonly<{ deOtros: number; propias: number; hayMas: boolean }>;
}>;

export type PropsDePantallaDeParaRevisar = Readonly<{
  sucursales: readonly Readonly<{ id: string; nombre: string }>[];
  sucursalId: string;
  /** `null`: no hay página que mostrar (sin sucursal elegida, o el servidor la rechazó). */
  pagina: PaginaParaDibujar | null;
  /** El rechazo del servidor, ya dibujado. */
  error?: ReactNode;
  textos: TextosDeParaRevisar;
  /** La acción de cada botón, ya ligada por la página. */
  marcar: (id: string, revisada: boolean, numeroVisto: number) => AccionDeFormulario;
  /** Si a la persona se le ofrece el botón. El servidor vuelve a pedir el permiso al marcar. */
  puedeMarcar: boolean;
}>;

/** Lo que hace falta para ir a mirar: el ticket, el comprobante o el nombre (la caja, el producto) y, si hay, el importe. */
const detalleDe = (
  f: PaginaParaDibujar["filas"][number],
  rotuloDelTicket: string,
  motivos: Readonly<Record<string, string>>,
): string =>
  [
    cualEs(f, rotuloDelTicket),
    f.importe === null ? null : formatearImporte(f.importe.monto),
    // De una factura sin cargar, qué la traba: dice qué hay que arreglar.
    f.tipo === "FACTURA_SIN_CARGAR" ? (motivos[f.detalle ?? ""] ?? null) : null,
  ]
    .filter((parte) => parte !== null && parte !== "")
    .join(" · ");

const cualEs = (f: PaginaParaDibujar["filas"][number], rotuloDelTicket: string): string | null => {
  if (f.ticket !== null) return `${rotuloDelTicket} ${f.ticket}`;
  if (f.comprobante === null) return f.detalle;
  const { tipo, puntoDeVenta, numero } = f.comprobante;
  return nombreDelComprobante(tipo, puntoDeVenta, numero);
};

/** El nombre de la columna, a la vista solo en el celular (el lector de pantalla ya lo tiene en el encabezado). */
const rotulo = (texto: string) => (
  <span className={estilos["soloEnCelular"]} aria-hidden="true">
    {texto}
  </span>
);

/** Con más de las que se cuentan, se dice con un «+». */
const cantidadDe = (n: number, hayMas: boolean): string => (hayMas ? `${n}+` : String(n));

/** «Para revisar»: las excepciones de una sucursal, las más nuevas primero. Solo lectura; el `h1` lo pone el armazón. */
export function PantallaDeParaRevisar({
  sucursales,
  sucursalId,
  pagina,
  error,
  textos,
  marcar,
  puedeMarcar,
}: PropsDePantallaDeParaRevisar) {
  return (
    <div className={estilos["cuerpo"]}>
      <FiltroDeParaRevisar
        key={sucursalId}
        accion={RUTA_DE_PARA_REVISAR}
        sucursales={sucursales}
        sucursalId={sucursalId}
        textos={{
          sucursal: textos.sucursal,
          elegirSucursal: textos.elegirSucursal,
          aplicar: textos.aplicar,
        }}
      />
      {sucursales.length === 0 ? (
        <Aviso tono="info">
          <p>{textos.sinSucursal}</p>
        </Aviso>
      ) : null}
      {error}
      {pagina === null ? null : (
        <p>
          {textos.sinRevisar(cantidadDe(pagina.pendientes.deOtros, pagina.pendientes.hayMas))}
          {pagina.pendientes.propias === 0
            ? null
            : ` · ${textos.sinRevisarPropias(cantidadDe(pagina.pendientes.propias, pagina.pendientes.hayMas))}`}
        </p>
      )}
      {pagina === null ? null : pagina.filas.length === 0 ? (
        <p>{textos.vacio}</p>
      ) : (
        <div
          className={estilos["contenedor"]}
          role="region"
          aria-label={textos.titulo}
          tabIndex={0}
        >
          {/* En el celular cada fila es un bloque (CSS): el botón y el motivo de un rechazo van a todo el ancho, sin deslizar. */}
          <table {...ROL.tabla} className={estilos["tabla"]}>
            <thead {...ROL.grupo}>
              <tr {...ROL.fila}>
                <th {...ROL.columna} scope="col">
                  {textos.fechaYHora}
                </th>
                <th {...ROL.columna} scope="col">
                  {textos.tipo}
                </th>
                <th {...ROL.columna} scope="col">
                  {textos.detalle}
                </th>
                <th {...ROL.columna} scope="col" className={estilos["persona"]}>
                  {textos.persona}
                </th>
                <th {...ROL.columna} scope="col">
                  {textos.revisadoPor}
                </th>
              </tr>
            </thead>
            <tbody {...ROL.grupo}>
              {pagina.filas.map((f) => (
                <tr {...ROL.fila} key={f.id}>
                  <td {...ROL.celda}>{fechaYHoraParaMostrar(f.cuando)}</td>
                  <td {...ROL.celda}>{textos.tipos[f.tipo]}</td>
                  <td {...ROL.celda}>{detalleDe(f, textos.ticket, textos.motivosDeLaCarga)}</td>
                  <td {...ROL.celda} className={estilos["persona"]}>
                    {f.persona === null ? null : rotulo(textos.persona)}
                    {f.persona}
                  </td>
                  <td {...ROL.celda} className={estilos["persona"]}>
                    {f.revisada ? (
                      <p>
                        {rotulo(textos.revisadoPor)}
                        {f.revisadaPor}
                      </p>
                    ) : null}
                    {f.propia && !f.revisada ? <p>{textos.laRevisaOtraPersona}</p> : null}
                    {f.propia ? null : (
                      <BotonDeRevision
                        accion={marcar(f.id, !f.revisada, f.numeroDeRevision)}
                        texto={f.revisada ? textos.desmarcar : textos.marcar}
                        numeroDeRevision={f.numeroDeRevision}
                        ofrecer={puedeMarcar}
                      />
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      {pagina?.siguiente ? (
        <p>
          <EnlaceDeAccion
            variante="secundaria"
            href={`${RUTA_DE_PARA_REVISAR}?${new URLSearchParams({ sucursal: sucursalId, antesDe: pagina.siguiente }).toString()}`}
          >
            {textos.verMas}
          </EnlaceDeAccion>
        </p>
      ) : null}
    </div>
  );
}
