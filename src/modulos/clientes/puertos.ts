import type { ReglasDeEmpresa } from "../../capacidades/permisos/empresa";
import type { ContextoOperativo } from "../../contexto/contexto";
import type { EmpresaId } from "../../primitivas/identificadores/marca";
import { err, ok, type Resultado } from "../../primitivas/resultado/resultado";
import { nombreParaMostrar } from "./casos-de-uso/busqueda";
import { autorizar } from "./casos-de-uso/comun";
import type { TxDeClientes } from "./casos-de-uso/contrato";
import type { ErrorDeClientes } from "./casos-de-uso/errores";
import {
  crearParteDentro,
  type EntradaDeCrearParte,
  type SalidaDeCrearParte,
} from "./casos-de-uso/partes";
import { claveDeDocumento, entradaDeParte } from "./casos-de-uso/partes-comun";
import { nombreCompletoDeParte, normalizarParaBusqueda } from "./dominio/busqueda";
import { validarDatosDeParte } from "./dominio/datos-de-parte";
import { distinguirParecidas, type Distincion, type PistaDeParecido } from "./dominio/distinguir";
import { digitosDeTelefono, razonesDeDuplicado, type RazonDeDuplicado } from "./dominio/duplicados";
import {
  documentoDeParteDesdeDatos,
  documentoNormalizado,
  type DatosDeDocumento,
  type DocumentoDeParte,
} from "./dominio/documento";
import type { DatosParaReceptor } from "./dominio/receptor-sugerido";
import type { NaturalezaDeParte } from "./dominio/estados";
import type { RolDeParte } from "./dominio/roles";
import type { CambioDeContacto } from "./persistencia/cambios-de-contacto";
import { esUuid } from "./persistencia/filas";
import { TOPE_DE_CANDIDATOS_DE_BUSQUEDA } from "./persistencia/repositorios-de-partes";

/**
 * Los puertos que el directorio ofrece a otros módulos (E9 §3.11), para que compras, ventas y facturación lo usen sin tocar sus tablas. Corren en la
 * TRANSACCIÓN de quien los llama (`tx`): nunca abren la suya. El directorio no importa compras ni ningún otro módulo de negocio.
 */

/** Una ficha de cliente que se parece a unos datos, con lo que coincide. Sin documento, contacto ni nada más. */
export type ClienteParecido = Readonly<{
  parteId: string;
  nombre: string;
  coincide: readonly RazonDeDuplicado[];
  /** Solo si otra se leería igual: lo que la distingue (`dominio/distinguir.ts`). */
  pistas: readonly PistaDeParecido[];
  indistinguible: boolean;
}>;

/** Lo que otro módulo necesita de una parte para operar con ella (comprar, facturar). */
export type ParteParaOperacion = Readonly<{
  id: string;
  naturaleza: NaturalezaDeParte;
  nombre: string | null;
  apellido: string | null;
  alias: string | null;
  documento: DocumentoDeParte | null;
  condicionIva: string | null;
  version: number;
  roles: readonly RolDeParte[];
}>;

/** Cuatro códigos neutros: cada módulo los traduce al suyo (compras: `PROVEEDOR_NO_ENCONTRADO`). Una parte de otra empresa es `PARTE_NO_ENCONTRADA`. */
export type ErrorDeParteParaOperacion =
  "PARTE_NO_ENCONTRADA" | "PARTE_INACTIVA" | "PARTE_SIN_ROL" | "PARTE_ANONIMIZADA";

/** El teléfono y el correo de la ficha, y qué pasó con cada uno desde la fecha pedida. */
export type ContactosDeParte = Readonly<{
  email: string | null;
  telefono: string | null;
  cambios: Readonly<{ email: CambioDeContacto; telefono: CambioDeContacto }>;
}>;

/** Un proveedor de la empresa para armar una lista: su id y el nombre para mostrar (`null` si no tiene). */
export type ProveedorDeLaLista = Readonly<{ id: string; nombre: string | null }>;

export interface DirectorioDePartes {
  /**
   * Los proveedores de la empresa (con el rol de proveedor activo), desactivados incluidos y anonimizados NO (una parte anonimizada no tiene nombre ni cargos), por nombre e id. Hasta `TOPE_DE_CANDIDATOS_DE_BUSQUEDA`: con más,
   * `incompleta` es `true` y la lista no es toda (quien la usa lo dice, no la da por completa). Solo lee: no exige permiso, que es de quien llama.
   */
  proveedoresDeLaEmpresa(
    tx: Pick<TxDeClientes, "partes">,
    empresa: EmpresaId,
  ): Promise<Readonly<{ proveedores: readonly ProveedorDeLaLista[]; incompleta: boolean }>>;
  /**
   * El nombre para mostrar de varias partes de la empresa, en UNA lectura (sin N+1). Una parte desactivada se muestra igual con su nombre; una anonimizada,
   * una de otra empresa o un id que no existe salen como `null` (nunca un nombre inventado). Solo lee: no exige rol ni estado.
   */
  nombresParaMostrar(
    tx: Pick<TxDeClientes, "partes">,
    empresa: EmpresaId,
    parteIds: readonly string[],
  ): Promise<ReadonlyMap<string, string | null>>;
  /**
   * Las fichas de CLIENTE activas de la empresa con el mismo email (en minúsculas y sin espacios), teléfono (solo dígitos) o nombre (sin mayúsculas, tildes ni espacios de más). Igualdad exacta: no
   * adivina. Sin las anonimizadas ni las desactivadas; las de alta rápida (sin documento) sí, que son las que más se repiten. Solo lee: no exige permiso, que es de quien llama.
   */
  clientesParecidos(
    tx: Pick<TxDeClientes, "partes">,
    empresa: EmpresaId,
    datos: Readonly<{ nombre: string; telefono: string | null; email: string | null }>,
  ): Promise<readonly ClienteParecido[]>;
  /** Cuándo se dio de alta cada ficha: lo que distingue a dos que se leen igual sin mostrar más datos de la persona. */
  fechasDeAlta(
    tx: Pick<TxDeClientes, "partes">,
    empresa: EmpresaId,
    parteIds: readonly string[],
  ): Promise<ReadonlyMap<string, Date>>;
  /** Los contactos de la ficha de una parte de la empresa, o `null` si no existe o está anonimizada. Solo lee: no exige permiso, que es de quien llama. */
  contactosDe(
    tx: Pick<TxDeClientes, "partes">,
    empresa: EmpresaId,
    parteId: string,
    cambiadosDesde: Date,
  ): Promise<ContactosDeParte | null>;
  /** Los datos para proponer a esa parte como receptora de una factura, o `null` si no existe en la empresa. No exige rol ni permiso, que es de quien llama. */
  datosParaReceptor(
    tx: Pick<TxDeClientes, "partes">,
    empresa: EmpresaId,
    parteId: string,
  ): Promise<DatosParaReceptor | null>;
  /** La parte de la empresa, activa y con el rol que se exige, o el motivo por el que no sirve. `admiteDeBaja` deja pasar a la desactivada, para cobrarle lo que ya debe (DEC-CCL-056). */
  parteParaOperacion(
    tx: Pick<TxDeClientes, "partes">,
    empresa: EmpresaId,
    parteId: string,
    exigirRol: RolDeParte,
    opciones?: Readonly<{ admiteDeBaja: boolean }>,
  ): Promise<Resultado<ParteParaOperacion, ErrorDeParteParaOperacion>>;
}

export function crearDirectorioDePartes(): DirectorioDePartes {
  return {
    async proveedoresDeLaEmpresa(tx, empresa) {
      const partes = await tx.partes.candidatos(empresa, {
        textoNormalizado: "",
        documentoBuscado: null,
        rol: "PROVEEDOR",
        incluirDesactivadas: true,
      });
      return {
        proveedores: partes.map((p) => ({ id: p.id, nombre: nombreParaMostrar(p) || null })),
        incompleta: partes.length >= TOPE_DE_CANDIDATOS_DE_BUSQUEDA,
      };
    },
    async nombresParaMostrar(tx, empresa, parteIds) {
      const partes = await tx.partes.obtenerVarias(empresa, parteIds);
      const nombres = new Map<string, string | null>(parteIds.map((id) => [id, null]));
      for (const p of partes) {
        nombres.set(p.id, p.estado === "ANONIMIZADA" ? null : nombreParaMostrar(p) || null);
      }
      return nombres;
    },
    async clientesParecidos(tx, empresa, datos) {
      const juntar = (texto: string) => texto.replace(/\s+/g, " ").trim();
      const buscado = {
        email: datos.email === null ? null : datos.email.replace(/\s+/g, "").toLowerCase() || null,
        telefono: datos.telefono,
        nombreCompleto: juntar(datos.nombre),
      };
      const candidatas = (
        await tx.partes.posiblesDuplicados(
          empresa,
          {
            email: buscado.email,
            telefonoDigitos: digitosDeTelefono(buscado.telefono),
            nombreNormalizado: normalizarParaBusqueda(buscado.nombreCompleto),
          },
          null,
        )
      ).filter((p) => p.estado === "ACTIVA");
      const clientes = new Set(
        (
          await tx.partes.rolesDe(
            empresa,
            candidatas.map((p) => p.id),
          )
        )
          .filter((r) => r.activo && r.rol === "CUSTOMER")
          .map((r) => r.parteId),
      );
      const parecidas = candidatas
        .filter((p) => clientes.has(p.id))
        .map((p) => ({
          ficha: p,
          coincide: razonesDeDuplicado(buscado, {
            email: p.email,
            telefono: p.telefono,
            nombreCompleto: juntar(nombreCompletoDeParte(p)),
          }),
        }))
        .filter((c) => c.coincide.length > 0);
      const distinciones = distinguirParecidas(
        parecidas.map(({ ficha, coincide }) => ({
          seLee: `${normalizarParaBusqueda(juntar(nombreParaMostrar(ficha)))}|${coincide.join()}`,
          telefonoDigitos: digitosDeTelefono(ficha.telefono),
          documentoNumero: ficha.documento?.numero ?? null,
          email: ficha.email,
        })),
      );
      return parecidas.map(({ ficha, coincide }, i) => ({
        parteId: ficha.id,
        nombre: nombreParaMostrar(ficha),
        coincide,
        ...(distinciones[i] as Distincion),
      }));
    },
    async fechasDeAlta(tx, empresa, parteIds) {
      return tx.partes.altasDe(empresa, parteIds.filter(esUuid));
    },
    async contactosDe(tx, empresa, parteId, cambiadosDesde) {
      if (!esUuid(parteId)) return null;
      const parte = await tx.partes.obtener(empresa, parteId);
      if (parte === null || parte.estado === "ANONIMIZADA") return null;
      return {
        email: parte.email,
        telefono: parte.telefono,
        cambios: await tx.partes.contactosCambiadosDesde(empresa, parte.id, cambiadosDesde),
      };
    },
    async datosParaReceptor(tx, empresa, parteId) {
      if (!esUuid(parteId)) return null;
      const p = await tx.partes.obtener(empresa, parteId);
      if (p === null || p.estado === "ANONIMIZADA") return null;
      return {
        naturaleza: p.naturaleza,
        nombre: p.nombre,
        apellido: p.apellido,
        documento: p.documento,
        condicionIva: p.condicionIva,
      };
    },
    async parteParaOperacion(tx, empresa, parteId, exigirRol, opciones) {
      if (!esUuid(parteId)) return err("PARTE_NO_ENCONTRADA");
      const parte = await tx.partes.obtener(empresa, parteId);
      if (parte === null) return err("PARTE_NO_ENCONTRADA");
      if (parte.estado === "ANONIMIZADA") return err("PARTE_ANONIMIZADA");
      if (parte.estado === "INACTIVA" && opciones?.admiteDeBaja !== true) {
        return err("PARTE_INACTIVA");
      }
      const roles = (await tx.partes.rolesDe(empresa, [parte.id]))
        .filter((r) => r.activo)
        .map((r) => r.rol);
      if (!roles.includes(exigirRol)) return err("PARTE_SIN_ROL");
      return ok({
        id: parte.id,
        naturaleza: parte.naturaleza,
        nombre: parte.nombre,
        apellido: parte.apellido,
        alias: parte.alias,
        documento: parte.documento,
        condicionIva: parte.condicionIva,
        version: parte.version,
        roles,
      });
    },
  };
}

export type EntradaDeCompletarDocumento = Readonly<{
  parteId: string;
  documento: DatosDeDocumento;
  condicionIva?: string | null | undefined;
  versionEsperada: number;
}>;
export type SalidaDeCompletarDocumento = Readonly<{ version: number; yaEstaba: boolean }>;
export type ErrorDeCompletarDocumento =
  | ErrorDeClientes
  /** La parte ya tiene un documento y es otro: no se pisa (S-14 de E9). */
  | "PARTE_CON_OTRO_DOCUMENTO";

export interface RegistroDePartes {
  /**
   * El alta de una parte dentro de la transacción de otro módulo (el proveedor nuevo desde la compra, D134). PERMISO COMPUESTO: quien llama ya exigió su
   * acción; acá se exige además `partes.crear` (no se crea una parte sin poder crearla). Misma repetición que `crearParte`.
   */
  crearEnTx(
    tx: TxDeClientes,
    contexto: ContextoOperativo,
    reglas: ReglasDeEmpresa,
    entrada: EntradaDeCrearParte,
  ): Promise<Resultado<SalidaDeCrearParte, ErrorDeClientes>>;
  /**
   * Guarda el documento (y, si viene, la condición frente al IVA) de una parte que no tenía (el CUIT pedido en la primera factura, D134). PERMISO COMPUESTO con
   * `partes.editar`. Si ya tiene ese mismo documento devuelve `yaEstaba`; si tiene otro, `PARTE_CON_OTRO_DOCUMENTO`: no se pisa. El documento ya usado por otra
   * parte da `DOCUMENTO_YA_REGISTRADO` con su id.
   */
  completarDocumentoEnTx(
    tx: TxDeClientes,
    contexto: ContextoOperativo,
    reglas: ReglasDeEmpresa,
    entrada: EntradaDeCompletarDocumento,
  ): Promise<Resultado<SalidaDeCompletarDocumento, ErrorDeCompletarDocumento>>;
}

export function crearRegistroDePartes(): RegistroDePartes {
  return {
    async crearEnTx(tx, contexto, reglas, entrada) {
      const permiso = await autorizar(tx, contexto, reglas, ["partes.crear"]);
      if (!permiso.ok) return permiso;
      return crearParteDentro(tx, contexto, entrada);
    },
    async completarDocumentoEnTx(tx, contexto, reglas, entrada) {
      const { empresaId } = contexto;
      const permiso = await autorizar(tx, contexto, reglas, ["partes.editar"]);
      if (!permiso.ok) return permiso;
      const actual = await tx.partes.bloquear(empresaId, entrada.parteId);
      if (actual === null) return err("PARTE_NO_ENCONTRADA");
      const documento = documentoDeParteDesdeDatos(actual.naturaleza, entrada.documento);
      if (!documento.ok) {
        return err({
          error: "DATOS_INVALIDOS",
          campos: [{ campo: "documento", codigo: documento.error }],
        });
      }
      if (actual.documentoNormalizado !== null) {
        return actual.documentoNormalizado === documentoNormalizado(documento.valor)
          ? ok({ version: actual.version, yaEstaba: true })
          : err("PARTE_CON_OTRO_DOCUMENTO");
      }
      const datos = validarDatosDeParte({
        ...entradaDeParte(actual),
        documento: entrada.documento,
        ...(entrada.condicionIva === undefined ? {} : { condicionIva: entrada.condicionIva }),
      });
      if (!datos.ok) return err({ error: "DATOS_INVALIDOS", campos: datos.error });
      if (entrada.versionEsperada !== actual.version) return err("VERSION_DESACTUALIZADA");
      const ocupado = await tx.partes.porDocumento(empresaId, claveDeDocumento(datos.valor) ?? "");
      if (ocupado !== null && ocupado.id !== actual.id) {
        return err(
          ocupado.estado === "ACTIVA"
            ? { error: "DOCUMENTO_YA_REGISTRADO", parteId: ocupado.id }
            : { error: "PARTE_INACTIVA_CON_ESE_DOCUMENTO", parteId: ocupado.id },
        );
      }
      const editada = await tx.partes.actualizar(empresaId, actual.id, actual.version, datos.valor);
      if (editada === null) return err("VERSION_DESACTUALIZADA");
      await tx.auditoria.registrar({
        empresaId,
        actorPersonaId: contexto.personaId,
        accion: "PARTE_EDITADA",
        entidad: "parte",
        entidadId: actual.id,
        despues: {
          campos: ["documento", ...(entrada.condicionIva === undefined ? [] : ["condicionIva"])],
        },
      });
      return ok({ version: editada.version, yaEstaba: false });
    },
  };
}
