import { accionesDeCaso } from "../../../capacidades/permisos/declaracion";
import type { ContextoOperativo } from "../../../contexto/contexto";
import { err, ok, type Resultado } from "../../../primitivas/resultado/resultado";
import { crearDirectorioDePartes } from "../../clientes/publico";
import { fechaCivilHastaHoyDesdeTexto } from "../../../primitivas/tiempo/fecha-civil-hasta-hoy";
import {
  COMO_SE_HABLO,
  contactoParaConfirmar,
  DIAS_DE_CONTACTO_RECIEN_CAMBIADO,
  ORIGENES_DEL_CONTACTO,
  LARGO_MAXIMO_DE_QUIEN_AVISO,
  LARGO_MAXIMO_DEL_DETALLE_DEL_ORIGEN,
  LARGO_MAXIMO_DEL_PROBLEMA,
  leerDatosDeCuenta,
  sonLaMismaCuenta,
  textoObligatorio,
  type EntradaDeDatosDeCuenta,
} from "../dominio/cuenta-bancaria";
import { esUuid } from "../dominio/identificadores";
import type { MedioDeContacto } from "../persistencia/repositorio-de-cuentas-bancarias";
import { autorizar, exigirAlcanceDeTodas, traducir } from "./comun";
import type { DependenciasDeCompras, TxDeCompras } from "./contrato";
import { DECLARACIONES } from "./declaraciones";
import type { ErrorDeCompras } from "./errores";

type R<S> = Resultado<S, ErrorDeCompras>;

const directorio = crearDirectorioDePartes();
const MS_POR_DIA = 86_400_000;

/** Desde cuándo un contacto editado cuenta como recién cambiado. */
export const desdeContactoReciente = (ahora: Date): Date =>
  new Date(ahora.getTime() - DIAS_DE_CONTACTO_RECIEN_CAMBIADO * MS_POR_DIA);

/**
 * La puerta común de las tres escrituras de la cuenta: permiso, alcance sobre TODAS las sucursales (SUPUESTO (DEC-COM-251): la cuenta es de la empresa y decide a dónde va la plata; falla cerrado), el proveedor de la
 * empresa, y el bloqueo por proveedor ANTES de leer la versión vigente.
 */
async function abrir(
  tx: TxDeCompras,
  contexto: ContextoOperativo,
  dependencias: DependenciasDeCompras,
  acciones: Parameters<typeof autorizar>[3],
  proveedorId: string,
): Promise<R<null>> {
  const permiso = await autorizar(tx, contexto, dependencias.reglas, acciones);
  if (!permiso.ok) return permiso;
  const alcance = await exigirAlcanceDeTodas(tx, contexto);
  if (!alcance.ok) return alcance;
  const proveedor = await directorio.parteParaOperacion(
    tx,
    contexto.empresaId,
    proveedorId,
    "PROVEEDOR",
  );
  if (!proveedor.ok) return err("PROVEEDOR_NO_ENCONTRADO");
  await tx.cuentasBancarias.bloquear(contexto.empresaId, proveedorId);
  return ok(null);
}

export type EntradaDeCargarCuenta = EntradaDeDatosDeCuenta &
  Readonly<{
    proveedorId: string;
    /** La versión que la persona tenía a la vista (0 si no había ninguna): si otra cargó en el medio, no se pisa. */
    versionVista: number;
  }>;
export type SalidaDeCargarCuenta = Readonly<{
  cuentaId: string;
  version: number;
  yaExistia: boolean;
}>;

/**
 * CARGAR la cuenta de un proveedor (0281): agrega una versión, sin confirmar. Repetir la vigente (sin problema marcado) no escribe. Volver a cargar la misma después de marcarla con problema sí agrega una
 * versión: es la forma de dejar atrás un aviso, y pide confirmarla otra vez. La auditoría no lleva el número: está en la tabla, que se lee solo con el permiso.
 */
export function armarCargarCuentaBancaria(dependencias: DependenciasDeCompras) {
  return async function cargarCuentaBancaria(
    contexto: ContextoOperativo,
    entrada: EntradaDeCargarCuenta,
  ): Promise<R<SalidaDeCargarCuenta>> {
    const { empresaId } = contexto;
    if (contexto.personaId === null) return err("SIN_PERMISO");
    const persona = contexto.personaId;
    if (!esUuid(entrada.proveedorId)) return err("PROVEEDOR_NO_ENCONTRADO");
    const datos = leerDatosDeCuenta(entrada);
    if (!datos.ok) return err(datos.error);
    return traducir(
      await dependencias.transacciones.ejecutar(
        { contexto },
        async (tx): Promise<R<SalidaDeCargarCuenta>> => {
          const puerta = await abrir(
            tx,
            contexto,
            dependencias,
            accionesDeCaso(DECLARACIONES.cargarCuentaBancaria),
            entrada.proveedorId,
          );
          if (!puerta.ok) return puerta;
          const vigente = await tx.cuentasBancarias.vigente(empresaId, entrada.proveedorId);
          if (
            vigente !== null &&
            vigente.problema === null &&
            sonLaMismaCuenta(vigente, datos.valor)
          ) {
            return ok({ cuentaId: vigente.id, version: vigente.version, yaExistia: true });
          }
          if (entrada.versionVista !== (vigente?.version ?? 0)) return err("CUENTA_CAMBIADA");
          const version = (vigente?.version ?? 0) + 1;
          const cuentaId = await tx.cuentasBancarias.insertar(empresaId, {
            ...datos.valor,
            proveedorId: entrada.proveedorId,
            version,
            por: persona,
          });
          await tx.auditoria.registrar({
            empresaId,
            actorPersonaId: persona,
            accion: "CUENTA_BANCARIA_CARGADA",
            entidad: "cuenta_bancaria_del_proveedor",
            entidadId: cuentaId,
            despues: { proveedorId: entrada.proveedorId, version },
          });
          return ok({ cuentaId, version, yaExistia: false });
        },
      ),
    );
  };
}

export type EntradaDeConfirmarCuenta = Readonly<{
  proveedorId: string;
  cuentaId: string;
  medio: MedioDeContacto;
  /** El teléfono o el mail que se mostraba: tiene que ser el de la ficha (o el anterior, si se cambió hace poco). */
  contacto: string;
  como: string;
  /** Nombre de quien atendió. */
  atendio: string;
  /** El día en que se habló, `AAAA-MM-DD`; no puede ser futuro. */
  habladoEl: string;
  /** De dónde salió el contacto: obligatorio en la primera confirmación del proveedor. */
  origenDelContacto?: string | undefined;
  /** Obligatorio con el origen `OTRO`, y solo con él. */
  detalleDelOrigen?: string | undefined;
}>;
export type SalidaDeConfirmarCuenta = Readonly<{ yaExistia: boolean }>;

/**
 * CONFIRMAR la cuenta vigente: con quién se habló, cómo y cuándo, por un contacto de la ficha que ya teníamos (nunca respondiendo el mail que pidió el cambio). Un contacto cambiado en los últimos 30 días BLOQUEA
 * salvo por el anterior o por otra persona que no lo haya cambiado (ver `contactoParaConfirmar`). La puede confirmar quien la cargó.
 */
export function armarConfirmarCuentaBancaria(dependencias: DependenciasDeCompras) {
  return async function confirmarCuentaBancaria(
    contexto: ContextoOperativo,
    entrada: EntradaDeConfirmarCuenta,
  ): Promise<R<SalidaDeConfirmarCuenta>> {
    const { empresaId } = contexto;
    if (contexto.personaId === null) return err("SIN_PERMISO");
    const persona = contexto.personaId;
    if (!esUuid(entrada.proveedorId)) return err("PROVEEDOR_NO_ENCONTRADO");
    if (entrada.medio !== "EMAIL" && entrada.medio !== "TELEFONO") return err("CONTACTO_INVALIDO");
    const como = COMO_SE_HABLO.find((c) => c === entrada.como);
    const atendio = textoObligatorio(entrada.atendio, LARGO_MAXIMO_DE_QUIEN_AVISO);
    const habladoEl = fechaCivilHastaHoyDesdeTexto(entrada.habladoEl, contexto.ahora);
    const origen = ORIGENES_DEL_CONTACTO.find((o) => o === entrada.origenDelContacto) ?? null;
    if (como === undefined || atendio === null || !habladoEl.ok) return err("CUENTA_INVALIDA");
    const detalle =
      origen === "OTRO"
        ? textoObligatorio(entrada.detalleDelOrigen ?? "", LARGO_MAXIMO_DEL_DETALLE_DEL_ORIGEN)
        : null;
    if (origen === "OTRO" && detalle === null) return err("CUENTA_INVALIDA");
    return traducir(
      await dependencias.transacciones.ejecutar(
        { contexto },
        async (tx): Promise<R<SalidaDeConfirmarCuenta>> => {
          const puerta = await abrir(
            tx,
            contexto,
            dependencias,
            accionesDeCaso(DECLARACIONES.confirmarCuentaBancaria),
            entrada.proveedorId,
          );
          if (!puerta.ok) return puerta;
          const vigente = await tx.cuentasBancarias.vigente(empresaId, entrada.proveedorId);
          if (vigente === null) return err("CUENTA_NO_ENCONTRADA");
          if (vigente.id !== entrada.cuentaId) return err("CUENTA_CAMBIADA");
          if (vigente.problema !== null) return err("CUENTA_CON_PROBLEMA");
          if (vigente.confirmacion !== null) return ok({ yaExistia: true });
          const contactos = await directorio.contactosDe(
            tx,
            empresaId,
            entrada.proveedorId,
            desdeContactoReciente(contexto.ahora),
          );
          if (contactos === null) return err("CONTACTO_INVALIDO");
          const esEmail = entrada.medio === "EMAIL";
          const sirve = contactoParaConfirmar(
            {
              actual: esEmail ? contactos.email : contactos.telefono,
              ...(esEmail ? contactos.cambios.email : contactos.cambios.telefono),
            },
            entrada.contacto,
            persona,
          );
          if (sirve === null) return err("CONTACTO_INVALIDO");
          if (sirve === "BLOQUEADO") return err("CONTACTO_RECIEN_CAMBIADO");
          const primera = !(await tx.cuentasBancarias.tuvoConfirmacion(
            empresaId,
            entrada.proveedorId,
          ));
          if (primera && origen === null) return err("CUENTA_INVALIDA");
          await tx.cuentasBancarias.confirmar(empresaId, vigente.id, {
            medio: entrada.medio,
            contacto: entrada.contacto,
            como,
            atendio,
            habladoEl: habladoEl.valor,
            origenDelContacto: origen,
            detalleDelOrigen: detalle,
            contactoAnterior: sirve.anterior,
            por: persona,
          });
          await tx.auditoria.registrar({
            empresaId,
            actorPersonaId: persona,
            accion: "CUENTA_BANCARIA_CONFIRMADA",
            entidad: "cuenta_bancaria_del_proveedor",
            entidadId: vigente.id,
            despues: {
              medio: entrada.medio,
              como,
              habladoEl: habladoEl.valor,
              contactoAnterior: sirve.anterior,
            },
          });
          return ok({ yaExistia: false });
        },
      ),
    );
  };
}

export type EntradaDeMarcarProblema = Readonly<{
  proveedorId: string;
  cuentaId: string;
  avisadoPor: string;
  detalle: string;
}>;
export type SalidaDeMarcarProblema = Readonly<{ yaExistia: boolean }>;

/**
 * MARCAR con problema la cuenta vigente (quién avisó, qué dijo). Desde ahí ese número no sale en ningún mail y los ya enviados sin pagar quedan para resolver (se calcula). No se desmarca: se carga la cuenta
 * nueva y se confirma. Repetir no escribe.
 */
export function armarMarcarCuentaConProblema(dependencias: DependenciasDeCompras) {
  return async function marcarCuentaConProblema(
    contexto: ContextoOperativo,
    entrada: EntradaDeMarcarProblema,
  ): Promise<R<SalidaDeMarcarProblema>> {
    const { empresaId } = contexto;
    if (contexto.personaId === null) return err("SIN_PERMISO");
    const persona = contexto.personaId;
    if (!esUuid(entrada.proveedorId)) return err("PROVEEDOR_NO_ENCONTRADO");
    const avisadoPor = textoObligatorio(entrada.avisadoPor, LARGO_MAXIMO_DE_QUIEN_AVISO);
    const detalle = textoObligatorio(entrada.detalle, LARGO_MAXIMO_DEL_PROBLEMA);
    if (avisadoPor === null || detalle === null) return err("CUENTA_INVALIDA");
    return traducir(
      await dependencias.transacciones.ejecutar(
        { contexto },
        async (tx): Promise<R<SalidaDeMarcarProblema>> => {
          const puerta = await abrir(
            tx,
            contexto,
            dependencias,
            accionesDeCaso(DECLARACIONES.marcarCuentaConProblema),
            entrada.proveedorId,
          );
          if (!puerta.ok) return puerta;
          const vigente = await tx.cuentasBancarias.vigente(empresaId, entrada.proveedorId);
          if (vigente === null) return err("CUENTA_NO_ENCONTRADA");
          if (vigente.id !== entrada.cuentaId) return err("CUENTA_CAMBIADA");
          if (vigente.problema !== null) return ok({ yaExistia: true });
          await tx.cuentasBancarias.marcarProblema(empresaId, vigente.id, {
            avisadoPor,
            detalle,
            por: persona,
          });
          await tx.auditoria.registrar({
            empresaId,
            actorPersonaId: persona,
            accion: "CUENTA_BANCARIA_CON_PROBLEMA",
            entidad: "cuenta_bancaria_del_proveedor",
            entidadId: vigente.id,
            despues: { avisadoPor },
          });
          return ok({ yaExistia: false });
        },
      ),
    );
  };
}
