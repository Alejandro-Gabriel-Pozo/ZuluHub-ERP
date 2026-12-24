import { randomUUID } from "node:crypto";
import pg from "pg";
import { FILAS_POR_TANDA } from "../../src/modulos/tarifas/persistencia/en-tandas";
import {
  crearCasosDeUsoDeTarifas,
  crearConsultasDeTarifas,
} from "../../src/modulos/tarifas/publico";
import type { Resultado } from "../../src/primitivas/resultado/resultado";
import { sumarDiasCiviles } from "../../src/primitivas/tiempo/fecha-civil";
import { productoDeBase } from "./catalogo-apoyo";
import { crearBaseAparte, crearEntornoDePrueba } from "./entorno";
import { hoyDeNegocio } from "./reloj-de-la-corrida";
import {
  armarCasosDeReservas,
  crearEntornoDeReservas,
  crearMundoDeReservas,
  REGLAS_DE_RESERVAS,
  type MundoDeReservas,
} from "./reservas-apoyo";
import { nombreUnico } from "./unicos";

/**
 * El armado de las pruebas de «guardado grande en curso»: un mundo propio con disparadores DE PRUEBA sobre `valor_de_tarifa` que frenan o hacen fallar el guardado de la sucursal
 * anotada en `prueba_freno`, a mitad de la escritura, después de la primera tanda o mientras la base verifica al confirmar.
 */
export const CANDADO = 815_001;
export const id = (): string => randomUUID();
export const dia = (desplazamiento: number): string => {
  const r = sumarDiasCiviles(hoyDeNegocio(), desplazamiento);
  if (!r.ok) throw new Error(r.error);
  return r.valor;
};
export const valor = <T, E>(r: Resultado<T, E>): T => {
  if (!r.ok) throw new Error(`se esperaba ok y fue ${JSON.stringify(r.error)}`);
  return r.valor;
};
const CAPACIDAD = {
  maximoAdultos: 2,
  maximoMenores: 1,
  plazas: 2,
  plazasEnCamaCompartida: 0,
  maximoCamasExtra: 1,
  maximoCunas: 1,
};

export function crearMundoDeGuardado() {
  let propia: Awaited<ReturnType<typeof crearBaseAparte>>;
  let entornoBase: ReturnType<typeof crearEntornoDePrueba>;
  let entorno: ReturnType<typeof crearEntornoDeReservas>;
  let dueno: pg.Client;
  let tarifas: ReturnType<typeof crearCasosDeUsoDeTarifas>;
  let consultas: ReturnType<typeof crearConsultasDeTarifas>;
  let reservas: ReturnType<typeof armarCasosDeReservas>;
  let m: MundoDeReservas;
  let alojamiento: string;

  const preparar = async (base: Parameters<typeof crearBaseAparte>[0]) => {
    propia = await crearBaseAparte(base);
    entornoBase = crearEntornoDePrueba(propia.base, 4);
    entorno = crearEntornoDeReservas(propia.base, 8, (tx) => tx);
    tarifas = crearCasosDeUsoDeTarifas({ transacciones: entorno, reglas: REGLAS_DE_RESERVAS });
    consultas = crearConsultasDeTarifas({ transacciones: entorno, reglas: REGLAS_DE_RESERVAS });
    reservas = armarCasosDeReservas(entorno);
    dueno = new pg.Client({ connectionString: propia.base.dueno });
    await dueno.connect();
    m = await crearMundoDeReservas(entornoBase, dueno);
    alojamiento = await productoDeBase(dueno, m.empresa, { nombre: nombreUnico("Alojamiento") });
    await dueno.query(`
      create table prueba_freno (sucursal_id uuid primary key, modo text not null);
      -- El freno no vence solo: sin esto el \`lock_timeout\` de la aplicación lo soltaría a los 15 s.
      create function prueba_frenar() returns trigger language plpgsql security definer set lock_timeout = 0 as $$
      declare el_modo text;
      begin
        select modo into el_modo from prueba_freno where sucursal_id = new.sucursal_id;
        if el_modo = tg_argv[0] then perform pg_advisory_xact_lock_shared(${CANDADO}); end if;
        if tg_argv[0] = 'AL_ESCRIBIR' and el_modo like '%TRAS_UNA_TANDA'
           and (select count(*) from valor_de_tarifa where sucursal_id = new.sucursal_id) >= ${FILAS_POR_TANDA} then
          if el_modo = 'FALLAR_TRAS_UNA_TANDA' then raise exception 'falla inyectada'; end if;
          perform pg_advisory_xact_lock_shared(${CANDADO});
        end if;
        return new;
      end $$;
      create trigger prueba_frenar before insert on valor_de_tarifa
        for each row execute function prueba_frenar('AL_ESCRIBIR');
      create constraint trigger prueba_frenar_al_confirmar after insert on valor_de_tarifa
        deferrable initially deferred for each row execute function prueba_frenar('AL_CONFIRMAR');
    `);
  };
  const cerrar = async () => {
    await dueno.end();
    await entorno.cerrar();
    await entornoBase.cerrar();
    await propia.destruir();
  };

  const contar = async (texto: string, parametros: unknown[] = []) =>
    Number((await dueno.query<{ n: string }>(texto, parametros)).rows[0]?.n);

  /** Una tarifa de la sucursal principal con precio para una habitación, y una sucursal destino con el mismo tipo de la empresa. */
  const escena = async () => {
    const comun = valor(
      await reservas.crearTipoDeEmpresa(m.ctx(), { id: id(), nombre: nombreUnico("Tipo") }),
    ).tipo;
    const tipoEn = async (sucursalId: string) => {
      const creado = valor(
        await reservas.crearTipoDeHabitacion(m.ctx(), {
          id: id(),
          sucursalId,
          nombre: nombreUnico("Hab"),
          encuadre: "HOSPEDAJE",
          capacidad: CAPACIDAD,
        }),
      ).tipo;
      return valor(
        await reservas.editarTipoDeHabitacion(m.ctx(), {
          tipoId: creado.id,
          versionEsperada: creado.version,
          nombre: creado.nombre,
          encuadre: creado.encuadre,
          tipoDeEmpresaId: comun.id,
        }),
      ).tipo.id;
    };
    const destino = (
      await dueno.query<{ id: string }>(
        "insert into sucursal (empresa_id, nombre) values ($1, $2) returning id",
        [m.empresa, nombreUnico("Suc")],
      )
    ).rows[0]!.id;
    const categoria = await tipoEn(m.sucursal);
    await tipoEn(destino);
    const habitacion = valor(
      await reservas.crearHabitacion(m.ctx(), {
        id: id(),
        sucursalId: m.sucursal,
        nombre: nombreUnico("Hab"),
        tipoId: categoria,
      }),
    ).habitacion.id;
    let tarifa = valor(
      await tarifas.crearTarifa(m.ctx(), {
        id: id(),
        sucursalId: m.sucursal,
        nombre: nombreUnico("Rack"),
        unidadDeCobro: "UNIDAD_NOCHE",
        redondeo: "100",
        conceptoBase: { id: id(), productoId: alojamiento, cobro: "POR_CANTIDAD_DE_ADULTOS" },
      }),
    ).tarifa;
    const periodo = valor(
      await tarifas.agregarPeriodo(m.ctx(), {
        id: id(),
        tarifaId: tarifa.id,
        versionEsperada: tarifa.version,
        desde: dia(0),
        hasta: dia(60),
      }),
    );
    const celda = (importe: string) => ({
      id: id(),
      periodoId: periodo.periodo.id,
      categoriaId: categoria,
      productoId: alojamiento,
      clave: "ADULTOS" as const,
      adultos: 2,
      armadoId: null,
      importe,
    });
    tarifa = valor(
      await tarifas.cargarValores(m.ctx(), {
        tarifaId: tarifa.id,
        versionEsperada: periodo.tarifa.version,
        valores: [celda("50000")],
      }),
    ).tarifa;
    return { tarifa, categoria, habitacion, destino, celda };
  };
  type Escena = Awaited<ReturnType<typeof escena>>;

  const pedidoDeVincular = (e: Escena) => ({
    tarifaId: e.tarifa.id,
    versionEsperada: e.tarifa.version,
    compartidaId: id(),
    // El id del destino ordena después que el del origen: el grupo se recorre por id y así el origen (la que usa recepción) se procesa primero, que es el caso que más retiene.
    destinos: [{ sucursalId: e.destino, tarifaId: `ffffffff${id().slice(8)}` }],
  });

  /** Arranca `guardar` y vuelve cuando está frenado a mitad de escritura; `soltar` lo deja terminar. */
  const frenado = async <T>(
    sucursalId: string,
    guardar: () => Promise<T>,
    modo: "AL_ESCRIBIR" | "AL_CONFIRMAR" | "ESPERAR_TRAS_UNA_TANDA" = "AL_ESCRIBIR",
  ) => {
    await dueno.query("select pg_advisory_lock($1)", [CANDADO]);
    await dueno.query("insert into prueba_freno values ($1, $2)", [sucursalId, modo]);
    const resultado = guardar();
    let soltado = false;
    const soltar = async () => {
      if (soltado) return;
      soltado = true;
      await dueno.query("delete from prueba_freno where sucursal_id = $1", [sucursalId]);
      await dueno.query("select pg_advisory_unlock($1)", [CANDADO]);
    };
    for (let intento = 0; intento < 200; intento++) {
      const proceso = (
        await dueno.query<{ pid: number }>(
          "select pid from pg_locks where locktype = 'advisory' and objid = $1 and not granted and database = (select oid from pg_database where datname = current_database())",
          [CANDADO],
        )
      ).rows[0]?.pid;
      if (proceso !== undefined) return { resultado, soltar, proceso };
      await new Promise((r) => setTimeout(r, 50));
    }
    await soltar();
    throw new Error(`el guardado no llegó a frenarse: ${JSON.stringify(await resultado)}`);
  };

  const versionDe = async (tarifaId: string) =>
    (await dueno.query<{ version: number }>("select version from tarifa where id = $1", [tarifaId]))
      .rows[0]!.version;

  /** Lo que hace recepción: cotizar, cargar la estadía y pactar el precio de la tarifa. */
  const recepcion = async (e: Escena) => {
    const estadia = valor(
      await reservas.crearEstadia(m.ctx(), {
        id: id(),
        habitacionId: e.habitacion,
        entrada: dia(5),
        salida: dia(6),
        titular: "Ana Pérez",
        adultos: 2,
        menores: 0,
      }),
    ).estadia;
    const cotizada = valor(
      await consultas.cotizar(m.ctx(), {
        tarifaId: e.tarifa.id,
        categoriaId: e.categoria,
        entrada: dia(5),
        salida: dia(6),
        adultos: 2,
        menores: 0,
      }),
    );
    if (cotizada.estado !== "COTIZADA") throw new Error("se esperaba cotizada");
    const pactada = valor(
      await reservas.pactarPrecio(m.ctx(), {
        id: id(),
        estadiaId: estadia.id,
        tarifaId: e.tarifa.id,
      }),
    );
    return { cotizado: cotizada.cotizacion.total, pactado: pactada.total };
  };

  return {
    preparar,
    cerrar,
    contar,
    escena,
    pedidoDeVincular,
    frenado,
    versionDe,
    recepcion,
    get tarifas() {
      return tarifas;
    },
    get consultas() {
      return consultas;
    },
    get mundo() {
      return m;
    },
    get dueno() {
      return dueno;
    },
  };
}
