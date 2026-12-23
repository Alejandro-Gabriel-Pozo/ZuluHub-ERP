import type { ContextoOperativo } from "../../../contexto/contexto";
import { err, ok, type Resultado } from "../../../primitivas/resultado/resultado";
import { crearDirectorioDePartes } from "../../clientes/publico";
import { razonSocialDeLaParte } from "../dominio/factura";
import { decidirPorHuella } from "../dominio/huella";
import { esUuid } from "../dominio/identificadores";
import { huellaDeLaNota, leerNota, type ClaseDeNota } from "../dominio/nota-de-credito";
import { elPagoCubreSinLaNota } from "../dominio/pago";
import { validarElPeriodoDelComprobante } from "../dominio/periodo";
import { prepararLaNota } from "./preparar-nota";
import { auditoriaDeLosControles, columnasDeLosControles } from "./tope-de-la-diferencia";
import { motivoDeAnulacionDesdeTexto } from "../dominio/registrar-compra";
import {
  anularLaNotaDeCredito,
  asentarLaNotaDeCredito,
  asentarLaNotaDeDebito,
} from "./cargo-de-la-factura";
import { autorizar, exigirAlcanceDelComprobante, traducir } from "./comun";
import type { DependenciasDeCompras, TxDeCompras } from "./contrato";
import type { ErrorDeCompras } from "./errores";
import { dejarRastroDeLosVinculosDeshechos } from "./rastro-de-vinculos-deshechos";

type R<S> = Resultado<S, ErrorDeCompras>;

const directorio = crearDirectorioDePartes();
/** Cuántas devoluciones puede cubrir una nota (y cuántas pendientes se ofrecen). */
export const MAXIMO_DE_DEVOLUCIONES_POR_NOTA = 50;

/** Lo que pide cargar una nota de crédito: la factura que corrige, la nota como dice el papel (`leerNotaDeCredito`) y la clave del gesto. */
export type EntradaDeRegistrarNotaDeCredito = Readonly<{
  /** Un UUID que genera la pantalla al abrir: es la idempotencia de la nota. */
  clave: string;
  proveedorId: string;
  /** La factura del mismo proveedor que la nota corrige. */
  facturaId: string;
  nota: unknown;
  /** Las devoluciones de mercadería que la nota cubre (dejan de estar «Nota de crédito pendiente»). */
  devoluciones?: readonly string[] | undefined;
}>;

export type SalidaDeRegistrarNotaDeCredito = Readonly<{
  comprobanteId: string;
  /** `true`: la misma nota ya estaba cargada (misma clave y mismo contenido): no se escribió ni se auditó nada. */
  yaExistia: boolean;
}>;

/** Lo que cambia entre cargar una nota de crédito y una de débito: la clase, el permiso, la auditoría y el error de cada falla del vínculo con la factura. */
export type VarianteDeNota = Readonly<{
  clase: ClaseDeNota;
  permiso: "notas_de_credito_de_proveedor.registrar" | "notas_de_debito_de_proveedor.registrar";
  accion: "NOTA_DE_CREDITO_REGISTRADA" | "NOTA_DE_DEBITO_REGISTRADA";
  sinFactura: "NOTA_DE_CREDITO_SIN_FACTURA" | "NOTA_DE_DEBITO_SIN_FACTURA";
  otroProveedor: "NOTA_DE_CREDITO_DE_OTRO_PROVEEDOR" | "NOTA_DE_DEBITO_DE_OTRO_PROVEEDOR";
  facturaAnulada: "NOTA_DE_CREDITO_DE_FACTURA_ANULADA" | "NOTA_DE_DEBITO_DE_FACTURA_ANULADA";
}>;
const DE_CREDITO: VarianteDeNota = {
  clase: "NOTA_DE_CREDITO",
  permiso: "notas_de_credito_de_proveedor.registrar",
  accion: "NOTA_DE_CREDITO_REGISTRADA",
  sinFactura: "NOTA_DE_CREDITO_SIN_FACTURA",
  otroProveedor: "NOTA_DE_CREDITO_DE_OTRO_PROVEEDOR",
  facturaAnulada: "NOTA_DE_CREDITO_DE_FACTURA_ANULADA",
};
export const DE_DEBITO: VarianteDeNota = {
  clase: "NOTA_DE_DEBITO",
  permiso: "notas_de_debito_de_proveedor.registrar",
  accion: "NOTA_DE_DEBITO_REGISTRADA",
  sinFactura: "NOTA_DE_DEBITO_SIN_FACTURA",
  otroProveedor: "NOTA_DE_DEBITO_DE_OTRO_PROVEEDOR",
  facturaAnulada: "NOTA_DE_DEBITO_DE_FACTURA_ANULADA",
};

/** Lo que pide cargar una nota (de crédito o de débito): la clave del gesto, el proveedor, la factura (obligatoria en la de crédito; en la de débito puede ser `null`) y la nota como dice el papel. */
export type EntradaDeRegistrarNota = Readonly<{
  clave: string;
  proveedorId: string;
  facturaId: string | null;
  nota: unknown;
  /** Solo la de crédito: las devoluciones que cubre. */
  devoluciones?: readonly string[] | undefined;
}>;
export type EntradaDeRegistrarNotaDeDebito = EntradaDeRegistrarNota;

/**
 * Cargar la nota de crédito que mandó el proveedor (N4, E9 §3.8): un comprobante de la clase NOTA_DE_CREDITO que corrige UNA factura del mismo proveedor, SIN saldo: no tiene líneas, no se
 * concilia, no reduce lo que se paga y no toca stock (el libro de saldos va aparte). Guard `notas_de_credito_de_proveedor.registrar` (gerente y administrador); la empresa en N4 con la perilla
 * de tres vías; el punto de venta tiene que estar en la ficha del proveedor, como en una factura. Los importes por alícuota los calcula `calcularComprobante` (el total del papel que no coincide
 * se guarda igual: el papel dice lo que dice). La factura tiene que existir en la empresa, estar registrada y ser del proveedor, y lo acreditado por todas sus notas vigentes no puede pasar de su
 * total (`NOTA_DE_CREDITO_EXCEDE_LA_FACTURA`; lo impone la base, que bloquea la factura: dos notas a la vez se serializan). Repetición: misma clave y misma huella devuelve lo hecho
 * (`yaExistia`) sin escribir ni auditar; misma clave con otro contenido, `CLAVE_REUTILIZADA`; la misma nota (tipo, punto de venta y número del mismo proveedor) con otra clave,
 * `COMPROBANTE_YA_REGISTRADO` con la ganadora.
 */
export function armarRegistrarNota(dependencias: DependenciasDeCompras, variante: VarianteDeNota) {
  return async function registrarNota(
    contexto: ContextoOperativo,
    entrada: EntradaDeRegistrarNota,
  ): Promise<R<SalidaDeRegistrarNotaDeCredito>> {
    const { empresaId } = contexto;
    if (contexto.personaId === null) return err("SIN_PERMISO");
    const persona = contexto.personaId;
    if (!esUuid(entrada.clave) || !esUuid(entrada.proveedorId)) {
      return err("IDENTIFICADOR_INVALIDO");
    }
    if (entrada.facturaId !== null && !esUuid(entrada.facturaId)) {
      return err("IDENTIFICADOR_INVALIDO");
    }
    // Una nota de crédito corrige UNA factura: sin ella no hay nota. La de débito puede ir suelta.
    if (entrada.facturaId === null && variante.clase === "NOTA_DE_CREDITO") {
      return err(variante.sinFactura);
    }
    const leida = leerNota(entrada.nota, variante.clase);
    if (!leida.ok) return leida;
    const nota = leida.valor;
    // Ordenadas: dos pedidos con las mismas devoluciones dan la misma huella y las bloquean en el mismo orden.
    const devoluciones = [...(entrada.devoluciones ?? [])].sort();
    if (
      devoluciones.length > MAXIMO_DE_DEVOLUCIONES_POR_NOTA ||
      new Set(devoluciones).size !== devoluciones.length ||
      !devoluciones.every(esUuid) ||
      (devoluciones.length > 0 && variante.clase !== "NOTA_DE_CREDITO")
    ) {
      return err("IDENTIFICADOR_INVALIDO");
    }
    const huella = huellaDeLaNota(
      variante.clase,
      entrada.proveedorId,
      entrada.facturaId,
      nota,
      devoluciones,
    );

    return traducir(
      await dependencias.transacciones.ejecutar(
        { contexto },
        async (tx): Promise<R<SalidaDeRegistrarNotaDeCredito>> => {
          const permiso = await autorizar(tx, contexto, dependencias.reglas, [variante.permiso]);
          if (!permiso.ok) return permiso;
          // La factura de la nota (la base lo vuelve a comprobar bajo bloqueo; acá se dice con su nombre y sin escribir nada) y el alcance de sucursales sobre TODAS las de la factura (N-9). Una nota de débito suelta no
          // tiene sucursal: la carga solo quien tiene alcance sobre todas. Antes que la repetición: quien no tiene alcance no se entera de lo ya cargado.
          const factura =
            entrada.facturaId === null
              ? null
              : await tx.comprobantesDeProveedor.obtener(empresaId, entrada.facturaId);
          if (entrada.facturaId !== null && (factura === null || factura.clase !== "FACTURA")) {
            return err(variante.sinFactura);
          }
          const alcance =
            factura === null
              ? (await tx.autorizacion.sucursalesDelActor(contexto)) === "TODAS"
                ? ok(null)
                : err("SUCURSAL_FUERA_DE_ALCANCE" as const)
              : await exigirAlcanceDelComprobante(tx, contexto, factura.id);
          if (!alcance.ok) return alcance;

          const repetida = await repeticion(tx, empresaId, entrada.clave, huella);
          if (repetida !== null) return repetida;
          const periodo = validarElPeriodoDelComprobante(nota.periodo, nota.fecha, contexto.ahora);
          if (!periodo.ok) return periodo;
          const proveedor = await directorio.parteParaOperacion(
            tx,
            empresaId,
            entrada.proveedorId,
            "PROVEEDOR",
          );
          if (!proveedor.ok) return err("PROVEEDOR_NO_ENCONTRADO");
          if (factura !== null && factura.proveedorId !== proveedor.valor.id) {
            return err(variante.otroProveedor);
          }
          if (factura !== null && factura.estado === "ANULADO") return err(variante.facturaAnulada);
          const duplicada = await tx.comprobantesDeProveedor.porDuplicado(
            empresaId,
            proveedor.valor.id,
            nota.tipo,
            nota.puntoDeVenta,
            nota.numero,
          );
          if (duplicada !== null) {
            return err({ error: "COMPROBANTE_YA_REGISTRADO", comprobanteId: duplicada.id });
          }
          const ficha = await tx.fichasDeCompra.obtener(empresaId, proveedor.valor.id);
          if (
            ficha === null ||
            !ficha.puntosDeVenta.some((p) => p.numero === nota.puntoDeVenta && p.activo)
          ) {
            return err("PUNTO_DE_VENTA_NO_DECLARADO");
          }
          const preparada = await prepararLaNota(tx, contexto, dependencias, nota);
          if (!preparada.ok) return preparada;
          const { calculado: c, credito, tope } = preparada.valor;

          const comprobanteId = await tx.comprobantesDeProveedor.insertar(empresaId, {
            proveedorId: proveedor.valor.id,
            clase: variante.clase,
            comprobanteAsociadoId: factura?.id ?? null,
            tipo: nota.tipo,
            puntoDeVenta: nota.puntoDeVenta,
            numero: nota.numero,
            fechaDelComprobante: nota.fecha,
            fechaDeVencimientoDePago: null,
            netoGravado: c.netoGravado,
            noGravado: c.noGravado,
            exento: c.exento,
            iva: c.iva,
            tributosTotal: c.tributosTotal,
            // Decisión del dueño del 05/12/2026 (cambia D-32), NV contador: la nota computa crédito como la factura A; se guarda positivo y el Libro IVA le pone el signo.
            creditoFiscalComputable: c.creditoFiscalComputable,
            totalCalculado: c.totalCalculado,
            totalSegunFactura: c.totalSegunFactura,
            proveedorCuit:
              proveedor.valor.documento?.tipo === "CUIT" ? proveedor.valor.documento.numero : null,
            proveedorRazonSocial: razonSocialDeLaParte(
              proveedor.valor.nombre,
              proveedor.valor.apellido,
            ),
            letraNoEsperada: false,
            // El nivel de su factura (Q-4); la nota de débito suelta, el de la empresa hoy.
            nivel: factura?.nivel ?? (await tx.configuracionDeCompras.leer(empresaId)).nivel,
            // Sin período informado va nulo (= el mes de la fecha de la nota).
            periodo: nota.periodo ?? null,
            ...columnasDeLosControles({ credito, tope }),
            esAtajo: false,
            clave: entrada.clave,
            huella,
            registradoPor: persona,
          });
          if (comprobanteId === undefined) {
            // Perdió una carrera: otra transacción ya escribió la misma clave o la misma nota. Se vuelve a mirar (ya está confirmada su fila).
            const ganadora = await repeticion(tx, empresaId, entrada.clave, huella);
            if (ganadora !== null) return ganadora;
            const igual = await tx.comprobantesDeProveedor.porDuplicado(
              empresaId,
              proveedor.valor.id,
              nota.tipo,
              nota.puntoDeVenta,
              nota.numero,
            );
            if (igual !== null) {
              return err({ error: "COMPROBANTE_YA_REGISTRADO", comprobanteId: igual.id });
            }
            throw new Error(
              "la nota chocó con una restricción única que no es la clave ni el duplicado",
            );
          }
          const cubiertas = await cubrirDevoluciones(tx, contexto, {
            devoluciones,
            notaId: comprobanteId,
            proveedorId: proveedor.valor.id,
            persona,
          });
          if (!cubiertas.ok) return cubiertas;
          await tx.detalleDeComprobantes.insertarImportes(
            empresaId,
            comprobanteId,
            c.importesPorAlicuota,
          );
          await tx.auditoria.registrar({
            empresaId,
            actorPersonaId: persona,
            accion: variante.accion,
            entidad: "comprobante_de_proveedor",
            entidadId: comprobanteId,
            despues: {
              proveedorId: proveedor.valor.id,
              facturaId: factura?.id ?? null,
              tipo: nota.tipo,
              puntoDeVenta: nota.puntoDeVenta,
              numero: nota.numero,
              totalSegunNota: c.totalSegunFactura,
              creditoFiscalComputable: c.creditoFiscalComputable,
              ...auditoriaDeLosControles({ credito, tope }),
              importes: c.importesPorAlicuota.length,
              ...(devoluciones.length === 0 ? {} : { devoluciones }),
            },
          });
          // Al final: la nota en el libro. La de crédito, contra el cargo de su factura (ver `asentarLaNotaDeCredito`); la de débito, como cargo suelto (ver `asentarLaNotaDeDebito`).
          const enElLibro =
            variante.clase === "NOTA_DE_DEBITO" || factura === null
              ? await asentarLaNotaDeDebito(tx, contexto, dependencias, {
                  notaId: comprobanteId,
                  proveedorId: proveedor.valor.id,
                  facturaId: factura?.id ?? null,
                  importe: c.totalSegunFactura,
                })
              : await asentarLaNotaDeCredito(tx, contexto, dependencias, {
                  notaId: comprobanteId,
                  facturaId: factura.id,
                  importe: c.totalSegunFactura,
                });
          if (!enElLibro.ok) return enElLibro;
          return ok({ comprobanteId, yaExistia: false });
        },
      ),
    );
  };
}

/** Cargar la nota de crédito: `armarRegistrarNota` con la variante de crédito (la factura es obligatoria). */
export function armarRegistrarNotaDeCredito(dependencias: DependenciasDeCompras) {
  const registrar = armarRegistrarNota(dependencias, DE_CREDITO);
  return (
    contexto: ContextoOperativo,
    entrada: EntradaDeRegistrarNotaDeCredito,
  ): Promise<R<SalidaDeRegistrarNotaDeCredito>> => registrar(contexto, entrada);
}

/** ¿Ya estaba? Por la clave: misma huella, repetida; otra, reutilizada. `null` si es nueva. */
async function repeticion(
  tx: Pick<TxDeCompras, "comprobantesDeProveedor">,
  empresaId: ContextoOperativo["empresaId"],
  clave: string,
  huella: string,
): Promise<R<SalidaDeRegistrarNotaDeCredito> | null> {
  const previa = await tx.comprobantesDeProveedor.porClave(empresaId, clave);
  if (previa === null) return null;
  if (decidirPorHuella(previa.huella, huella) !== "REPETIDA") return err("CLAVE_REUTILIZADA");
  return ok({ comprobanteId: previa.id, yaExistia: true });
}

export type EntradaDeAnularNotaDeCredito = Readonly<{ comprobanteId: string; motivo: string }>;
export type SalidaDeAnularNotaDeCredito = Readonly<{
  /** `true`: la nota ya estaba anulada: no se escribió ni se auditó nada. */
  yaEstaba: boolean;
}>;

/**
 * Anular una nota de crédito (N4), con motivo: queda con quién, cuándo y por qué, nada se borra y lo que acreditaba vuelve a la factura (el número de la nota queda libre). Guard
 * `notas_de_credito_de_proveedor.anular` (gerente y administrador). Completa lo hecho: no pide la perilla. Una ya anulada no escribe (`yaEstaba`); una factura u otro comprobante no es una
 * nota (`NOTA_DE_CREDITO_NO_ENCONTRADA`). La nota se bloquea: dos anulaciones a la vez dejan una sola.
 */
export function armarAnularNotaDeCredito(dependencias: DependenciasDeCompras) {
  return async function anularNotaDeCredito(
    contexto: ContextoOperativo,
    entrada: EntradaDeAnularNotaDeCredito,
  ): Promise<R<SalidaDeAnularNotaDeCredito>> {
    const { empresaId } = contexto;
    if (contexto.personaId === null) return err("SIN_PERMISO");
    const persona = contexto.personaId;
    if (!esUuid(entrada.comprobanteId)) return err("NOTA_DE_CREDITO_NO_ENCONTRADA");
    const motivo = motivoDeAnulacionDesdeTexto(entrada.motivo);
    if (!motivo.ok) return motivo;
    return traducir(
      await dependencias.transacciones.ejecutar(
        { contexto },
        async (tx): Promise<R<SalidaDeAnularNotaDeCredito>> => {
          const permiso = await autorizar(tx, contexto, dependencias.reglas, [
            "notas_de_credito_de_proveedor.anular",
          ]);
          if (!permiso.ok) return permiso;
          // Orden de bloqueo: la factura, después la nota (documentado en `cargo-de-la-factura.ts`).
          const sinBloquear = await tx.comprobantesDeProveedor.obtener(
            empresaId,
            entrada.comprobanteId,
          );
          if (
            sinBloquear?.clase !== "NOTA_DE_CREDITO" ||
            sinBloquear.comprobanteAsociadoId === null
          ) {
            return err("NOTA_DE_CREDITO_NO_ENCONTRADA");
          }
          const factura = await tx.comprobantesDeProveedor.bloquear(
            empresaId,
            sinBloquear.comprobanteAsociadoId,
          );
          const nota = await tx.comprobantesDeProveedor.bloquear(empresaId, entrada.comprobanteId);
          if (nota === null || nota.clase !== "NOTA_DE_CREDITO") {
            return err("NOTA_DE_CREDITO_NO_ENCONTRADA");
          }
          // El alcance de sucursales sobre TODAS las de la factura (N-9), igual que al cargarla.
          const alcance = await exigirAlcanceDelComprobante(
            tx,
            contexto,
            sinBloquear.comprobanteAsociadoId,
          );
          if (!alcance.ok) return alcance;
          if (nota.estado === "ANULADO") return ok({ yaEstaba: true });
          // Una factura ya pagada por el neto con esta nota no se queda con la deuda de la nota: primero se anula el pago. Una nota que llegó DESPUÉS del pago (el pago es el total) sí se anula. Bajo el bloqueo de la
          // factura, que `declararPago` también toma: no hay pago ni nota a medias. Chequeo: `test/integracion/compras-pago-por-el-neto.test.ts`.
          const vigente =
            factura === null ? null : await tx.pagosDeProveedor.vigenteDe(empresaId, factura.id);
          if (
            factura !== null &&
            vigente !== null &&
            !elPagoCubreSinLaNota(
              vigente.importe,
              factura.totalSegunFactura,
              await tx.notasDeCredito.acreditadoDe(empresaId, factura.id),
              nota.totalSegunFactura,
            )
          ) {
            return err("NOTA_DE_CREDITO_CON_PAGO");
          }
          const hecho = await tx.comprobantesDeProveedor.anular(empresaId, nota.id, {
            por: persona,
            en: contexto.ahora,
            motivo: motivo.valor,
          });
          if (!hecho) throw new Error("la nota ya no estaba registrada bajo bloqueo");
          await dejarRastroDeLosVinculosDeshechos(tx, empresaId, persona, {
            tipo: "COMPROBANTE",
            comprobanteId: nota.id,
          });
          const enElLibro = await anularLaNotaDeCredito(tx, contexto, dependencias, nota.id);
          if (!enElLibro.ok) return enElLibro;
          await tx.auditoria.registrar({
            empresaId,
            actorPersonaId: persona,
            accion: "NOTA_DE_CREDITO_ANULADA",
            entidad: "comprobante_de_proveedor",
            entidadId: nota.id,
            antes: { estado: "REGISTRADO" },
            despues: { estado: "ANULADO", motivo: motivo.valor },
          });
          return ok({ yaEstaba: false });
        },
      ),
    );
  };
}

/** Bloquea cada devolución (la anulación toma el mismo bloqueo), la comprueba y deja el vínculo. Si una no sirve, no se carga la nota. */
async function cubrirDevoluciones(
  tx: TxDeCompras,
  contexto: ContextoOperativo,
  pedido: Readonly<{
    devoluciones: readonly string[];
    notaId: string;
    proveedorId: string;
    persona: string;
  }>,
): Promise<R<null>> {
  const { empresaId } = contexto;
  if (pedido.devoluciones.length === 0) return ok(null);
  const alcance = await tx.autorizacion.sucursalesDelActor(contexto);
  for (const id of pedido.devoluciones) {
    const devolucion = await tx.devolucionesAProveedor.bloquear(empresaId, id);
    if (
      devolucion === null ||
      devolucion.estado !== "CONFIRMADA" ||
      (alcance !== "TODAS" && !alcance.some((s) => s === devolucion.sucursalId))
    ) {
      return err("DEVOLUCION_NO_ENCONTRADA");
    }
    if (devolucion.proveedorId !== pedido.proveedorId) return err("DEVOLUCION_DE_OTRO_PROVEEDOR");
    await tx.devolucionesAProveedor.cubrirConNota(empresaId, {
      devolucionId: id,
      notaId: pedido.notaId,
      registradoPor: pedido.persona,
    });
  }
  return ok(null);
}
