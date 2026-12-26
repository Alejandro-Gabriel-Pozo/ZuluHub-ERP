import { sql, type Kysely } from "kysely";
import { ARS } from "../../../primitivas/dinero/moneda";
import type { EmpresaId, PersonaId } from "../../../primitivas/identificadores/marca";
import type { ComoSeHablo, DatosDeCuenta, OrigenDelContacto } from "../dominio/cuenta-bancaria";
import type { ComprasDb } from "./esquema";
import { esUuid } from "./filas";

export type MedioDeContacto = "TELEFONO" | "EMAIL";

/** Una versión de la cuenta con su confirmación y su problema, si los tiene. */
export type CuentaGuardada = DatosDeCuenta &
  Readonly<{
    id: string;
    proveedorId: string;
    version: number;
    cargadoPor: string;
    cargadoEn: Date;
    confirmacion: Readonly<{
      medio: MedioDeContacto;
      contacto: string;
      atendio: string | null;
      por: string;
      en: Date;
    }> | null;
    problema: Readonly<{
      avisadoPor: string;
      detalle: string;
      por: string;
      en: Date;
    }> | null;
  }>;

/** La cuenta del proveedor (0281), de solo inserción. Todo filtra por empresa. */
export interface RepositorioDeCuentasBancarias {
  /** El bloqueo por proveedor y moneda: cargar, confirmar y marcar se turnan. Se toma ANTES de leer la vigente. */
  bloquear(empresa: EmpresaId, proveedorId: string): Promise<void>;
  /** La versión de mayor número, o `null`. */
  vigente(empresa: EmpresaId, proveedorId: string): Promise<CuentaGuardada | null>;
  porId(empresa: EmpresaId, id: string): Promise<CuentaGuardada | null>;
  /** Los proveedores que tienen alguna cuenta cargada (para avisar de los que no). */
  proveedoresConCuenta(empresa: EmpresaId): Promise<readonly string[]>;
  insertar(
    empresa: EmpresaId,
    cuenta: DatosDeCuenta & Readonly<{ proveedorId: string; version: number; por: PersonaId }>,
  ): Promise<string>;
  confirmar(
    empresa: EmpresaId,
    cuentaId: string,
    datos: Readonly<{
      medio: MedioDeContacto;
      contacto: string;
      como: ComoSeHablo;
      atendio: string;
      habladoEl: string;
      origenDelContacto: OrigenDelContacto | null;
      detalleDelOrigen: string | null;
      contactoAnterior: boolean;
      por: PersonaId;
    }>,
  ): Promise<void>;
  /** ¿El proveedor tuvo alguna vez una cuenta confirmada? */
  tuvoConfirmacion(empresa: EmpresaId, proveedorId: string): Promise<boolean>;
  /** Cuándo se marcó con problema ese mismo número de ese proveedor (la última vez), o `null`. */
  problemaAnteriorDe(empresa: EmpresaId, proveedorId: string, cbu: string): Promise<Date | null>;
  marcarProblema(
    empresa: EmpresaId,
    cuentaId: string,
    datos: Readonly<{ avisadoPor: string; detalle: string; por: PersonaId }>,
  ): Promise<void>;
  /** La fecha del último pago vigente hecho con esa versión (`AAAA-MM-DD`), o `null`. */
  ultimoPagoCon(empresa: EmpresaId, cuentaId: string): Promise<string | null>;
  anotarEnElPago(empresa: EmpresaId, pagoId: string, cuentaId: string): Promise<void>;
}

export function crearRepositorioDeCuentasBancarias(
  db: Kysely<ComprasDb>,
): RepositorioDeCuentasBancarias {
  const cuentas = () =>
    db
      .selectFrom("cuenta_bancaria_del_proveedor as c")
      .leftJoin("confirmacion_de_cuenta as f", (unir) =>
        unir.onRef("f.cuenta_id", "=", "c.id").onRef("f.empresa_id", "=", "c.empresa_id"),
      )
      .leftJoin("problema_de_cuenta as p", (unir) =>
        unir.onRef("p.cuenta_id", "=", "c.id").onRef("p.empresa_id", "=", "c.empresa_id"),
      )
      .select([
        "c.id as id",
        "c.proveedor_id as proveedor_id",
        "c.version as version",
        "c.titular as titular",
        "c.cuit_titular as cuit_titular",
        "c.banco as banco",
        "c.cbu as cbu",
        "c.alias as alias",
        "c.cargado_por as cargado_por",
        "c.cargado_en as cargado_en",
        "f.medio as medio",
        "f.contacto as contacto",
        "f.atendio as atendio",
        "f.confirmado_por as confirmado_por",
        "f.confirmado_en as confirmado_en",
        "p.avisado_por as avisado_por",
        "p.detalle as detalle",
        "p.registrado_por as problema_por",
        "p.registrado_en as problema_en",
      ]);

  type Fila = NonNullable<Awaited<ReturnType<ReturnType<typeof cuentas>["executeTakeFirst"]>>>;
  const aCuenta = (f: Fila): CuentaGuardada => ({
    id: f.id,
    proveedorId: f.proveedor_id,
    version: f.version,
    titular: f.titular,
    cuitDelTitular: f.cuit_titular,
    banco: f.banco,
    cbu: f.cbu,
    alias: f.alias,
    cargadoPor: f.cargado_por,
    cargadoEn: f.cargado_en,
    confirmacion:
      f.medio === null ||
      f.contacto === null ||
      f.confirmado_por === null ||
      f.confirmado_en === null
        ? null
        : {
            medio: f.medio,
            contacto: f.contacto,
            atendio: f.atendio,
            por: f.confirmado_por,
            en: f.confirmado_en,
          },
    problema:
      f.avisado_por === null ||
      f.detalle === null ||
      f.problema_por === null ||
      f.problema_en === null
        ? null
        : { avisadoPor: f.avisado_por, detalle: f.detalle, por: f.problema_por, en: f.problema_en },
  });

  return {
    async bloquear(empresa, proveedorId) {
      await sql`select pg_advisory_xact_lock(hashtextextended(${`cuenta-bancaria:${empresa}:${proveedorId}`}, 0))`.execute(
        db,
      );
    },
    async vigente(empresa, proveedorId) {
      if (!esUuid(proveedorId)) return null;
      const fila = await cuentas()
        .where("c.empresa_id", "=", empresa)
        .where("c.proveedor_id", "=", proveedorId)
        .where("c.moneda", "=", ARS)
        .orderBy("c.version", "desc")
        .limit(1)
        .executeTakeFirst();
      return fila === undefined ? null : aCuenta(fila);
    },
    async porId(empresa, id) {
      if (!esUuid(id)) return null;
      const fila = await cuentas()
        .where("c.empresa_id", "=", empresa)
        .where("c.id", "=", id)
        .executeTakeFirst();
      return fila === undefined ? null : aCuenta(fila);
    },
    async proveedoresConCuenta(empresa) {
      const filas = await db
        .selectFrom("cuenta_bancaria_del_proveedor as c")
        .select("c.proveedor_id as proveedor_id")
        .distinct()
        .where("c.empresa_id", "=", empresa)
        .execute();
      return filas.map((f) => f.proveedor_id);
    },
    async insertar(empresa, cuenta) {
      const creada = await db
        .insertInto("cuenta_bancaria_del_proveedor")
        .values({
          empresa_id: empresa,
          proveedor_id: cuenta.proveedorId,
          moneda: ARS,
          version: cuenta.version,
          titular: cuenta.titular,
          cuit_titular: cuenta.cuitDelTitular,
          banco: cuenta.banco,
          cbu: cuenta.cbu,
          alias: cuenta.alias,
          cargado_por: cuenta.por,
        })
        .returning("id")
        .executeTakeFirstOrThrow();
      return creada.id;
    },
    async confirmar(empresa, cuentaId, datos) {
      await db
        .insertInto("confirmacion_de_cuenta")
        .values({
          empresa_id: empresa,
          cuenta_id: cuentaId,
          medio: datos.medio,
          contacto: datos.contacto,
          como: datos.como,
          atendio: datos.atendio,
          hablado_el: datos.habladoEl,
          origen_del_contacto: datos.origenDelContacto,
          detalle_del_origen: datos.detalleDelOrigen,
          contacto_anterior: datos.contactoAnterior,
          confirmado_por: datos.por,
        })
        .execute();
    },
    async tuvoConfirmacion(empresa, proveedorId) {
      if (!esUuid(proveedorId)) return false;
      const fila = await db
        .selectFrom("confirmacion_de_cuenta as f")
        .innerJoin("cuenta_bancaria_del_proveedor as c", (unir) =>
          unir.onRef("c.id", "=", "f.cuenta_id").onRef("c.empresa_id", "=", "f.empresa_id"),
        )
        .select("c.id as id")
        .where("f.empresa_id", "=", empresa)
        .where("c.proveedor_id", "=", proveedorId)
        .limit(1)
        .executeTakeFirst();
      return fila !== undefined;
    },
    async problemaAnteriorDe(empresa, proveedorId, cbu) {
      if (!esUuid(proveedorId)) return null;
      const fila = await db
        .selectFrom("problema_de_cuenta as p")
        .innerJoin("cuenta_bancaria_del_proveedor as c", (unir) =>
          unir.onRef("c.id", "=", "p.cuenta_id").onRef("c.empresa_id", "=", "p.empresa_id"),
        )
        .select("p.registrado_en as en")
        .where("p.empresa_id", "=", empresa)
        .where("c.proveedor_id", "=", proveedorId)
        .where("c.cbu", "=", cbu)
        .orderBy("p.registrado_en", "desc")
        .limit(1)
        .executeTakeFirst();
      return fila?.en ?? null;
    },
    async marcarProblema(empresa, cuentaId, datos) {
      await db
        .insertInto("problema_de_cuenta")
        .values({
          empresa_id: empresa,
          cuenta_id: cuentaId,
          avisado_por: datos.avisadoPor,
          detalle: datos.detalle,
          registrado_por: datos.por,
        })
        .execute();
    },
    async ultimoPagoCon(empresa, cuentaId) {
      if (!esUuid(cuentaId)) return null;
      const fila = await db
        .selectFrom("pago_cuenta as pc")
        .innerJoin("pago_de_comprobante as p", (unir) =>
          unir.onRef("p.id", "=", "pc.pago_id").onRef("p.empresa_id", "=", "pc.empresa_id"),
        )
        .select(sql<string | null>`to_char(max(p.fecha_de_pago), 'YYYY-MM-DD')`.as("fecha"))
        .where("pc.empresa_id", "=", empresa)
        .where("pc.cuenta_id", "=", cuentaId)
        .where("p.estado", "=", "VIGENTE")
        .executeTakeFirst();
      return fila?.fecha ?? null;
    },
    async anotarEnElPago(empresa, pagoId, cuentaId) {
      await db
        .insertInto("pago_cuenta")
        .values({ empresa_id: empresa, pago_id: pagoId, cuenta_id: cuentaId })
        .execute();
    },
  };
}
