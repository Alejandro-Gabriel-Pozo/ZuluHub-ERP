import { randomUUID } from "node:crypto";
import { readFile } from "node:fs/promises";
import pg from "pg";
import { afterAll, beforeAll, describe, expect, inject, it, vi } from "vitest";
import type { Capacidad } from "../../src/modulos/reservas/publico";
import type { Resultado } from "../../src/primitivas/resultado/resultado";
import { sumarDiasCiviles } from "../../src/primitivas/tiempo/fecha-civil";
import { productoDeBase } from "./catalogo-apoyo";
import { crearBaseAparte, crearEntornoDePrueba } from "./entorno";
import {
  pasarLasNochesALaCuenta,
  verLaCuentaDeLaEstadia,
  type DependenciasDeCuentaDeEstadiaWeb,
} from "../../src/composicion/cuenta-de-estadia-web";
import { ahoraDeLaCorrida, hoyDeNegocio } from "./reloj-de-la-corrida";
import {
  armarCasosDeReservas,
  armarConsultasDeReservas,
  crearEntornoDeReservas,
  crearMundoDeReservas,
  sumarPersonaDeReservas,
  type MundoDeReservas,
  type TxDeReservasDePrueba,
} from "./reservas-apoyo";
import { personaConRolPropio } from "./roles-propios-apoyo";
import { crearParte } from "./reservas-estadia-cliente-apoyo";
import { casosDeAnularElCobroDeEstadia } from "./reservas-anular-cobro-casos";
import { casosDelCobroDeEstadia } from "./reservas-cobro-casos";
import { casosDeDevolverElCobroDeEstadia } from "./reservas-devolver-cobro-casos";
import { casosDeLaPoliticaDeCancelacion } from "./reservas-politica-de-cancelacion-casos";
import { casosDeLasFichasParecidas } from "./reservas-fichas-parecidas-casos";
import { casosDelInterruptor } from "./reservas-interruptor-casos";
import { casosDeRetenerLaSena } from "./reservas-retener-sena-casos";
import { casosDelPagoAlSalir } from "./reservas-pago-al-salir-casos";
import { nombreUnico } from "./unicos";

/**
 * La CUENTA DE LA ESTADÍA y el pase de noches (tramo T4 de Reservas) con una base real y los roles reales: apertura con responsable identificado, un cargo por noche, la repetición, dos
 * actores a la vez, el ajuste de una noche ya pasada con su contraasiento, la jornada con el corte de la sucursal, la auditoría en la misma transacción y el aislamiento.
 * Previene: una noche cobrada dos veces, dos cuentas para la misma estadía, una noche pasada que desaparece sin contraasiento, un consumo en el día equivocado y datos de otra empresa.
 */

const base = inject("baseDePruebas");
vi.setConfig({ testTimeout: 60_000 });

const DOBLE: Capacidad = {
  maximoAdultos: 2,
  maximoMenores: 1,
  plazas: 2,
  plazasEnCamaCompartida: 0,
  maximoCamasExtra: 1,
  maximoCunas: 1,
};
const id = (): string => randomUUID();
const dia = (desplazamiento: number): string => {
  const r = sumarDiasCiviles(hoyDeNegocio(), desplazamiento);
  if (!r.ok) throw new Error(r.error);
  return r.valor;
};
const valor = <T, E>(r: Resultado<T, E>): T => {
  if (!r.ok) throw new Error(`se esperaba ok y fue ${JSON.stringify(r.error)}`);
  return r.valor;
};
const error = <T, E>(r: Resultado<T, E>): E | null => (r.ok ? null : r.error);
const MIGRACION_0256 = new URL(
  "../../migraciones/0256_cuenta_de_estadia_sin_documento.sql",
  import.meta.url,
);
const REVERSION_0256 = new URL(
  "../../migraciones/reversiones/0256_revertir_cuenta_de_estadia_sin_documento.sql",
  import.meta.url,
);
const reglaPideDocumento = async (cliente: pg.Client): Promise<boolean> =>
  (
    await cliente.query<{ pide: boolean }>(
      "select position('documento_numero' in pg_get_functiondef('public.folio_validar_alta'::regproc)) > 0 as pide",
    )
  ).rows[0]?.pide === true;
/** La 01:30 de Argentina de un día (UTC-3, sin horario de verano). */
const a0130 = (fecha: string): Date => new Date(`${fecha}T01:30:00-03:00`);

describe.skipIf(base === null)("reservas: cuenta de la estadía", () => {
  let propia: Awaited<ReturnType<typeof crearBaseAparte>>;
  let entornoBase: ReturnType<typeof crearEntornoDePrueba>;
  let entorno: ReturnType<typeof crearEntornoDeReservas>;
  let dueno: pg.Client;
  let casos: ReturnType<typeof armarCasosDeReservas>;
  let consultas: ReturnType<typeof armarConsultasDeReservas>;
  let m: MundoDeReservas;
  let otra: MundoDeReservas;
  let alojamiento: string;
  let cliente: string;
  let otroCliente: string;
  const fallos = { auditoria: false };

  beforeAll(async () => {
    if (base === null) return;
    propia = await crearBaseAparte(base);
    entornoBase = crearEntornoDePrueba(propia.base, 4);
    entorno = crearEntornoDeReservas(propia.base, 8, (tx): TxDeReservasDePrueba => ({
      ...tx,
      auditoria: {
        registrar: (e) => {
          if (fallos.auditoria && e.entidad === "folio") {
            return Promise.reject(new Error("falla de la auditoría"));
          }
          return tx.auditoria.registrar(e);
        },
      },
    }));
    casos = armarCasosDeReservas(entorno);
    consultas = armarConsultasDeReservas(entorno);
    dueno = new pg.Client({ connectionString: propia.base.dueno });
    await dueno.connect();
    m = await crearMundoDeReservas(entornoBase, dueno);
    otra = await crearMundoDeReservas(entornoBase, dueno);
    alojamiento = await productoDeBase(dueno, m.empresa, { nombre: nombreUnico("Alojamiento") });
    cliente = await crearParte(dueno, m);
    otroCliente = await crearParte(dueno, m);
  });
  afterAll(async () => {
    await dueno.end();
    await entorno.cerrar();
    await entornoBase.cerrar();
    await propia.destruir();
  });

  const contar = async (texto: string, parametros: unknown[] = []) =>
    Number((await dueno.query<{ n: string }>(texto, parametros)).rows[0]?.n);
  const cuentasDe = (estadiaId: string) =>
    contar("select count(*) as n from vinculo_folio_estadia where estadia_id = $1", [estadiaId]);
  const cargosDe = (estadiaId: string) =>
    dueno
      .query<{ importe: string; anulado: boolean; inverso: boolean }>(
        `select c.importe::text, c.anulado_por_id is not null as anulado, c.anula_cargo_id is not null as inverso
           from cargo_de_folio c join renglon_pactado r on r.id = c.renglon_id where c.estadia_id = $1 order by r.noche, c.creado_en, c.importe`,
        [estadiaId],
      )
      .then((r) => r.rows);

  /** Dentro de dos días: la estadía empieza hoy, así que las noches de hoy y de mañana ya se pueden pasar. */
  const luego = () => m.ctx(new Date(ahoraDeLaCorrida().getTime() + 2 * 86_400_000));
  const habitacion = async (): Promise<string> => {
    const tipo = valor(
      await casos.crearTipoDeHabitacion(m.ctx(), {
        id: id(),
        sucursalId: m.sucursal,
        nombre: nombreUnico("Tipo"),
        encuadre: "HOSPEDAJE",
        capacidad: DOBLE,
      }),
    ).tipo.id;
    return valor(
      await casos.crearHabitacion(m.ctx(), {
        id: id(),
        sucursalId: m.sucursal,
        nombre: nombreUnico("Hab"),
        tipoId: tipo,
      }),
    ).habitacion.id;
  };

  /** Una estadía de hoy a dentro de cuatro días, con precio, cliente y (salvo que se pida otra cosa) con el huésped adentro. */
  const enCasa = async (
    opciones: Readonly<{ parte?: string | null; entrar?: boolean; total?: string }> = {},
  ) => {
    const e = valor(
      await casos.crearEstadia(m.ctx(), {
        id: id(),
        habitacionId: await habitacion(),
        entrada: dia(0),
        salida: dia(4),
        titular: "Ana Pérez",
        adultos: 2,
        menores: 0,
        precio: { id: id(), productoId: alojamiento, total: opciones.total ?? "400" },
      }),
    ).estadia;
    const parte = opciones.parte === undefined ? cliente : opciones.parte;
    if (parte !== null) {
      valor(await casos.vincularEstadiaConCliente(m.ctx(), { estadiaId: e.id, parteId: parte }));
    }
    if (opciones.entrar !== false) {
      valor(await casos.registrarEntrada(m.ctx(), { estadiaId: e.id }));
    }
    const renglones = valor(
      await consultas.precioDeLaEstadia(m.ctx(), { estadiaId: e.id }),
    ).renglones;
    return { id: e.id, renglones: renglones.map((r) => r.id) };
  };
  const cuentaDeNoches = async (estadiaId: string) =>
    valor(await consultas.precioDeLaEstadia(m.ctx(), { estadiaId })).renglones;
  const cuentaDe = async (estadiaId: string) =>
    valor(await consultas.cuentaDeLaEstadia(m.ctx(), { estadiaId }));

  describe("abrir", () => {
    it("abrir dos veces la cuenta, con la misma clave o con otra, devuelve la misma sin escribir ni auditar", async () => {
      const e = await enCasa();
      const clave = id();
      const primera = valor(
        await casos.abrirCuentaDeLaEstadia(m.ctx(), { id: clave, estadiaId: e.id }),
      );
      expect(primera).toMatchObject({ yaEstaba: false, cuenta: { responsableParteId: cliente } });
      for (const otraClave of [clave, id()]) {
        const r = valor(
          await casos.abrirCuentaDeLaEstadia(m.ctx(), { id: otraClave, estadiaId: e.id }),
        );
        expect(r).toMatchObject({ yaEstaba: true, cuenta: { id: clave } });
      }
      expect(await cuentasDe(e.id)).toBe(1);
      expect(
        await contar(
          "select count(*) as n from auditoria_empresa where accion = 'CUENTA_DE_ESTADIA_ABIERTA' and entidad_id = $1",
          [clave],
        ),
      ).toBe(1);
      expect(
        error(
          await casos.abrirCuentaDeLaEstadia(m.ctx(), {
            id: id(),
            estadiaId: e.id,
            responsableParteId: otroCliente,
          }),
        ),
      ).toBe("CUENTA_CON_OTRO_RESPONSABLE");
      const otraEstadia = await enCasa();
      expect(
        error(
          await casos.abrirCuentaDeLaEstadia(m.ctx(), { id: clave, estadiaId: otraEstadia.id }),
        ),
      ).toBe("CLAVE_REUTILIZADA");
    });

    it("con el documento faltante la cuenta se abre igual; dos aperturas a la vez dejan una sola (DEC-RES-118)", async () => {
      const sinDocumento = id();
      await dueno.query(
        `insert into parte (id, empresa_id, idempotencia_alta, naturaleza, nombre, es_atajo, creado_por)
         values ($1, $2, gen_random_uuid(), 'HUMANA', 'Sin documento', true, $3)`,
        [sinDocumento, m.empresa, m.persona],
      );
      const e = await enCasa({ parte: sinDocumento });
      const abrir = () => casos.abrirCuentaDeLaEstadia(m.ctx(), { id: id(), estadiaId: e.id });
      const [una, otra] = await Promise.all([abrir(), abrir()]);
      expect([una.ok, otra.ok]).toEqual([true, true]);
      expect(
        (
          await dueno.query<{ n: string }>(
            "select count(*)::text as n from folio where empresa_id = $1 and responsable_parte_id = $2",
            [m.empresa, sinDocumento],
          )
        ).rows[0]?.n,
      ).toBe("1");
    });

    it("la reversión de la 0256 frena (55000) si hay una cuenta sin documento y la regla queda como estaba", async () => {
      await expect(dueno.query(await readFile(REVERSION_0256, "utf8"))).rejects.toMatchObject({
        code: "55000",
      });
      expect(await reglaPideDocumento(dueno)).toBe(false);
    });

    it("sin esas cuentas, la reversión de la 0256 vuelve a pedir documento, se puede repetir y la migración se vuelve a aplicar", async () => {
      const aparte = await crearBaseAparte(base as NonNullable<typeof base>);
      const cliente = new pg.Client({ connectionString: aparte.base.dueno });
      await cliente.connect();
      try {
        const reversion = await readFile(REVERSION_0256, "utf8");
        await cliente.query(reversion);
        await cliente.query(reversion);
        expect(await reglaPideDocumento(cliente)).toBe(true);
        await cliente.query(await readFile(MIGRACION_0256, "utf8"));
        expect(await reglaPideDocumento(cliente)).toBe(false);
      } finally {
        await cliente.end();
        await aparte.destruir();
      }
    });

    it("sin cliente identificado no se abre; con otro responsable lo decide gerencia o administración", async () => {
      const operador = await sumarPersonaDeReservas(dueno, m, "OPERADOR");
      const sin = await enCasa({ parte: null });
      expect(
        error(await casos.abrirCuentaDeLaEstadia(m.ctx(), { id: id(), estadiaId: sin.id })),
      ).toBe("CLIENTE_NO_IDENTIFICADO");
      const atajo = id();
      await dueno.query(
        `insert into parte (id, empresa_id, idempotencia_alta, naturaleza, nombre, es_atajo, estado, creado_por)
         values ($1, $2, gen_random_uuid(), 'HUMANA', 'Ficha inactiva', true, 'INACTIVA', $3)`,
        [atajo, m.empresa, m.persona],
      );
      const e = await enCasa();
      expect(
        error(
          await casos.abrirCuentaDeLaEstadia(m.ctx(), {
            id: id(),
            estadiaId: e.id,
            responsableParteId: atajo,
          }),
        ),
      ).toBe("CLIENTE_NO_IDENTIFICADO");
      expect(
        error(
          await casos.abrirCuentaDeLaEstadia(operador(), {
            id: id(),
            estadiaId: e.id,
            responsableParteId: otroCliente,
          }),
        ),
      ).toBe("SIN_PERMISO");
      expect(
        valor(
          await casos.abrirCuentaDeLaEstadia(m.ctx(), {
            id: id(),
            estadiaId: e.id,
            responsableParteId: otroCliente,
          }),
        ).cuenta.responsableParteId,
      ).toBe(otroCliente);
    });
  });

  describe("pasar las noches", () => {
    it("pasar dos veces las mismas noches con la misma clave deja un cargo por noche; con otras, CLAVE_REUTILIZADA", async () => {
      const operador = await sumarPersonaDeReservas(dueno, m, "OPERADOR");
      const operadorLuego = () => operador(new Date(ahoraDeLaCorrida().getTime() + 2 * 86_400_000));
      const e = await enCasa();
      const pase = { id: id(), estadiaId: e.id, renglonIds: e.renglones.slice(0, 2) };
      expect(valor(await casos.pasarNochesALaCuenta(operadorLuego(), pase))).toMatchObject({
        sumaDeLosCargos: "200.00",
        yaEstaba: false,
      });
      expect(valor(await casos.pasarNochesALaCuenta(operadorLuego(), pase)).yaEstaba).toBe(true);
      expect(
        error(
          await casos.pasarNochesALaCuenta(operadorLuego(), {
            ...pase,
            renglonIds: [e.renglones[0] as string],
          }),
        ),
      ).toBe("CLAVE_REUTILIZADA");
      expect((await cargosDe(e.id)).map((c) => c.importe)).toEqual(["100.00", "100.00"]);
      const cuenta = await cuentaDe(e.id);
      expect(cuenta.enLaCuenta).toBe("200.00");
      expect(cuenta.sinPasar.map((r) => r.noche)).toEqual([dia(2), dia(3)]);
    });

    it("solo noches que una salida anticipada ya no puede sacar, y solo con el huésped adentro", async () => {
      const e = await enCasa();
      expect(
        error(
          await casos.pasarNochesALaCuenta(luego(), {
            id: id(),
            estadiaId: e.id,
            renglonIds: [e.renglones[2] as string],
          }),
        ),
      ).toBe("NOCHE_TODAVIA_NO_SE_PUEDE_PASAR");
      const sinEntrar = await enCasa({ entrar: false });
      expect(
        error(
          await casos.pasarNochesALaCuenta(luego(), {
            id: id(),
            estadiaId: sinEntrar.id,
            renglonIds: [sinEntrar.renglones[0] as string],
          }),
        ),
      ).toBe("TRANSICION_NO_PERMITIDA");
      // La salida anticipada deja las noches que no se duermen sin pasar y marcadas; las pasadas quedan.
      valor(
        await casos.pasarNochesALaCuenta(luego(), {
          id: id(),
          estadiaId: e.id,
          renglonIds: e.renglones.slice(0, 2),
        }),
      );
      valor(await casos.registrarSalida(luego(), { estadiaId: e.id }));
      const cuenta = await cuentaDe(e.id);
      expect(cuenta.enLaCuenta).toBe("200.00");
      expect(cuenta.sinPasar.map((r) => r.noche)).toEqual([dia(2), dia(3)]);
    });

    it("la salida no se traba aunque el cliente sea un exento sin CUIT (DEC-FIS-066): la regla es de la factura, no de la salida", async () => {
      const exento = id();
      await dueno.query(
        `insert into parte (id, empresa_id, idempotencia_alta, naturaleza, nombre, documento_tipo, documento_numero, condicion_iva, creado_por)
         values ($1, $2, gen_random_uuid(), 'HUMANA', 'Exento Sin Cuit', 'DNI', '30123456', 'EXENTO', $3)`,
        [exento, m.empresa, m.persona],
      );
      const e = await enCasa({ parte: exento });
      expect(error(await casos.registrarSalida(m.ctx(), { estadiaId: e.id }))).toBeNull();
    });

    it("las noches no dormidas van como cargo aparte, con la estadía finalizada, y una sola vez aunque lo pidan dos a la vez", async () => {
      const e = await enCasa();
      const actual = valor(await consultas.verEstadia(m.ctx(), { estadiaId: e.id })).estadia;
      // Acortada con el huésped adentro: las noches quedan marcadas pero todavía se pueden volver a dormir.
      valor(
        await casos.reprogramarEstadia(m.ctx(), {
          estadiaId: e.id,
          versionEsperada: actual.version,
          habitacionId: actual.habitacionId,
          entrada: dia(0),
          salida: dia(2),
        }),
      );
      const marcadas = (await cuentaDeNoches(e.id)).filter((r) => r.noDormidaPorPactoId !== null);
      expect(marcadas.map((r) => r.noche)).toEqual([dia(2), dia(3)]);
      const ids = marcadas.map((r) => r.id);
      expect(
        error(
          await casos.pasarNochesALaCuenta(luego(), {
            id: id(),
            estadiaId: e.id,
            renglonIds: ids,
          }),
        ),
      ).toBe("NOCHE_TODAVIA_NO_SE_PUEDE_PASAR");
      valor(await casos.registrarSalida(luego(), { estadiaId: e.id }));
      const pase = () => ({ id: id(), estadiaId: e.id, renglonIds: ids });
      const dos = await Promise.all([
        casos.pasarNochesALaCuenta(luego(), pase()),
        casos.pasarNochesALaCuenta(luego(), pase()),
      ]);
      expect(dos.map(error).sort()).toEqual(["NOCHE_YA_PASADA", null].sort());
      expect((await cuentaDe(e.id)).cargos.map((c) => c.origen)).toEqual([
        "NOCHE_NO_DORMIDA",
        "NOCHE_NO_DORMIDA",
      ]);
      expect((await cuentaDe(e.id)).enLaCuenta).toBe("200.00");
    });

    it("dos pases a la vez de las mismas noches dejan un solo cargo por noche y una sola cuenta", async () => {
      const e = await enCasa();
      const pase = () => ({ id: id(), estadiaId: e.id, renglonIds: e.renglones.slice(0, 2) });
      const r = await Promise.all([
        casos.pasarNochesALaCuenta(luego(), pase()),
        casos.pasarNochesALaCuenta(luego(), pase()),
      ]);
      expect(r.map(error).sort()).toEqual(["NOCHE_YA_PASADA", null].sort());
      expect((await cargosDe(e.id)).length).toBe(2);
      expect(await cuentasDe(e.id)).toBe(1);
    });

    it("dos aperturas a la vez dejan una sola cuenta", async () => {
      const e = await enCasa();
      const r = await Promise.all([
        casos.abrirCuentaDeLaEstadia(m.ctx(), { id: id(), estadiaId: e.id }),
        casos.abrirCuentaDeLaEstadia(m.ctx(), { id: id(), estadiaId: e.id }),
      ]);
      expect(r.map((x) => valor(x).yaEstaba).sort()).toEqual([false, true]);
      expect(await cuentasDe(e.id)).toBe(1);
    });

    it("la jornada del cargo usa el corte de la sucursal: a la 01:30 con corte 04:00 es el día anterior", async () => {
      for (const [corte, esperado] of [
        ["04:00", dia(1)],
        ["00:00", dia(2)],
      ] as const) {
        await dueno.query("update sucursal set hora_de_corte = $2 where id = $1", [
          m.sucursal,
          corte,
        ]);
        const e = await enCasa();
        valor(
          await casos.pasarNochesALaCuenta(m.ctx(a0130(dia(2))), {
            id: id(),
            estadiaId: e.id,
            renglonIds: [e.renglones[0] as string],
          }),
        );
        expect((await cuentaDe(e.id)).cargos.map((c) => c.fechaNegocio)).toEqual([esperado]);
      }
      await dueno.query("update sucursal set hora_de_corte = '00:00' where id = $1", [m.sucursal]);
    });
  });

  describe("corregir una noche ya pasada", () => {
    const pasada = async () => {
      const e = await enCasa();
      valor(
        await casos.pasarNochesALaCuenta(luego(), {
          id: id(),
          estadiaId: e.id,
          renglonIds: e.renglones.slice(0, 2),
        }),
      );
      return e;
    };

    it("ajustarla hace el cargo inverso y el nuevo, una sola vez aunque se repita", async () => {
      const e = await pasada();
      const ajuste = {
        id: id(),
        estadiaId: e.id,
        cambios: [{ renglonId: e.renglones[0] as string, importe: "70" }],
        motivo: "Se acordó otro precio",
      };
      valor(await casos.ajustarPrecio(m.ctx(), ajuste));
      expect(valor(await casos.ajustarPrecio(m.ctx(), ajuste)).yaEstaba).toBe(true);
      expect((await cargosDe(e.id)).map((c) => [c.importe, c.anulado, c.inverso])).toEqual([
        ["100.00", true, false],
        ["-100.00", false, true],
        ["70.00", false, false],
        ["100.00", false, false],
      ]);
      expect((await cuentaDe(e.id)).enLaCuenta).toBe("170.00");
    });

    it("ponerla en cero baja el saldo: pide cortesía Y ajustar precio; la cortesía delegada sola alcanza solo si la noche no está en la cuenta", async () => {
      const conRol = (acciones: readonly string[]) =>
        personaConRolPropio(dueno, {
          empresa: m.empresa,
          sucursal: m.sucursal,
          acciones,
          ahora: ahoraDeLaCorrida(),
        });
      const soloCortesia = await conRol(["estadias.dar_cortesia"]);
      const losDos = await conRol(["estadias.dar_cortesia", "estadias.ajustar_precio"]);
      const e = await pasada();
      const aCero = (renglon: number) => ({
        id: id(),
        estadiaId: e.id,
        cambios: [
          {
            renglonId: e.renglones[renglon] as string,
            importe: "0",
            motivoDeCortesia: "Atención",
          },
        ],
        motivo: "Compensación",
      });
      // Sin motivo de cortesía no se regala, tenga los permisos que tenga.
      const sinMotivo = aCero(0);
      expect(
        error(
          await casos.ajustarPrecio(losDos, {
            ...sinMotivo,
            cambios: [{ renglonId: e.renglones[0] as string, importe: "0" }],
          }),
        ),
      ).toBe("CORTESIA_SIN_MOTIVO");
      expect(error(await casos.ajustarPrecio(soloCortesia, aCero(0)))).toBe("SIN_PERMISO");
      expect((await cuentaDe(e.id)).enLaCuenta).toBe("200.00");
      valor(await casos.ajustarPrecio(soloCortesia, aCero(2)));
      const regalo = aCero(0);
      valor(await casos.ajustarPrecio(losDos, regalo));
      expect((await cuentaDe(e.id)).enLaCuenta).toBe("100.00");
      // Quién, cuándo y por qué quedan en la operación y en la noche.
      const rastro = await dueno.query<{ por: string; cuando: Date; motivo: string }>(
        `select p.hecho_por as por, p.hecho_en as cuando, r.motivo_de_cortesia as motivo
           from pacto_de_precio p join renglon_pactado r on r.pacto_id = p.id
          where p.id = $1`,
        [regalo.id],
      );
      expect(rastro.rows).toEqual([
        { por: losDos.personaId, cuando: losDos.ahora, motivo: "Atención" },
      ]);
    });

    it("quitarla deja el contraasiento y el saldo baja", async () => {
      const e = await pasada();
      valor(
        await casos.quitarRenglones(m.ctx(), {
          id: id(),
          estadiaId: e.id,
          renglonIds: [e.renglones[1] as string],
          motivo: "No correspondía",
        }),
      );
      expect((await cuentaDe(e.id)).enLaCuenta).toBe("100.00");
      expect((await cargosDe(e.id)).length).toBe(3);
    });
  });

  describe("atomicidad y aislamiento", () => {
    it("si la auditoría falla no queda cuenta, ni marca, ni cargo", async () => {
      const e = await enCasa();
      fallos.auditoria = true;
      try {
        await expect(
          casos.pasarNochesALaCuenta(luego(), {
            id: id(),
            estadiaId: e.id,
            renglonIds: [e.renglones[0] as string],
          }),
        ).rejects.toThrow("falla de la auditoría");
      } finally {
        fallos.auditoria = false;
      }
      expect(await cuentasDe(e.id)).toBe(0);
      expect(await cargosDe(e.id)).toEqual([]);
      expect(
        await contar(
          "select count(*) as n from renglon_pactado where estadia_id = $1 and liquidacion_id is not null",
          [e.id],
        ),
      ).toBe(0);
    });

    it("la lectura para la pantalla dice de quién es, los nombres de lo que figura y qué noches hoy se pueden pasar, con la misma regla del pase", async () => {
      const e = await enCasa();
      const antes = await cuentaDe(e.id);
      expect(antes).toMatchObject({
        cuenta: null,
        enLaCuenta: "0.00",
        saldo: "400.00",
        delCliente: null,
        estadia: { titular: "Ana Pérez", estado: "EN_CASA", entrada: dia(0), salida: dia(4) },
      });
      expect(antes.productos.map((p) => p.id)).toEqual([alojamiento]);
      // Hoy solo se puede la noche de la entrada: las que siguen todavía no llegaron.
      const posibles = antes.sinPasar.filter((r) => r.sePuedePasar).map((r) => r.id);
      expect(posibles).toHaveLength(1);
      const aunNo = antes.sinPasar.find((r) => !r.sePuedePasar);
      expect(aunNo).toMatchObject({ noche: dia(1), desde: dia(2) });
      expect(
        error(
          await casos.pasarNochesALaCuenta(m.ctx(), {
            id: id(),
            estadiaId: e.id,
            renglonIds: [aunNo?.id ?? ""],
          }),
        ),
      ).toBe("NOCHE_TODAVIA_NO_SE_PUEDE_PASAR");
      valor(
        await casos.pasarNochesALaCuenta(m.ctx(), {
          id: id(),
          estadiaId: e.id,
          renglonIds: posibles,
        }),
      );
      const despues = await cuentaDe(e.id);
      expect(despues.sinPasar.some((r) => r.sePuedePasar)).toBe(false);
      expect(despues.cargos).toHaveLength(1);
      expect(despues.delCliente).toBeNull();
    });

    it("avisa del cliente que falta o de su documento", async () => {
      const sin = await enCasa({ parte: null });
      expect((await cuentaDe(sin.id)).delCliente).toBe("SIN_CLIENTE");
      const sinDocumento = await crearParte(dueno, m);
      const e = await enCasa({ parte: sinDocumento });
      await dueno.query(
        "update parte set documento_tipo = null, documento_numero = null, documento_pais = null where id = $1",
        [sinDocumento],
      );
      expect((await cuentaDe(e.id)).delCliente).toBe("SIN_DOCUMENTO");
    });

    it("por la pantalla: pasar con doble clic y dos personas a la vez deja un solo cargo por noche; la sucursal ajena no ve nada", async () => {
      const web = {
        casosDeUso: () => casos,
        consultas: () => consultas,
        consultasDeVentas: () => ({
          fichaDelTicketDelDia: () =>
            Promise.resolve({ ok: false as const, error: "SIN_PERMISO" as const }),
        }),
        respuesta: { registrar: () => undefined },
      } as unknown as DependenciasDeCuentaDeEstadiaWeb;
      const e = await enCasa();
      const ver = async () => {
        const r = await verLaCuentaDeLaEstadia(web, m.ctx(), m.sucursal, e.id);
        if (!r.ok) throw new Error(JSON.stringify(r.error));
        return r.dato;
      };
      const antes = await ver();
      expect(antes).toMatchObject({
        abierta: false,
        saldo: "400.00",
        habitacion: expect.any(String) as string,
      });
      expect(antes.entro).toBe(true);
      expect(antes.paraPasar).toHaveLength(1);
      const pasar = (clave: string) =>
        pasarLasNochesALaCuenta(web, m.ctx(), m.sucursal, {
          estadiaId: e.id,
          clave,
          renglonIds: antes.paraPasar,
        });
      // El mismo envío dos veces (doble clic): la misma respuesta.
      const clave = id();
      const [a, b] = await Promise.all([pasar(clave), pasar(clave)]);
      expect([a.ok, b.ok]).toEqual([true, true]);
      // Otra persona con la pantalla vieja: se le avisa que los datos cambiaron y no se pasa nada de nuevo.
      const tarde = await pasar(id());
      expect(tarde).toMatchObject({
        ok: false,
        error: { codigo: "FISCAL_VERSION_DESACTUALIZADA" },
      });
      const despues = await ver();
      expect(despues.cargos).toHaveLength(1);
      expect(despues.saldo).toBe("400.00");
      expect(despues.paraPasar).toEqual([]);
      expect(despues.noches.every((n) => n.desde !== null)).toBe(true);
      expect((await verLaCuentaDeLaEstadia(web, m.ctx(), otra.sucursal, e.id)).ok).toBe(false);
      expect((await verLaCuentaDeLaEstadia(web, m.ctx(), "", e.id)).ok).toBe(false);
    });

    it("SIN DOCUMENTO SE PUEDE pasar: la cuenta se abre, queda un cargo y la pantalla sigue avisando (DEC-RES-118)", async () => {
      const sinDocumento = await crearParte(dueno, m);
      const e = await enCasa({ parte: sinDocumento });
      await dueno.query(
        "update parte set documento_tipo = null, documento_numero = null, documento_pais = null where id = $1",
        [sinDocumento],
      );
      const web = {
        casosDeUso: () => casos,
        consultas: () => consultas,
        consultasDeVentas: () => ({ fichaDelTicketDelDia: () => Promise.reject(new Error("no")) }),
        respuesta: { registrar: () => undefined },
      } as unknown as DependenciasDeCuentaDeEstadiaWeb;
      const ver = async () => {
        const r = await verLaCuentaDeLaEstadia(web, m.ctx(), m.sucursal, e.id);
        if (!r.ok) throw new Error(JSON.stringify(r.error));
        return r.dato;
      };
      const antes = await ver();
      const pasado = await pasarLasNochesALaCuenta(web, m.ctx(), m.sucursal, {
        estadiaId: e.id,
        clave: id(),
        renglonIds: antes.paraPasar,
      });
      expect(pasado.ok).toBe(true);
      const despues = await ver();
      expect(despues).toMatchObject({ abierta: true, delCliente: "SIN_DOCUMENTO" });
      expect(despues.cargos).toHaveLength(1);
      expect(despues.saldo).toBe("400.00");
    });

    it("NOCHE SIN PRECIO: la lectura las nombra y no las suma al saldo; con precio no hay ninguna", async () => {
      const sinPrecio = valor(
        await casos.crearEstadia(m.ctx(), {
          id: id(),
          habitacionId: await habitacion(),
          entrada: dia(0),
          salida: dia(2),
          titular: "Sin Precio",
          adultos: 2,
          menores: 0,
        }),
      ).estadia;
      expect(await cuentaDe(sinPrecio.id)).toMatchObject({
        nochesSinPrecio: [dia(0), dia(1)],
        saldo: "0.00",
      });
      const conPrecio = await enCasa();
      expect((await cuentaDe(conPrecio.id)).nochesSinPrecio).toEqual([]);
    });

    it("otra empresa no ve ni carga la cuenta ajena", async () => {
      const e = await enCasa();
      expect(error(await consultas.cuentaDeLaEstadia(otra.ctx(), { estadiaId: e.id }))).toBe(
        "ESTADIA_NO_ENCONTRADA",
      );
      expect(
        error(await casos.abrirCuentaDeLaEstadia(otra.ctx(), { id: id(), estadiaId: e.id })),
      ).toBe("ESTADIA_NO_ENCONTRADA");
      expect(
        error(
          await casos.pasarNochesALaCuenta(otra.ctx(), {
            id: id(),
            estadiaId: e.id,
            renglonIds: [e.renglones[0] as string],
          }),
        ),
      ).toBe("ESTADIA_NO_ENCONTRADA");
    });
  });

  describe("poner precio después de la salida (DEC-RES-123 y 124)", () => {
    /** Una estadía finalizada con tres noches con precio y UNA sin precio (`dia(1)`). */
    const salida = async () => {
      const e = await enCasa();
      const noche = (await cuentaDeNoches(e.id)).find((r) => r.noche === dia(1));
      valor(
        await casos.quitarRenglones(m.ctx(), {
          id: id(),
          estadiaId: e.id,
          renglonIds: [noche?.id as string],
          motivo: "Se cargó de más",
        }),
      );
      valor(
        await casos.registrarSalida(
          m.ctx(new Date(ahoraDeLaCorrida().getTime() + 3 * 86_400_000)),
          {
            estadiaId: e.id,
          },
        ),
      );
      return e;
    };
    const aMano = (estadiaId: string, extra: Record<string, unknown> = {}) => ({
      id: id(),
      estadiaId,
      total: "150",
      motivo: "Faltaba cargarla",
      ...extra,
    });
    const pactosDe = async (estadiaId: string) =>
      (
        await dueno.query<{ motivo: string | null }>(
          "select motivo from pacto_de_precio where estadia_id = $1 and tipo = 'PACTAR' order by hecho_en, id",
          [estadiaId],
        )
      ).rows;

    it("con permiso y motivo pone el precio SOLO a la noche sin precio, deja registro y repetir no duplica", async () => {
      const e = await salida();
      const antes = await cuentaDe(e.id);
      expect(antes).toMatchObject({ nochesSinPrecio: [dia(1)], saldo: "300.00" });
      const pedido = aMano(e.id);
      expect(valor(await casos.pactarPrecio(m.ctx(), pedido)).yaEstaba).toBe(false);
      expect(valor(await casos.pactarPrecio(m.ctx(), pedido)).yaEstaba).toBe(true);
      expect(await cuentaDe(e.id)).toMatchObject({ nochesSinPrecio: [], saldo: "450.00" });
      expect((await pactosDe(e.id)).map((p) => p.motivo)).toContain("Faltaba cargarla");
      // Con todas con precio ya no hay nada que poner: una con precio solo se ajusta.
      expect(error(await casos.pactarPrecio(m.ctx(), aMano(e.id)))).toBe("SIN_NOCHES_SIN_PRECIO");
    });

    it("sin el permiso de ajustar el precio, sin motivo, como cortesía o con otro producto no se escribe nada", async () => {
      const e = await salida();
      const operador = await sumarPersonaDeReservas(dueno, m, "OPERADOR");
      expect(error(await casos.pactarPrecio(operador(), aMano(e.id)))).toBe("SIN_PERMISO");
      expect(error(await casos.pactarPrecio(m.ctx(), aMano(e.id, { motivo: undefined })))).toBe(
        "MOTIVO_INVALIDO",
      );
      expect(
        error(
          await casos.pactarPrecio(
            m.ctx(),
            aMano(e.id, { total: "0", motivoDeCortesia: "Atención" }),
          ),
        ),
      ).toBe("ESTADIA_CERRADA");
      const otro = await productoDeBase(dueno, m.empresa, { nombre: nombreUnico("Cochera") });
      expect(error(await casos.pactarPrecio(m.ctx(), aMano(e.id, { productoId: otro })))).toBe(
        "ESTADIA_CERRADA",
      );
      expect((await cuentaDe(e.id)).nochesSinPrecio).toEqual([dia(1)]);
    });

    it("una noche con precio se puede ajustar y regalar con motivo después de la salida", async () => {
      const e = await salida();
      const vigentes = await cuentaDeNoches(e.id);
      const [una, otraNoche] = [dia(0), dia(2)].map(
        (n) => vigentes.find((r) => r.noche === n)?.id as string,
      );
      valor(
        await casos.ajustarPrecio(m.ctx(), {
          id: id(),
          estadiaId: e.id,
          motivo: "Acuerdo",
          cambios: [
            { renglonId: una as string, importe: "80" },
            { renglonId: otraNoche as string, importe: "0", motivoDeCortesia: "Atención" },
          ],
        }),
      );
      expect((await cuentaDe(e.id)).saldo).toBe("180.00");
    });

    it("dos personas a la vez: entra un solo precio", async () => {
      const e = await salida();
      const [a, b] = await Promise.all([
        casos.pactarPrecio(m.ctx(), aMano(e.id)),
        casos.pactarPrecio(m.ctx(), aMano(e.id, { total: "200" })),
      ]);
      expect([a.ok, b.ok].filter(Boolean)).toHaveLength(1);
      expect((await cuentaDeNoches(e.id)).filter((r) => r.noche === dia(1))).toHaveLength(1);
    });
  });
});

casosDelCobroDeEstadia();
casosDeAnularElCobroDeEstadia();
casosDeDevolverElCobroDeEstadia();
casosDelInterruptor();
casosDeLasFichasParecidas();
casosDeRetenerLaSena();
casosDeLaPoliticaDeCancelacion();
casosDelPagoAlSalir();
