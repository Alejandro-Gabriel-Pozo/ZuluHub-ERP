import { afterAll, beforeAll, describe, expect, inject, it, vi } from "vitest";
import { claveDeParteAnonimizada } from "../../src/modulos/clientes/publico";
import {
  montarClientes,
  nombreUnico,
  nuevoId,
  valorDe,
  type EscenarioDeClientes,
  type MontajeDeClientes,
} from "./clientes-apoyo";
import { cuitUnico } from "./entorno";
import { numeroUnico } from "./unicos";

/**
 * «No queda rastro» (condición del dueño, 06/12/2026; DEC-CLI-001): una persona con datos inconfundibles (nombre, apellido, alias, documento, correo, teléfono, domicilio, nota), con ediciones,
 * cambios de roles y un contacto vinculado, se anonimiza; después se recorren TODAS las columnas de texto y de JSON del esquema público y ninguna contiene esos datos, salvo la lista blanca de las
 * copias fiscales que se conservan por obligación (el comprobante de ventas y el del proveedor). El registro de la anonimización guarda quién, cuándo y el motivo, y NINGÚN dato de la persona; el
 * aviso encolado lleva solo el id. Una tabla nueva que copie a una persona hace fallar esta prueba sin que nadie tenga que recordarla.
 * PENDIENTE (depende de AUD-COM-1 PR-3, M-13, que todavía no está en `main`): el documento fiscal (CUIT o CUIL) y su tabla de unicidad; cuando existan, los datos sentinela los incluyen y
 * `parte_documento_unico` se vacía con el mismo `UPDATE`. La prueba del documento fiscal queda «pendiente» y no se escribe contra columnas que no existen.
 */

const base = inject("baseDePruebas");
vi.setConfig({ testTimeout: 180_000 });

/** Columnas que se conservan A PROPÓSITO (copia impresa de lo ya emitido, obligación fiscal; decisión 5 del dueño): lista blanca explícita y cerrada. */
const COPIAS_FISCALES_CONSERVADAS: ReadonlySet<string> = new Set([
  "comprobante.receptor_nombre",
  "comprobante.receptor_documento_tipo",
  "comprobante.receptor_documento_numero",
  "comprobante.receptor_domicilio",
  "comprobante.receptor_condicion_iva",
  "comprobante_de_proveedor.proveedor_cuit",
  "comprobante_de_proveedor.proveedor_razon_social",
]);

describe.skipIf(base === null)("clientes: anonimizar no deja rastro de la persona", () => {
  let c: MontajeDeClientes;
  let e: EscenarioDeClientes;

  beforeAll(async () => {
    if (base === null) return;
    c = await montarClientes(base);
    e = await c.escenario();
  });
  afterAll(async () => {
    if (base === null) return;
    await c.cerrar();
  });

  /** Todas las columnas de texto o JSON del esquema público que contienen alguno de los datos (menos las copias fiscales conservadas A PROPÓSITO), como `tabla.columna`. */
  const rastroDe = async (datos: Record<string, string>): Promise<string[]> => {
    const columnas = await c.filas<{ tabla: string; columna: string }>(
      `select c.table_name as tabla, c.column_name as columna
         from information_schema.columns c join information_schema.tables t
           on t.table_schema = c.table_schema and t.table_name = c.table_name and t.table_type = 'BASE TABLE'
        where c.table_schema = 'public' and c.data_type in ('text', 'character varying', 'character', 'json', 'jsonb')`,
    );
    expect(columnas.length).toBeGreaterThan(100);
    const buscados = Object.values(datos).map((v) => `%${v}%`);
    const hallazgos: string[] = [];
    for (const { tabla, columna } of columnas) {
      if (COPIAS_FISCALES_CONSERVADAS.has(`${tabla}.${columna}`)) continue;
      const filas = await c.filas<{ n: string }>(
        `select count(*)::text as n from "${tabla}" where "${columna}"::text ilike any ($1::text[])`,
        [buscados],
      );
      if (Number(filas[0]?.n) > 0) hallazgos.push(`${tabla}.${columna}`);
    }
    return hallazgos;
  };

  /** Valores únicos e inconfundibles de ESTA persona (letras y dígitos al azar): ninguno puede aparecer por casualidad en otra columna. */
  const sentinelas = () => {
    const n = String(numeroUnico()).padStart(4, "0");
    return {
      nombre: nombreUnico("Zaratustra"),
      apellido: nombreUnico("Quirogaz"),
      alias: nombreUnico("ElGauchoz"),
      documento: `${String(20_000_000 + numeroUnico())}`,
      email: `${nombreUnico("rastro")
        .toLowerCase()
        .replace(/[^a-z]/g, "")}@correo.com`,
      telefono: `+54 11 7${n}-${String(1000 + numeroUnico()).slice(-4)}`,
      calle: nombreUnico("Calleja"),
      localidad: nombreUnico("Localidaz"),
      nota: `${nombreUnico("Notaz")} pide factura A`,
    };
  };

  it("después de anonimizar, ninguna columna de texto o JSON del esquema contiene a la persona (salvo las copias fiscales conservadas); quién, cuándo y motivo sí quedan", async () => {
    const s = sentinelas();
    const parteId = valorDe(
      await c.casos.crearParte(e.operador, {
        idempotencia: nuevoId(),
        naturaleza: "HUMANA",
        nombre: s.nombre,
        apellido: s.apellido,
        alias: s.alias,
        documento: { tipo: "DNI", numero: s.documento },
        condicionIva: "CONSUMIDOR_FINAL",
        email: s.email,
        telefono: s.telefono,
        domicilio: {
          pais: "AR",
          estructurado: {
            calle: s.calle,
            numero: "1234",
            localidad: s.localidad,
            provincia: "AR-S",
          },
        },
        nota: s.nota,
        roles: ["CUSTOMER"],
      }),
    ).parteId;
    // Ediciones (con los valores dentro de lo editado), cambio de roles y un contacto vinculado: todo lo que deja constancia.
    valorDe(
      await c.casos.editarParteConRoles(e.operador, {
        parteId,
        versionEsperada: 1,
        cambios: { nota: `${s.nota} y más`, telefono: s.telefono },
        roles: ["CUSTOMER", "PROVEEDOR"],
      }),
    );
    const jefa = valorDe(
      await c.casos.crearParte(e.operador, {
        idempotencia: nuevoId(),
        naturaleza: "JURIDICA",
        nombre: nombreUnico("Empresa"),
        documento: { tipo: "CUIT", numero: cuitUnico() },
        roles: ["PROVEEDOR"],
      }),
    ).parteId;
    valorDe(
      await c.casos.vincularContacto(e.operador, {
        contactoId: parteId,
        deParteId: jefa,
        tipo: "CONTACTO",
        cargo: "Gerente comercial",
      }),
    );

    expect(
      (
        await c.casos.anonimizarParte(e.gerente, {
          parteId,
          motivo: "PEDIDO_DEL_TITULAR",
          conReferenciaDelPedido: true,
        })
      ).ok,
    ).toBe(true);

    // 1. La ficha quedó vacía de datos personales.
    const ficha = (
      await c.filas<Record<string, unknown>>("select * from parte where id = $1", [parteId])
    )[0];
    expect(ficha).toMatchObject({ estado: "ANONIMIZADA" });
    for (const columna of [
      "nombre",
      "apellido",
      "alias",
      "documento_tipo",
      "documento_numero",
      "email",
      "telefono",
      "dom_calle",
      "dom_localidad",
      "nota",
      "nombre_busqueda",
      "documento_normalizado",
    ]) {
      // Vacía de datos: nula (o, en las columnas generadas de búsqueda, el texto vacío).
      expect([null, ""]).toContain(ficha?.[columna] ?? null);
    }

    // 2. Ninguna columna de texto o JSON del esquema público guarda un dato de la persona.
    expect(await rastroDe(s)).toEqual([]);

    // 3. Quién, cuándo y motivo SÍ quedan, sin datos de la persona; el aviso lleva solo el id.
    const registro = (
      await c.filas<{
        actor_persona_id: string;
        despues: Record<string, unknown>;
        creado_en: Date | null;
      }>(
        "select actor_persona_id, despues, creado_en from auditoria_empresa where entidad_id = $1 and accion = 'PARTE_ANONIMIZADA'",
        [parteId],
      )
    )[0];
    expect(registro?.actor_persona_id).toBe(e.gerente.personaId);
    expect(registro?.creado_en).not.toBeNull();
    expect(registro?.despues).toMatchObject({
      motivo: "PEDIDO_DEL_TITULAR",
      conReferenciaDelPedido: true,
    });
    const aviso = await c.filas<{ datos: Record<string, unknown> }>(
      "select datos from trabajo where empresa_id = $1 and clave_idempotencia = $2",
      [e.empresa, claveDeParteAnonimizada(parteId)],
    );
    expect(aviso).toHaveLength(1);
    expect(Object.keys(aviso[0]?.datos ?? {})).toEqual(["parteId"]);

    // 4. Toda la auditoría de esta persona guarda solo nombres de campos, ids y booleanos: ningún valor.
    const auditoria = await c.filas<{ accion: string; antes: unknown; despues: unknown }>(
      "select accion, antes, despues from auditoria_empresa where entidad_id = $1 or entidad_id = $2 order by id",
      [parteId, jefa],
    );
    expect(auditoria.length).toBeGreaterThanOrEqual(4);
    const texto = JSON.stringify(auditoria);
    for (const valor of Object.values(s))
      expect(texto.toLowerCase()).not.toContain(valor.toLowerCase());
  });

  it("el MOTIVO es obligatorio: sin él (o con uno fuera de la lista) no se anonimiza ni se registra nada; con él queda quién, cuándo y el código, sin ningún dato de la persona", async () => {
    const s = sentinelas();
    const parteId = valorDe(
      await c.casos.crearParte(e.operador, {
        idempotencia: nuevoId(),
        naturaleza: "HUMANA",
        nombre: s.nombre,
        apellido: s.apellido,
        documento: { tipo: "DNI", numero: s.documento },
        email: s.email,
        telefono: s.telefono,
        roles: ["CUSTOMER"],
      }),
    ).parteId;
    const registros = () =>
      c.filas<Record<string, unknown>>(
        "select actor_persona_id, creado_en, antes, despues from auditoria_empresa where entidad_id = $1 and accion = 'PARTE_ANONIMIZADA'",
        [parteId],
      );
    // Sin motivo, con uno vacío o fuera de la lista cerrada: se rechaza y no cambia nada.
    for (const motivo of [undefined, "", "   ", "OTRO", "pedido_del_titular"]) {
      const r = await c.casos.anonimizarParte(e.gerente, {
        parteId,
        motivo: motivo as unknown as string,
      });
      expect(r).toEqual({ ok: false, error: "MOTIVO_DE_ANONIMIZACION_INVALIDO" });
    }
    expect(
      (await c.filas<{ estado: string }>("select estado from parte where id = $1", [parteId]))[0]
        ?.estado,
    ).toBe("ACTIVA");
    expect(await registros()).toEqual([]);

    expect(
      (await c.casos.anonimizarParte(e.gerente, { parteId, motivo: "BAJA_DE_EMPRESA" })).ok,
    ).toBe(true);
    const [registro] = await registros();
    expect(registro?.actor_persona_id).toBe(e.gerente.personaId);
    expect(registro?.creado_en).toBeInstanceOf(Date);
    expect(registro?.despues).toMatchObject({ estado: "ANONIMIZADA", motivo: "BAJA_DE_EMPRESA" });
    // Solo códigos, ids, booleanos y conteos: ni el nombre, ni el documento, ni el contacto.
    const texto = JSON.stringify(registro).toLowerCase();
    for (const valor of Object.values(s)) expect(texto).not.toContain(valor.toLowerCase());
  });
});
