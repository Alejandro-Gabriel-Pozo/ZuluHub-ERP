import { Insignia } from "../../componentes/Insignia";
import { Texto } from "../../primitivas/Texto";
import { AccionesDelPresupuesto, type AccionConMotivo } from "./AccionesDelPresupuesto.cliente";
import {
  fechaVisible,
  importeVisible,
  nombreDelEstado,
  subtotalVisible,
  t,
  tonoDelEstado,
  type EstadoEnPantalla,
} from "./modelo-de-presupuestos";
import {
  BloqueDeReferencia,
  type AccionesDeReferencia,
  type ReferenciaEnPantalla,
} from "./BloqueDeReferencias.cliente";
import estilos from "./Presupuestos.module.css";

export type FichaEnPantalla = Readonly<{
  id: string;
  numero: number;
  cliente: string;
  titulo: string;
  subtitulo: string | null;
  destinatario: string | null;
  servicioDesde: string | null;
  servicioHasta: string | null;
  validezHasta: string;
  estado: EstadoEnPantalla;
  vencido: boolean;
  confirmarAlAceptar: boolean;
  /** Se firmó y envió: hay PDF para descargar. */
  conPdf: boolean;
  total: string;
  motivoDeRechazo: string | null;
  motivoDeAnulacion: string | null;
  secciones: readonly Readonly<{
    titulo: string;
    descripcion: string | null;
    renglones: readonly Readonly<{
      fecha: string | null;
      descripcion: string;
      cantidad: string;
      precio: string;
      descuento: string | null;
      importe: string;
    }>[];
  }>[];
}>;

const linea = (rotulo: string, valor: string | null) =>
  valor === null ? null : (
    <Texto>
      {rotulo}: {valor}
    </Texto>
  );

/** El detalle de un presupuesto (P3): lo que se guardó, con los importes que calculó el servidor. */
export function PantallaDelPresupuesto({
  ficha,
  acciones,
  referencias,
}: Readonly<{
  ficha: FichaEnPantalla;
  referencias: readonly Readonly<{
    clase: "ORDEN_DE_COMPRA" | "EXPEDIENTE";
    referencia: ReferenciaEnPantalla;
    acciones: AccionesDeReferencia | null;
  }>[];
  acciones: Readonly<{
    firmar: AccionConMotivo;
    anular: AccionConMotivo;
    aceptar: AccionConMotivo;
    rechazar: AccionConMotivo;
  }>;
}>) {
  return (
    <div className={estilos["raiz"]}>
      <Insignia tono={tonoDelEstado(ficha.estado, ficha.vencido)}>
        {nombreDelEstado(ficha.estado, ficha.vencido)}
      </Insignia>
      <Texto como="h2">{ficha.titulo}</Texto>
      {ficha.subtitulo === null ? null : <Texto>{ficha.subtitulo}</Texto>}
      {linea(t("presupuestos.campo.cliente"), ficha.cliente)}
      {linea(t("presupuestos.campo.destinatario"), ficha.destinatario)}
      {linea(
        t("presupuestos.campo.servicio_desde"),
        ficha.servicioDesde === null ? null : fechaVisible(ficha.servicioDesde),
      )}
      {linea(
        t("presupuestos.campo.servicio_hasta"),
        ficha.servicioHasta === null ? null : fechaVisible(ficha.servicioHasta),
      )}
      {linea(t("presupuestos.campo.vale_hasta"), fechaVisible(ficha.validezHasta))}
      {linea(t("presupuestos.campo.motivo"), ficha.motivoDeRechazo ?? ficha.motivoDeAnulacion)}
      {ficha.secciones.map((s, i) => (
        <section key={i} className={estilos["seccion"]}>
          <Texto como="h3">{s.titulo}</Texto>
          {s.descripcion === null ? null : <Texto>{s.descripcion}</Texto>}
          <ul className={estilos["lista"]}>
            {s.renglones.map((r, j) => (
              <li key={j} className={estilos["fila"]}>
                <Texto como="span">
                  {r.fecha === null ? "" : `${fechaVisible(r.fecha)} · `}
                  {r.cantidad.replace(".", ",")} × {r.descripcion} · {importeVisible(r.precio)}
                  {r.descuento === null
                    ? ""
                    : ` · ${t("presupuestos.campo.descuento")} ${r.descuento.replace(".", ",")}`}
                </Texto>
                <Texto como="span">{importeVisible(r.importe)}</Texto>
              </li>
            ))}
          </ul>
          <div className={estilos["fila"]}>
            <Texto como="span">{t("presupuestos.campo.subtotal")}</Texto>
            <Texto como="span">{subtotalVisible(s.renglones)}</Texto>
          </div>
        </section>
      ))}
      <div className={estilos["fila"]}>
        <Texto como="span">{t("presupuestos.campo.total")}</Texto>
        <Texto como="span">{importeVisible(ficha.total)}</Texto>
      </div>
      {referencias.map((r) => (
        <BloqueDeReferencia key={r.clase} presupuestoId={ficha.id} {...r} />
      ))}
      <AccionesDelPresupuesto
        id={ficha.id}
        estado={ficha.estado}
        confirmarAlAceptar={ficha.confirmarAlAceptar}
        conPdf={ficha.conPdf}
        {...acciones}
      />
    </div>
  );
}
