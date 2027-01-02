import { existsSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import {
  CATALOGO_DE_MODULOS,
  type CatalogoComercial,
  type DefinicionDeAccion,
  type DefinicionDeModulo,
  EFECTOS_DE_ACCION,
} from "../../src/capacidades/modulos/catalogo";
import { CATALOGO_DE_PLATAFORMA } from "../../src/capacidades/permisos/plataforma";
import {
  DECLARACIONES_DE_CATALOGO,
  DECLARACIONES_DE_CONSULTAS_DE_CATALOGO,
} from "../../src/modulos/catalogo/publico";
import { DECLARACIONES_DE_CARTA } from "../../src/modulos/vidriera/publico";
import {
  DECLARACIONES_DE_CONSULTAS_DE_PRODUCCION,
  DECLARACIONES_DE_PRODUCCION,
} from "../../src/modulos/produccion/publico";
import {
  DECLARACIONES_DE_COMANDAS,
  DECLARACIONES_DE_CONSULTAS_DE_COMANDAS,
} from "../../src/modulos/comandas/publico";
import {
  DECLARACIONES_DE_CONSULTAS_DE_SALON,
  DECLARACIONES_DE_SALON,
} from "../../src/modulos/salon/publico";
import {
  DECLARACIONES_DE_CONSULTAS_DE_STOCK,
  DECLARACIONES_DE_STOCK,
} from "../../src/modulos/stock/publico";
import {
  DECLARACIONES_DE_CLIENTES,
  DECLARACIONES_DE_CONSULTAS_DE_CLIENTES,
} from "../../src/modulos/clientes/publico";
import {
  DECLARACIONES_DE_COBRANZA_A_CUENTA,
  DECLARACIONES_DE_COMPENSACION,
  DECLARACIONES_DE_CONSULTAS_DE_COMPENSACION,
  DECLARACIONES_DE_SALDO_INICIAL,
  DECLARACIONES_DE_CONSULTAS_DE_SALDO_INICIAL,
  DECLARACIONES_DE_CONSULTAS_DE_CUENTA_CORRIENTE,
  DECLARACIONES_DE_CUENTA_CORRIENTE,
} from "../../src/modulos/cuenta_corriente/publico";
import {
  DECLARACIONES_DE_CONSULTAS_DE_VENTA_SIN_EMISION,
  DECLARACIONES_DE_VENTA_SIN_EMISION,
} from "../../src/modulos/venta_sin_emision/publico";
import {
  DECLARACIONES_DE_CONSULTAS_DE_RESERVAS,
  DECLARACIONES_DE_COBRO_DE_RESERVAS,
  DECLARACIONES_DE_RESERVAS,
} from "../../src/modulos/reservas/publico";
import {
  DECLARACIONES_DE_CONSULTAS_DE_PRESUPUESTOS,
  DECLARACIONES_DE_PRESUPUESTOS,
} from "../../src/modulos/presupuestos/publico";
import { DECLARACIONES_DE_ABONOS } from "../../src/modulos/abonos/publico";
import {
  DECLARACIONES_DE_AGENCIAS,
  DECLARACIONES_DE_CONSULTAS_DE_AGENCIAS,
} from "../../src/modulos/agencias/publico";
import {
  DECLARACIONES_DE_CONSULTAS_DE_TARIFAS,
  DECLARACIONES_DE_TARIFAS,
} from "../../src/modulos/tarifas/publico";
import {
  DECLARACIONES_DE_COMPRAS,
  DECLARACIONES_DE_CONSULTAS_DE_COMPRAS,
} from "../../src/modulos/compras/publico";
import {
  DECLARACIONES_DE_CAJA,
  DECLARACIONES_DE_CONSULTAS_DE_CAJA,
} from "../../src/modulos/caja/publico";
import {
  DECLARACIONES_DE_CONSULTAS_DE_VENTAS,
  DECLARACIONES_DE_CONSULTAS_DE_SERVICIO,
  DECLARACIONES_DE_VENTAS,
} from "../../src/modulos/ventas/publico";
import {
  DECLARACIONES_DE_CIERRE,
  DECLARACIONES_DE_CONSULTAS_DE_CIERRE,
} from "../../src/modulos/cierre/publico";
import {
  DECLARACIONES_DE_EMPRESAS,
  DECLARACIONES_DE_CONSULTAS_DE_EMPRESAS,
} from "../../src/modulos/empresas/publico";
import { DECLARACIONES_DE_MOTIVOS } from "../../src/modulos/listas/publico";
import {
  DECLARACIONES_DE_REVISION,
  DECLARACIONES_DE_CONSULTAS as DECLARACIONES_DE_CONSULTAS_DE_REVISION,
} from "../../src/modulos/revision/publico";
import {
  DECLARACIONES_DE_CONFIGURACION_FISCAL,
  DECLARACIONES_DE_CONSULTAS_DE_FISCAL,
  DECLARACIONES_DE_CERTIFICADOS,
  DECLARACIONES_DE_FACTURACION,
  DECLARACIONES_DE_FACTURA_T,
  DECLARACIONES_DE_FISCAL,
} from "../../src/modulos/fiscal/publico";
import {
  DECLARACIONES_DE_CONSULTAS_DE_IDENTIDAD,
  DECLARACIONES_DE_IDENTIDAD,
} from "../../src/modulos/identidad/publico";

/**
 * P6: los cruces del catálogo comercial (ADR-003), cada uno con su violación inyectada.
 *
 *  X1  Cada acción declarada por un caso de uso pertenece a un módulo cuya ficha dice que esa
 *      carpeta lo implementa; y toda acción del catálogo la exige algún caso de uso.
 *  X3  `requiere` y `usaSiExiste` nombran módulos que existen, y `requiere` no tiene ciclos.
 *  X4  Cada carpeta de `implementadoPor` existe en `src/`; un módulo disponible tiene al menos una.
 *  X5  Toda acción declara uno de los tres efectos para la solo lectura (corrección 16). El tipo ya lo
 *      exige al compilar; este cruce cubre lo que llega sin pasar por el tipo (un `as`, un dato).
 *  Además: una acción pertenece a un solo módulo; un módulo obligatorio está disponible y solo
 *  requiere obligatorios.
 *
 *  Módulos sin construir (T0 de catálogo; E0-T1 de caja y ventas): `catalogo`, `carta`, `caja` y `ventas` declaran
 *  sus acciones antes de que existan sus casos de uso (los traen el cierre de catálogo y las etapas E3 y E4;
 *  `cierre` salió de la lista con E3b y `stock` con E5: D-E5-4). Mientras figuren en
 *  `SIN_CONSTRUIR` se les perdonan DOS cosas, y solo esas: que ningún caso de uso exija todavía una
 *  acción (X1 inverso) y que su carpeta no exista (X4). Todo lo demás rige igual. Previene: tener que
 *  inventar casos de uso falsos para pasar el gate, o aflojar X1 y X4 para todos los módulos. Lo
 *  impone la regla «sin construir»: solo cabe un módulo `en_desarrollo`, así que el cierre (T12,
 *  pasarlo a `disponible`) obliga a sacarlo de la lista y X1 y X4 pasan a regir completos.
 */

const RAIZ = join(import.meta.dirname, "../..");
const carpetaExiste = (carpeta: string): boolean => {
  const ruta = join(RAIZ, "src", carpeta);
  return existsSync(ruta) && statSync(ruta).isDirectory();
};

/** Las acciones que exige cada carpeta de `src/` por sus casos de uso y sus consultas. */
type AccionesPorCarpeta = Readonly<Record<string, readonly string[]>>;

/** Los módulos declarados en el catálogo cuyas carpetas y casos de uso todavía no existen (T0). */
const SIN_CONSTRUIR: readonly string[] = [];

/**
 * Módulos YA construidos (con su carpeta y sus casos de uso) que siguen `en_desarrollo`, es decir CERRADOS para todos, hasta que su pantalla los declare
 * disponibles (todo nace cerrado; un módulo `disponible` entra al editor de planes de la plataforma). A diferencia de `SIN_CONSTRUIR`, a estos NO se les perdona nada: X1 y X4 rigen completos.
 * `cuenta_corriente` (CC-1, 25/11/2026) se abrió el 26/11/2026 con CC-5 y ya cumple X1 y X4 como cualquier módulo disponible. `reservas` se abrió con DEC-RES-167. Sigue cerrado `presupuestos` (P1 de Organismos: dominio y tablas, sin pantalla). También `turnos` (servidor, sin pantalla todavía). Un módulo construido y cerrado nuevo se agrega acá.
 * Previene: dejar un módulo abierto por error, o perdonarle a un módulo construido lo que solo se le perdona a uno sin construir.
 */
const CERRADOS_HASTA_LA_PANTALLA: readonly string[] = [
  "abonos",
  "agencias",
  "presupuestos",
  "turnos",
];

/**
 * Acciones de un módulo YA disponible que ninguna declaración de caso de uso nombra (X1 inverso), con lista exacta. Nació con DEC-0463
 * (catálogo, caja y ventas pasan a disponibles): antes el módulo entero estaba perdonado por `SIN_CONSTRUIR`. Previene: perdonar de
 * nuevo un módulo entero; acá solo pasa lo nombrado, y una entrada que ya no hace falta hace fallar su prueba.
 * - Pedidas DENTRO del caso de uso con `autorizar`/`exigirAccion` además de la principal (el chequeo lee la fuente): el escáner solo lee
 *   la acción principal de cada declaración.
 * - Sin caso de uso todavía: las del registro `arquitectura/pantallas/acciones-reservadas.json` (con motivo, ola y vencimiento; lo vigila
 *   `accion-con-caso-de-uso.test.ts`). Hoy, `vidrieras.publicar` y `vidrieras.retirar` (modelo viejo, H7) y `vidrieras.renovar_enlace`
 *   (VYP-2); nacieron con DEC-0826 (vidriera pasa a disponible). Los permisos de categorías, `productos.asignar_emisor` y
 *   `conjuntos.editar_contenido` se quitaron del catálogo el 23/11/2026.
 */
const ACCIONES_PEDIDAS_DENTRO_DEL_CASO: Readonly<Record<string, string>> = {
  "variantes.editar": "src/modulos/catalogo/casos-de-uso/editar-opciones.ts",
  // La piden «dar» y «cancelar turno» cuando la agenda no es la propia.
  "agenda.ver_todas": "src/modulos/reservas/casos-de-uso/turnos.ts",
  // Solo se pide cuando lo que se factura es una venta a cuenta impaga (A-78, cita 3).
  "comprobantes.emitir_ventas_impagas":
    "src/modulos/ventas/casos-de-uso/permiso-de-facturar-sin-cobrar.ts",
  // La pide «cambiar interruptor» para «Facturar antes de cobrar».
  "ventas.configurar": "src/modulos/empresas/casos-de-uso/permisos-de-las-funciones.ts",
  "movimientos_caja.anular_de_otros": "src/modulos/caja/casos-de-uso/anular-movimiento.ts",
  // Solo se pide cuando lo que se saca es de una cuenta ya mostrada (DEC-CAJ-182).
  "cuentas.anular_mostrada": "src/modulos/ventas/casos-de-uso/cuenta-mostrada.ts",
  // Solo se pide cuando «no se presentó» se marca en la jornada de la entrada (DEC-RES-140).
  "estadias.marcar_no_show_anticipado": "src/modulos/reservas/casos-de-uso/estadias-ciclo.ts",
  // Solo se pide cuando se deshace lo de otra persona, de otra jornada o con movimientos (acta A-112 punto 5).
  "estadias.deshacer": "src/modulos/reservas/casos-de-uso/estadias-deshacer.ts",
  // Solo se pide cuando la línea que se agrega va a $ 0 (DEC-VEN-194); la piden las altas de línea de ventas y del salón.
  "cortesias.dar": "src/modulos/ventas/casos-de-uso/comun.ts",
  // La pide «cambiar interruptor» según la función que se enciende o apaga (DEC-RES-155); la configuración vive en `empresas`, que no implementa el módulo de esa función.
  "reservas.configurar_cobro_de_senas": "src/modulos/empresas/configuracion/configuracion.ts",
  // La pide «cambiar interruptor» para el arqueo ciego (DEC-CAJ-187): la acción de cada función la declara la lista de interruptores.
  "caja.configurar": "src/modulos/empresas/casos-de-uso/permisos-de-las-funciones.ts",
  // Solo se pide cuando el ticket que se anula está cargado a una habitación (DEC-AUD-014); la pide `anularTicket`, de ventas.
  "consumos.anular": "src/modulos/ventas/casos-de-uso/anular-ticket.ts",
  // Solo se piden cuando lo que se toca es de otra persona (DEC-CAJ-173).
  "sesiones_caja.cerrar_de_otros": "src/modulos/caja/casos-de-uso/cerrar-sesion.ts",
  "sesiones_caja.cancelar_cierre_de_otros": "src/modulos/caja/casos-de-uso/cancelar-cierre.ts",
  "cobros.corregir_medio_de_otros": "src/modulos/caja/casos-de-uso/corregir-medio-de-cobro.ts",
  "vidrieras.ocultar_en_empresa": "src/modulos/vidriera/casos-de-uso/ocultar-producto.ts",
  "vidrieras.crear": "src/modulos/vidriera/casos-de-uso/guardar-carta-publica.ts",
  "vidrieras.publicar_en_linea": "src/modulos/vidriera/casos-de-uso/guardar-carta-publica.ts",
  "vidrieras.retirar_de_linea": "src/modulos/vidriera/casos-de-uso/guardar-carta-publica.ts",
  // Cambiar el importe al cargar a la habitación: se pide además de cargar, solo cuando una línea lo trae (DEC-VEN-196).
  "estadias.cambiar_importe_al_cargar": "src/modulos/ventas/casos-de-uso/vender-a-cuenta.ts",
  // Cargar un presupuesto es escribir precios a mano: la exige además de «preparar» (`tambien`, DEC-VEN-124).
  "presupuestos.ajustar_precio": "src/modulos/presupuestos/casos-de-uso/declaraciones.ts",
  // La declara `modulos/portal`, carpeta que `vidriera` todavía no lista en `implementadoPor` (lo mira el PR del portal).
  "vidrieras.administrar_portal": "src/modulos/portal/casos-de-uso/declaraciones.ts",
};
/** Las reservadas del registro de la regla «acción → caso de uso» (una sola lista, la del registro). */
const ACCIONES_SIN_CASO_DE_USO: readonly string[] = (
  JSON.parse(
    readFileSync(join(RAIZ, "arquitectura/pantallas/acciones-reservadas.json"), "utf8"),
  ) as { reservadas: { accion: string }[] }
).reservadas.map((r) => r.accion);
const ACCIONES_PERDONADAS_DE_X1: readonly string[] = [
  ...Object.keys(ACCIONES_PEDIDAS_DENTRO_DEL_CASO),
  ...ACCIONES_SIN_CASO_DE_USO,
];

function crucesDelCatalogo(
  catalogo: CatalogoComercial,
  declaradas: AccionesPorCarpeta,
  existe: (carpeta: string) => boolean = carpetaExiste,
  sinConstruir: readonly string[] = [],
  perdonadas: readonly string[] = ACCIONES_PERDONADAS_DE_X1,
): string[] {
  const problemas: string[] = [];
  const modulos = Object.entries(catalogo);

  // Sin construir: la lista solo admite módulos que existen y siguen en desarrollo.
  for (const clave of sinConstruir) {
    const modulo = catalogo[clave];
    if (modulo === undefined) {
      problemas.push(`sin construir: ${clave} no existe en el catálogo`);
    } else if (modulo.estado !== "en_desarrollo") {
      problemas.push(`sin construir: ${clave} figura sin construir pero ya está disponible`);
    }
  }

  // Una acción pertenece a un solo módulo.
  const duenos = new Map<string, string[]>();
  for (const [clave, modulo] of modulos) {
    for (const accion of Object.keys(modulo.acciones)) {
      duenos.set(accion, [...(duenos.get(accion) ?? []), clave]);
    }
  }
  for (const [accion, claves] of duenos) {
    if (claves.length > 1) {
      problemas.push(`acción repetida: ${accion} está en ${claves.join(" y ")}`);
    }
  }

  // X1
  for (const [carpeta, acciones] of Object.entries(declaradas)) {
    for (const accion of acciones) {
      const dueno = duenos.get(accion)?.[0];
      if (dueno === undefined) {
        problemas.push(`X1: ${carpeta} exige ${accion}, que ningún módulo declara`);
      } else if (!catalogo[dueno]?.implementadoPor.includes(carpeta)) {
        problemas.push(
          `X1: ${carpeta} exige ${accion}, pero ${dueno} no figura implementado por esa carpeta`,
        );
      }
    }
  }
  const exigidas = new Set(Object.values(declaradas).flat());
  for (const [accion, claves] of duenos) {
    const pendiente = claves.some((clave) => sinConstruir.includes(clave));
    if (!exigidas.has(accion) && !pendiente && !perdonadas.includes(accion)) {
      problemas.push(`X1: la acción ${accion} no la exige ningún caso de uso`);
    }
  }

  // X3
  for (const [clave, modulo] of modulos) {
    for (const otro of modulo.requiere) {
      if (!Object.hasOwn(catalogo, otro))
        problemas.push(`X3: ${clave} requiere ${otro}, que no existe`);
    }
    for (const otro of modulo.usaSiExiste) {
      if (!Object.hasOwn(catalogo, otro)) problemas.push(`X3: ${clave} usa ${otro}, que no existe`);
    }
  }
  const visitados = new Set<string>();
  const enCurso: string[] = [];
  const recorrer = (clave: string): void => {
    const indice = enCurso.indexOf(clave);
    if (indice >= 0) {
      problemas.push(`X3: ciclo de requiere: ${[...enCurso.slice(indice), clave].join(" → ")}`);
      return;
    }
    if (visitados.has(clave)) return;
    visitados.add(clave);
    enCurso.push(clave);
    for (const otro of catalogo[clave]?.requiere ?? []) {
      if (Object.hasOwn(catalogo, otro)) recorrer(otro);
    }
    enCurso.pop();
  };
  for (const [clave] of modulos) recorrer(clave);

  // X4
  for (const [clave, modulo] of modulos) {
    for (const carpeta of modulo.implementadoPor) {
      if (!existe(carpeta) && !sinConstruir.includes(clave))
        problemas.push(`X4: ${clave} dice que lo implementa ${carpeta}, que no existe en src/`);
    }
    if (modulo.estado === "disponible" && modulo.implementadoPor.length === 0) {
      problemas.push(`X4: ${clave} está disponible pero ninguna carpeta lo implementa`);
    }
  }

  // X5
  const efectos: readonly unknown[] = EFECTOS_DE_ACCION;
  for (const [clave, modulo] of modulos) {
    for (const [nombre, definicion] of Object.entries(modulo.acciones)) {
      if (!efectos.includes(definicion.efecto)) {
        problemas.push(`X5: la acción ${nombre} de ${clave} no declara un efecto válido`);
      }
    }
  }

  // Obligatorios
  for (const [clave, modulo] of modulos) {
    if (!modulo.obligatorio) continue;
    if (modulo.estado !== "disponible") {
      problemas.push(`obligatorio: ${clave} es obligatorio pero no está disponible`);
    }
    for (const otro of modulo.requiere) {
      if (catalogo[otro]?.obligatorio === false) {
        problemas.push(`obligatorio: ${clave} es obligatorio pero requiere ${otro}, que no lo es`);
      }
    }
  }
  return problemas;
}

const modulo = (parcial: Partial<DefinicionDeModulo> = {}): DefinicionDeModulo => ({
  estado: "disponible",
  obligatorio: false,
  requiere: [],
  usaSiExiste: [],
  datosRequeridos: [],
  implementadoPor: ["modulos/identidad"],
  acciones: {},
  ...parcial,
});

const accion: DefinicionDeAccion = { capacidad: null, efecto: "LECTURA" };

/** Un catálogo de prueba sano: dos módulos, cada uno con su acción. */
const SANO: CatalogoComercial = {
  base: modulo({ obligatorio: true, acciones: { "base.ver": accion } }),
  ventas: modulo({
    requiere: ["base"],
    usaSiExiste: ["stock"],
    implementadoPor: ["modulos/empresas"],
    acciones: { "ventas.vender": accion },
  }),
  stock: modulo({ implementadoPor: ["modulos/empresas"], acciones: { "stock.mover": accion } }),
};
const DECLARADAS_SANAS: AccionesPorCarpeta = {
  "modulos/identidad": ["base.ver"],
  "modulos/empresas": ["ventas.vender", "stock.mover"],
};
const todasExisten = () => true;

describe("P6: el catálogo REAL cumple los cruces", () => {
  const accionesDe = (...declaraciones: Record<string, object>[]): string[] =>
    declaraciones
      .flatMap((d) => Object.values(d))
      .flatMap((d) => ("accion" in d ? [d.accion] : [])) as string[];

  const declaradas: AccionesPorCarpeta = {
    "modulos/identidad": accionesDe(
      DECLARACIONES_DE_IDENTIDAD,
      DECLARACIONES_DE_CONSULTAS_DE_IDENTIDAD,
    ),
    "modulos/empresas": accionesDe(
      DECLARACIONES_DE_EMPRESAS,
      DECLARACIONES_DE_CONSULTAS_DE_EMPRESAS,
    ),
    "modulos/listas": accionesDe(DECLARACIONES_DE_MOTIVOS),
    "modulos/revision": accionesDe(
      DECLARACIONES_DE_REVISION,
      DECLARACIONES_DE_CONSULTAS_DE_REVISION,
    ),
    "modulos/catalogo": accionesDe(
      DECLARACIONES_DE_CATALOGO,
      DECLARACIONES_DE_CONSULTAS_DE_CATALOGO,
    ),
    // Separación de la carta (DEC-CAT-046): ocultar-producto, la carta pública y las secciones se mudaron a su propio módulo.
    "modulos/vidriera": accionesDe(DECLARACIONES_DE_CARTA),
    "modulos/caja": accionesDe(DECLARACIONES_DE_CAJA, DECLARACIONES_DE_CONSULTAS_DE_CAJA),
    "modulos/cierre": accionesDe(DECLARACIONES_DE_CIERRE, DECLARACIONES_DE_CONSULTAS_DE_CIERRE),
    // Las lecturas del servicio (SAL-SRV) son una pieza aparte de las consultas de ventas (su archivo está en el tope de líneas): su acción también cuenta.
    "modulos/ventas": accionesDe(
      DECLARACIONES_DE_VENTAS,
      DECLARACIONES_DE_CONSULTAS_DE_VENTAS,
      DECLARACIONES_DE_CONSULTAS_DE_SERVICIO,
    ),
    "modulos/stock": accionesDe(DECLARACIONES_DE_STOCK, DECLARACIONES_DE_CONSULTAS_DE_STOCK),
    "modulos/produccion": accionesDe(
      DECLARACIONES_DE_PRODUCCION,
      DECLARACIONES_DE_CONSULTAS_DE_PRODUCCION,
    ),
    "modulos/comandas": accionesDe(
      DECLARACIONES_DE_COMANDAS,
      DECLARACIONES_DE_CONSULTAS_DE_COMANDAS,
    ),
    "modulos/salon": accionesDe(DECLARACIONES_DE_SALON, DECLARACIONES_DE_CONSULTAS_DE_SALON),
    "modulos/clientes": accionesDe(
      DECLARACIONES_DE_CLIENTES,
      DECLARACIONES_DE_CONSULTAS_DE_CLIENTES,
    ),
    "modulos/compras": accionesDe(DECLARACIONES_DE_COMPRAS, DECLARACIONES_DE_CONSULTAS_DE_COMPRAS),
    "modulos/cuenta_corriente": accionesDe(
      DECLARACIONES_DE_CUENTA_CORRIENTE,
      DECLARACIONES_DE_CONSULTAS_DE_CUENTA_CORRIENTE,
      DECLARACIONES_DE_COBRANZA_A_CUENTA,
      DECLARACIONES_DE_COMPENSACION,
      DECLARACIONES_DE_CONSULTAS_DE_COMPENSACION,
      DECLARACIONES_DE_SALDO_INICIAL,
      DECLARACIONES_DE_CONSULTAS_DE_SALDO_INICIAL,
    ),
    "modulos/fiscal": accionesDe(
      DECLARACIONES_DE_FISCAL,
      DECLARACIONES_DE_CONSULTAS_DE_FISCAL,
      DECLARACIONES_DE_FACTURACION,
      DECLARACIONES_DE_FACTURA_T,
      DECLARACIONES_DE_CERTIFICADOS,
      DECLARACIONES_DE_CONFIGURACION_FISCAL,
    ),
    "modulos/venta_sin_emision": accionesDe(
      DECLARACIONES_DE_VENTA_SIN_EMISION,
      DECLARACIONES_DE_CONSULTAS_DE_VENTA_SIN_EMISION,
    ),
    "modulos/reservas": accionesDe(
      DECLARACIONES_DE_RESERVAS,
      DECLARACIONES_DE_COBRO_DE_RESERVAS,
      DECLARACIONES_DE_CONSULTAS_DE_RESERVAS,
    ),
    "modulos/abonos": accionesDe(DECLARACIONES_DE_ABONOS),
    "modulos/agencias": accionesDe(
      DECLARACIONES_DE_AGENCIAS,
      DECLARACIONES_DE_CONSULTAS_DE_AGENCIAS,
    ),
    "modulos/presupuestos": accionesDe(
      DECLARACIONES_DE_PRESUPUESTOS,
      DECLARACIONES_DE_CONSULTAS_DE_PRESUPUESTOS,
    ),
    "modulos/tarifas": accionesDe(DECLARACIONES_DE_TARIFAS, DECLARACIONES_DE_CONSULTAS_DE_TARIFAS),
  };

  it("identidad exige las acciones de usuarios, de gerencia y de roles propios (casos de uso y consultas)", () => {
    expect([...new Set(declaradas["modulos/identidad"])].sort()).toEqual([
      "gerencia.aceptar_traspaso",
      "gerencia.cancelar_traspaso",
      "gerencia.proponer_traspaso",
      "gerencia.rechazar_traspaso",
      "gerencia.ver_traspaso",
      // `personasParaMostrar` (C6/X6) pide la acción de los tres roles que ya usan las sucursales elegibles (DEC-0464).
      "permisos.ver_propios",
      "roles.archivar",
      "roles.crear",
      "roles.editar",
      "roles.ver",
      "usuarios.apagar",
      "usuarios.asignar_rol",
      "usuarios.asignar_sucursales",
      "usuarios.editar_nombre",
      "usuarios.invitar",
      "usuarios.reenviar_invitacion",
      "usuarios.revocar_invitacion",
      "usuarios.ver",
    ]);
  });

  it("empresas exige las acciones de sucursales, módulos y permisos propios (casos de uso y consultas)", () => {
    expect([...new Set(declaradas["modulos/empresas"])].sort()).toEqual([
      "modulos.ver",
      "permisos.ver_propios",
      "sucursales.crear",
      "sucursales.desactivar",
      "sucursales.editar",
      "sucursales.reactivar",
      "sucursales.ver",
    ]);
  });

  it("fiscal exige emitir comprobantes (reservar, cerrar y numerar) y verlos (consultas), la configuración fiscal del gerente (T5); reconciliar es de sistema y no pasa por el guard", () => {
    expect([...new Set(declaradas["modulos/fiscal"])]).toEqual([
      "comprobantes.emitir",
      "comprobantes.ver",
      // La primera vez que aparece es la consulta de las dos lecturas de Emitir (si la empresa discrimina IVA y los puntos de
      // venta activos de la sucursal, D-86); el caso de uso de emitir una factura la exige también: no se creó un permiso nuevo.
      "comprobantes.emitir_manual",
      // La primera vez que aparece es la consulta del estado de los certificados (D-43: del gerente); los casos de uso de
      // certificados la exigen también.
      "certificados.gestionar",
      // Las consultas de la pantalla de Configuración fiscal (la lista, los datos fiscales y los puntos de venta de un emisor)
      // piden la acción de quien edita lo que muestran, de `administracion`: no se creó un permiso nuevo para mirar.
      "datos_fiscales.editar",
      "puntos_de_venta.editar",
      "notas_de_credito.emitir",
      "comprobantes.descartar",
      "comprobantes.reintentar",
      "series.resincronizar",
      "puntos_de_venta.cambiar_ambiente",
      "puntos_de_venta.crear",
      "comprobantes.quitar_factura_t",
      "datos_fiscales.confirmar",
      "puntos_de_venta.activar",
      "puntos_de_venta.desactivar",
      "emisores.confirmar_regla",
    ]);
    expect(DECLARACIONES_DE_FISCAL.reconciliarSerie).toHaveProperty("sinGuard");
    expect(DECLARACIONES_DE_FISCAL.reconciliarSeriesVencidas).toHaveProperty("sinGuard");
    // F5: los dos trabajos de la facturación corren sin persona (ADR-007).
    expect(DECLARACIONES_DE_FACTURACION.validarComprobante).toHaveProperty("sinGuard");
    expect(DECLARACIONES_DE_FACTURACION.reconciliarComprobantes).toHaveProperty("sinGuard");
  });

  it("facturacion lo implementa fiscal, y es el único módulo que fiscal exige", () => {
    expect(CATALOGO_DE_MODULOS.facturacion.implementadoPor).toEqual(["modulos/fiscal"]);
  });

  it("administracion lo implementan exactamente las carpetas que exigen alguna de sus acciones", () => {
    const deAdministracion = Object.keys(CATALOGO_DE_MODULOS.administracion.acciones);
    expect([...CATALOGO_DE_MODULOS.administracion.implementadoPor].sort()).toEqual(
      Object.keys(declaradas)
        .filter((carpeta) => declaradas[carpeta]?.some((a) => deAdministracion.includes(a)))
        .sort(),
    );
  });

  it("la configuración fiscal del gerente (T5) es de administracion y no de facturacion: así se puede dejar lista antes de que la facturación exista", () => {
    const acciones = Object.values(DECLARACIONES_DE_CONFIGURACION_FISCAL).flatMap((d) =>
      "accion" in d ? [d.accion] : [],
    );
    expect(acciones).toHaveLength(8);
    for (const accion of acciones) {
      expect(Object.keys(CATALOGO_DE_MODULOS.administracion.acciones), accion).toContain(accion);
      expect(Object.keys(CATALOGO_DE_MODULOS.facturacion.acciones), accion).not.toContain(accion);
    }
    expect(CATALOGO_DE_MODULOS.administracion.implementadoPor).toContain("modulos/fiscal");
  });

  it("no tiene ningún problema de X1, X3, X4 ni de obligatorios", () => {
    expect(
      crucesDelCatalogo(CATALOGO_DE_MODULOS, declaradas, carpetaExiste, SIN_CONSTRUIR),
    ).toEqual([]);
  });

  it("ningún módulo queda sin construir: producción salió el 25/11/2026 (DEC-1050, PRO-A), vidriera el 20/11/2026 (DEC-0826), stock con E5, clientes con E9-T4, compras con E9-T12, catálogo, caja y ventas el 15/11/2026 (DEC-0463) y comandas y salón con S-0r (17/11/2026, Q-S0-3), y son disponibles", () => {
    // `venta_sin_emision` salió de la lista al abrirse el módulo (09/12/2026, DEC-CVC-043): ya tiene sus casos de uso.
    expect([...SIN_CONSTRUIR]).toEqual([]);
    for (const clave of [
      "catalogo",
      "caja",
      "ventas",
      "comandas",
      "salon",
      "vidriera",
      "produccion",
    ] as const) {
      expect(SIN_CONSTRUIR).not.toContain(clave);
      expect(CATALOGO_DE_MODULOS[clave].estado, clave).toBe("disponible");
    }
    expect(SIN_CONSTRUIR).not.toContain("compras");
    expect(CATALOGO_DE_MODULOS.compras.estado).toBe("disponible");
    expect(SIN_CONSTRUIR).not.toContain("stock");
    expect(SIN_CONSTRUIR).not.toContain("clientes");
    expect(CATALOGO_DE_MODULOS.clientes.estado).toBe("disponible");
    expect(CATALOGO_DE_MODULOS.stock.estado).toBe("disponible");
    for (const clave of SIN_CONSTRUIR) {
      expect(CATALOGO_DE_MODULOS[clave as keyof typeof CATALOGO_DE_MODULOS].estado, clave).toBe(
        "en_desarrollo",
      );
    }
  });

  it("las acciones perdonadas de X1 existen en el catálogo, siguen sin ser nombradas por una declaración y las «pedidas dentro del caso» sí figuran en su fuente", () => {
    const declaradasEnElCatalogo = new Set(
      Object.values(CATALOGO_DE_MODULOS).flatMap((m) => Object.keys(m.acciones)),
    );
    const exigidas = new Set(Object.values(declaradas).flat());
    for (const accion of ACCIONES_PERDONADAS_DE_X1) {
      expect(declaradasEnElCatalogo.has(accion), `${accion} no existe en el catálogo`).toBe(true);
      expect(
        exigidas.has(accion),
        `${accion} ya la nombra una declaración: sacala de la lista`,
      ).toBe(false);
    }
    for (const [accion, archivo] of Object.entries(ACCIONES_PEDIDAS_DENTRO_DEL_CASO)) {
      const fuente = readFileSync(join(RAIZ, archivo), "utf8");
      expect(fuente.includes(`"${accion}"`), `${archivo} no pide ${accion}`).toBe(true);
    }
  });

  it("violación inyectada: sin la lista de perdonadas, X1 reclama exactamente esas acciones", () => {
    const problemas = crucesDelCatalogo(
      CATALOGO_DE_MODULOS,
      declaradas,
      carpetaExiste,
      SIN_CONSTRUIR,
      [],
    );
    expect(problemas.sort()).toEqual(
      ACCIONES_PERDONADAS_DE_X1.map(
        (a) => `X1: la acción ${a} no la exige ningún caso de uso`,
      ).sort(),
    );
  });

  it("todo módulo en desarrollo del catálogo real figura en SIN_CONSTRUIR: uno nuevo olvidado hace fallar esta prueba (E0-T1)", () => {
    const enDesarrollo = Object.entries(CATALOGO_DE_MODULOS)
      .filter(([, definicion]) => (definicion.estado as string) === "en_desarrollo")
      .map(([clave]) => clave);
    expect(
      enDesarrollo.filter(
        (clave) => !SIN_CONSTRUIR.includes(clave) && !CERRADOS_HASTA_LA_PANTALLA.includes(clave),
      ),
    ).toEqual([]);
  });

  it("los módulos construidos y cerrados hasta su pantalla siguen en desarrollo, no se perdonan como «sin construir» y cumplen X1 y X4 completos", () => {
    for (const clave of CERRADOS_HASTA_LA_PANTALLA) {
      expect(SIN_CONSTRUIR, clave).not.toContain(clave);
      expect(CATALOGO_DE_MODULOS[clave as keyof typeof CATALOGO_DE_MODULOS].estado, clave).toBe(
        "en_desarrollo",
      );
      const delModulo = crucesDelCatalogo(
        CATALOGO_DE_MODULOS,
        declaradas,
        carpetaExiste,
        SIN_CONSTRUIR,
      ).filter((problema) => problema.includes(clave) || problema.includes("cuenta_corriente"));
      expect(delModulo, clave).toEqual([]);
    }
  });

  it("violación inyectada: un módulo en desarrollo fuera de SIN_CONSTRUIR rompe X1 (ningún caso de uso exige sus acciones)", () => {
    // Producción ya es disponible: se la vuelve a poner en desarrollo en una copia para probar la regla.
    const conProduccionEnDesarrollo = {
      ...CATALOGO_DE_MODULOS,
      produccion: { ...CATALOGO_DE_MODULOS.produccion, estado: "en_desarrollo" },
    } as unknown as CatalogoComercial;
    const sinCasosDeProduccion: AccionesPorCarpeta = { ...declaradas, "modulos/produccion": [] };
    expect(
      crucesDelCatalogo(conProduccionEnDesarrollo, sinCasosDeProduccion, carpetaExiste, [
        "produccion",
      ]),
    ).not.toContain("X1: la acción transformaciones.ver no la exige ningún caso de uso");
    expect(
      crucesDelCatalogo(conProduccionEnDesarrollo, sinCasosDeProduccion, carpetaExiste, []),
    ).toContain("X1: la acción transformaciones.ver no la exige ningún caso de uso");
  });

  it("violación inyectada: stock, ya disponible, rompe X4 (su carpeta no existe) y X1 (ningún caso de uso exige sus acciones) si se le quita lo que lo implementa (E5-T8)", () => {
    const sinCarpetaDeStock = (carpeta: string): boolean =>
      carpeta !== "modulos/stock" && carpetaExiste(carpeta);
    const sinCasosDeUsoDeStock: AccionesPorCarpeta = { ...declaradas, "modulos/stock": [] };
    const problemas = crucesDelCatalogo(
      CATALOGO_DE_MODULOS,
      sinCasosDeUsoDeStock,
      sinCarpetaDeStock,
      SIN_CONSTRUIR,
    );
    expect(problemas).toContain(
      "X4: stock dice que lo implementa modulos/stock, que no existe en src/",
    );
    expect(problemas).toContain("X1: la acción stock.ver no la exige ningún caso de uso");
    expect(problemas).toContain(
      "X1: la acción composiciones.editar no la exige ningún caso de uso",
    );
  });

  it("stock exige todas sus acciones con casos de uso y consultas reales: ninguna del módulo queda sin quien la use (E5-T8)", () => {
    const exigidas = new Set(declaradas["modulos/stock"]);
    expect(Object.keys(CATALOGO_DE_MODULOS.stock.acciones).filter((a) => !exigidas.has(a))).toEqual(
      [],
    );
    expect([...exigidas].filter((a) => !(a in CATALOGO_DE_MODULOS.stock.acciones))).toEqual([]);
  });

  it("X3: ventas requiere catalogo y caja, y usa facturacion y stock, que existen; cierre no depende de ningún módulo comercial (E0-T1)", () => {
    expect(CATALOGO_DE_MODULOS.ventas.requiere).toEqual(["administracion", "catalogo", "caja"]);
    expect(CATALOGO_DE_MODULOS.ventas.usaSiExiste).toEqual(["facturacion", "stock"]);
    expect(CATALOGO_DE_MODULOS.caja.requiere).toEqual(["administracion"]);
    expect(CATALOGO_DE_MODULOS.caja.usaSiExiste).toEqual(["facturacion"]);
    expect(CATALOGO_DE_MODULOS.cierre.requiere).toEqual(["administracion"]);
    expect(CATALOGO_DE_MODULOS.cierre.usaSiExiste).toEqual([]);
  });

  it("sin construir perdona solo a los módulos de la lista: con producción en la lista, X1 no reclama sus acciones, y sin ella sí", () => {
    const sinCasosDeProduccion: AccionesPorCarpeta = { ...declaradas, "modulos/produccion": [] };
    const conProduccionEnDesarrollo = {
      ...CATALOGO_DE_MODULOS,
      produccion: { ...CATALOGO_DE_MODULOS.produccion, estado: "en_desarrollo" },
    } as unknown as CatalogoComercial;
    const pendientes = Object.keys(CATALOGO_DE_MODULOS.produccion.acciones);
    expect(pendientes.length).toBeGreaterThan(0);
    const perdonado = crucesDelCatalogo(
      conProduccionEnDesarrollo,
      sinCasosDeProduccion,
      carpetaExiste,
      ["produccion"],
    );
    const reclamado = crucesDelCatalogo(conProduccionEnDesarrollo, sinCasosDeProduccion);
    for (const accion of pendientes) {
      expect(perdonado, accion).not.toContain(
        `X1: la acción ${accion} no la exige ningún caso de uso`,
      );
      expect(reclamado, accion).toContain(`X1: la acción ${accion} no la exige ningún caso de uso`);
    }
  });

  it("X5: cada acción del catálogo real de empresa declara su efecto, y se usan los tres", () => {
    const efectos = Object.values(CATALOGO_DE_MODULOS.administracion.acciones).map((a) => a.efecto);
    expect(new Set(efectos)).toEqual(new Set(EFECTOS_DE_ACCION));
  });

  it("X1 se dispara si empresas deja de exigir una acción del catálogo (violación inyectada)", () => {
    // `permisos.ver_propios` la exigen empresas e identidad: la acción solo queda sin quien la exija si dejan las dos.
    const sinPermisosPropios: AccionesPorCarpeta = {
      ...declaradas,
      "modulos/empresas":
        declaradas["modulos/empresas"]?.filter((a) => a !== "permisos.ver_propios") ?? [],
      "modulos/identidad":
        declaradas["modulos/identidad"]?.filter((a) => a !== "permisos.ver_propios") ?? [],
    };
    expect(
      crucesDelCatalogo(CATALOGO_DE_MODULOS, sinPermisosPropios, carpetaExiste, SIN_CONSTRUIR),
    ).toEqual(["X1: la acción permisos.ver_propios no la exige ningún caso de uso"]);
  });

  it("X1 se dispara si fiscal deja de exigir todo lo que exige (violación inyectada)", () => {
    expect(
      crucesDelCatalogo(
        CATALOGO_DE_MODULOS,
        { ...declaradas, "modulos/fiscal": [] },
        carpetaExiste,
        SIN_CONSTRUIR,
      ),
    ).toEqual([
      "X1: la acción datos_fiscales.editar no la exige ningún caso de uso",
      "X1: la acción datos_fiscales.confirmar no la exige ningún caso de uso",
      "X1: la acción puntos_de_venta.crear no la exige ningún caso de uso",
      "X1: la acción puntos_de_venta.editar no la exige ningún caso de uso",
      "X1: la acción puntos_de_venta.activar no la exige ningún caso de uso",
      "X1: la acción puntos_de_venta.desactivar no la exige ningún caso de uso",
      "X1: la acción emisores.confirmar_regla no la exige ningún caso de uso",
      "X1: la acción comprobantes.emitir no la exige ningún caso de uso",
      "X1: la acción comprobantes.ver no la exige ningún caso de uso",
      "X1: la acción comprobantes.quitar_factura_t no la exige ningún caso de uso",
      "X1: la acción comprobantes.emitir_manual no la exige ningún caso de uso",
      "X1: la acción notas_de_credito.emitir no la exige ningún caso de uso",
      "X1: la acción comprobantes.descartar no la exige ningún caso de uso",
      "X1: la acción comprobantes.reintentar no la exige ningún caso de uso",
      "X1: la acción series.resincronizar no la exige ningún caso de uso",
      "X1: la acción puntos_de_venta.cambiar_ambiente no la exige ningún caso de uso",
      "X1: la acción certificados.gestionar no la exige ningún caso de uso",
    ]);
  });

  it("X1 se dispara si fiscal deja de exigir comprobantes.ver, la de sus consultas (violación inyectada)", () => {
    expect(
      crucesDelCatalogo(
        CATALOGO_DE_MODULOS,
        {
          ...declaradas,
          "modulos/fiscal":
            declaradas["modulos/fiscal"]?.filter((a) => a !== "comprobantes.ver") ?? [],
        },
        carpetaExiste,
        SIN_CONSTRUIR,
      ),
    ).toEqual(["X1: la acción comprobantes.ver no la exige ningún caso de uso"]);
  });

  it("X1 se dispara si fiscal deja de exigir una acción de la configuración fiscal (violación inyectada)", () => {
    expect(
      crucesDelCatalogo(
        CATALOGO_DE_MODULOS,
        {
          ...declaradas,
          "modulos/fiscal":
            declaradas["modulos/fiscal"]?.filter((a) => a !== "datos_fiscales.confirmar") ?? [],
        },
        carpetaExiste,
        SIN_CONSTRUIR,
      ),
    ).toEqual(["X1: la acción datos_fiscales.confirmar no la exige ningún caso de uso"]);
  });

  it("X1 se dispara si una carpeta que el catálogo no lista exige una acción (violación inyectada)", () => {
    expect(
      crucesDelCatalogo(
        CATALOGO_DE_MODULOS,
        { ...declaradas, "modulos/tenants": ["usuarios.ver"] },
        carpetaExiste,
        SIN_CONSTRUIR,
      ),
    ).toEqual([
      "X1: modulos/tenants exige usuarios.ver, pero administracion no figura implementado por esa carpeta",
    ]);
  });
});

describe("P6: el catálogo de prueba sano no da problemas (la base de las violaciones)", () => {
  it("sin violaciones", () => {
    expect(crucesDelCatalogo(SANO, DECLARADAS_SANAS, todasExisten)).toEqual([]);
  });
});

describe("P6: cada cruce se dispara con su violación inyectada", () => {
  const con = (cambios: Partial<Record<string, DefinicionDeModulo>>): CatalogoComercial => ({
    ...SANO,
    ...(cambios as CatalogoComercial),
  });

  it("X1: una carpeta exige una acción que ningún módulo declara", () => {
    const p = crucesDelCatalogo(
      SANO,
      { ...DECLARADAS_SANAS, "modulos/identidad": ["base.ver", "base.fantasma"] },
      todasExisten,
    );
    expect(p).toEqual(["X1: modulos/identidad exige base.fantasma, que ningún módulo declara"]);
  });

  it("X1: una carpeta exige una acción de un módulo que no figura implementado por ella", () => {
    const p = crucesDelCatalogo(
      SANO,
      { ...DECLARADAS_SANAS, "modulos/tenants": ["base.ver"] },
      todasExisten,
    );
    expect(p).toEqual([
      "X1: modulos/tenants exige base.ver, pero base no figura implementado por esa carpeta",
    ]);
  });

  it("X1: una acción del catálogo que ningún caso de uso exige", () => {
    const p = crucesDelCatalogo(SANO, { "modulos/identidad": ["base.ver"] }, todasExisten);
    expect(p).toEqual([
      "X1: la acción ventas.vender no la exige ningún caso de uso",
      "X1: la acción stock.mover no la exige ningún caso de uso",
    ]);
  });

  it("una acción repetida en dos módulos", () => {
    const p = crucesDelCatalogo(
      con({
        stock: modulo({ implementadoPor: ["modulos/empresas"], acciones: { "base.ver": accion } }),
      }),
      DECLARADAS_SANAS,
      todasExisten,
    );
    expect(p).toContain("acción repetida: base.ver está en base y stock");
  });

  it("X3: requiere un módulo que no existe", () => {
    const p = crucesDelCatalogo(
      con({
        ventas: modulo({
          requiere: ["fantasma"],
          implementadoPor: ["modulos/empresas"],
          acciones: { "ventas.vender": accion },
        }),
      }),
      DECLARADAS_SANAS,
      todasExisten,
    );
    expect(p).toEqual(["X3: ventas requiere fantasma, que no existe"]);
  });

  it("X3: usa un módulo que no existe", () => {
    const p = crucesDelCatalogo(
      con({
        ventas: modulo({
          usaSiExiste: ["fantasma"],
          implementadoPor: ["modulos/empresas"],
          acciones: { "ventas.vender": accion },
        }),
      }),
      DECLARADAS_SANAS,
      todasExisten,
    );
    expect(p).toEqual(["X3: ventas usa fantasma, que no existe"]);
  });

  it("X3: un ciclo de requiere", () => {
    const p = crucesDelCatalogo(
      con({
        ventas: modulo({
          requiere: ["stock"],
          implementadoPor: ["modulos/empresas"],
          acciones: { "ventas.vender": accion },
        }),
        stock: modulo({
          requiere: ["ventas"],
          implementadoPor: ["modulos/empresas"],
          acciones: { "stock.mover": accion },
        }),
      }),
      DECLARADAS_SANAS,
      todasExisten,
    );
    expect(p).toEqual(["X3: ciclo de requiere: ventas → stock → ventas"]);
  });

  it("X3: un módulo que se requiere a sí mismo", () => {
    const p = crucesDelCatalogo(
      con({
        stock: modulo({
          requiere: ["stock"],
          implementadoPor: ["modulos/empresas"],
          acciones: { "stock.mover": accion },
        }),
      }),
      DECLARADAS_SANAS,
      todasExisten,
    );
    expect(p).toEqual(["X3: ciclo de requiere: stock → stock"]);
  });

  it("X3: una cadena que no es ciclo (diamante) no da problemas", () => {
    const p = crucesDelCatalogo(
      {
        a: modulo({ requiere: ["b", "c"], obligatorio: false, acciones: { "a.x": accion } }),
        b: modulo({ requiere: ["d"], acciones: { "b.x": accion } }),
        c: modulo({ requiere: ["d"], acciones: { "c.x": accion } }),
        d: modulo({ acciones: { "d.x": accion } }),
      },
      { "modulos/identidad": ["a.x", "b.x", "c.x", "d.x"] },
      todasExisten,
    );
    expect(p).toEqual([]);
  });

  it("X4: una carpeta de implementadoPor que no existe en src/", () => {
    const p = crucesDelCatalogo(SANO, DECLARADAS_SANAS, (c) => c !== "modulos/empresas");
    expect(p).toEqual([
      "X4: ventas dice que lo implementa modulos/empresas, que no existe en src/",
      "X4: stock dice que lo implementa modulos/empresas, que no existe en src/",
    ]);
  });

  it("X4: la carpeta se busca de verdad en src/ (no existe una carpeta inventada)", () => {
    expect(carpetaExiste("modulos/identidad")).toBe(true);
    expect(carpetaExiste("capacidades/modulos")).toBe(true);
    expect(carpetaExiste("modulos/inventada")).toBe(false);
    // Un archivo no es una carpeta.
    expect(carpetaExiste("modulos/identidad/publico.ts")).toBe(false);
    const p = crucesDelCatalogo(
      {
        base: modulo({ acciones: { "base.ver": accion }, implementadoPor: ["modulos/inventada"] }),
      },
      { "modulos/inventada": ["base.ver"] },
    );
    expect(p).toEqual(["X4: base dice que lo implementa modulos/inventada, que no existe en src/"]);
  });

  it("X4: un módulo disponible sin ninguna carpeta que lo implemente", () => {
    const p = crucesDelCatalogo(
      con({ stock: modulo({ implementadoPor: [], acciones: { "stock.mover": accion } }) }),
      { ...DECLARADAS_SANAS, "modulos/empresas": ["ventas.vender"] },
      todasExisten,
    );
    expect(p).toContain("X4: stock está disponible pero ninguna carpeta lo implementa");
  });

  it("un módulo en desarrollo puede no tener carpeta todavía", () => {
    const p = crucesDelCatalogo(
      con({ stock: modulo({ estado: "en_desarrollo", implementadoPor: [], acciones: {} }) }),
      { ...DECLARADAS_SANAS, "modulos/empresas": ["ventas.vender"] },
      todasExisten,
    );
    expect(p).toEqual([]);
  });

  it("X5: una acción sin efecto (un dato que esquivó el tipo)", () => {
    const sinEfecto = { capacidad: null } as unknown as DefinicionDeAccion;
    const p = crucesDelCatalogo(
      con({ base: modulo({ obligatorio: true, acciones: { "base.ver": sinEfecto } }) }),
      DECLARADAS_SANAS,
      todasExisten,
    );
    expect(p).toEqual(["X5: la acción base.ver de base no declara un efecto válido"]);
  });

  it("X5: una acción con un efecto que no existe", () => {
    const inventado = { capacidad: null, efecto: "ESCRITURA" } as unknown as DefinicionDeAccion;
    const p = crucesDelCatalogo(
      con({
        stock: modulo({
          implementadoPor: ["modulos/empresas"],
          acciones: { "stock.mover": inventado },
        }),
      }),
      DECLARADAS_SANAS,
      todasExisten,
    );
    expect(p).toEqual(["X5: la acción stock.mover de stock no declara un efecto válido"]);
  });

  it("X5: los tres efectos válidos no dan problemas", () => {
    const p = crucesDelCatalogo(
      con({
        base: modulo({
          obligatorio: true,
          acciones: {
            "base.ver": { capacidad: null, efecto: "LECTURA" },
            "base.crear": { capacidad: null, efecto: "CREA_AMPLIA" },
            "base.cerrar": { capacidad: null, efecto: "COMPLETA_CIERRA" },
          },
        }),
      }),
      {
        ...DECLARADAS_SANAS,
        "modulos/identidad": ["base.ver", "base.crear", "base.cerrar"],
      },
      todasExisten,
    );
    expect(p).toEqual([]);
  });

  it("un obligatorio que no está disponible", () => {
    const p = crucesDelCatalogo(
      con({
        base: modulo({
          obligatorio: true,
          estado: "en_desarrollo",
          acciones: { "base.ver": accion },
        }),
      }),
      DECLARADAS_SANAS,
      todasExisten,
    );
    expect(p).toEqual(["obligatorio: base es obligatorio pero no está disponible"]);
  });

  it("un obligatorio que requiere un módulo que no es obligatorio", () => {
    const p = crucesDelCatalogo(
      con({
        base: modulo({ obligatorio: true, requiere: ["stock"], acciones: { "base.ver": accion } }),
      }),
      DECLARADAS_SANAS,
      todasExisten,
    );
    expect(p).toEqual(["obligatorio: base es obligatorio pero requiere stock, que no lo es"]);
  });

  it("un obligatorio puede requerir a otro obligatorio", () => {
    const p = crucesDelCatalogo(
      {
        ...SANO,
        ventas: modulo({
          obligatorio: true,
          requiere: ["base"],
          implementadoPor: ["modulos/empresas"],
          acciones: { "ventas.vender": accion },
        }),
      },
      DECLARADAS_SANAS,
      todasExisten,
    );
    expect(p).toEqual([]);
  });
});

describe("módulos sin construir: el perdón de X1 inverso y de X4 es solo de la lista y solo de esas dos cosas", () => {
  const enDesarrollo = (cambios: Partial<DefinicionDeModulo> = {}) =>
    modulo({ estado: "en_desarrollo", implementadoPor: ["modulos/catalogo"], ...cambios });
  const conVentasEnDesarrollo = (cambios: Partial<DefinicionDeModulo> = {}): CatalogoComercial => ({
    ...SANO,
    ventas: enDesarrollo({
      requiere: ["base"],
      acciones: { "ventas.vender": accion },
      ...cambios,
    }),
  });
  const declaradas: AccionesPorCarpeta = {
    "modulos/identidad": ["base.ver"],
    "modulos/empresas": ["stock.mover"],
  };
  const soloVentasExiste = (carpeta: string) => carpeta !== "modulos/catalogo";

  it("un módulo de la lista, en desarrollo, sin carpeta y sin casos de uso, no da problemas", () => {
    expect(
      crucesDelCatalogo(conVentasEnDesarrollo(), declaradas, soloVentasExiste, ["ventas"]),
    ).toEqual([]);
  });

  it("sin la lista, el mismo módulo da X1 y X4: el perdón no es automático por estar en desarrollo", () => {
    expect(crucesDelCatalogo(conVentasEnDesarrollo(), declaradas, soloVentasExiste)).toEqual([
      "X1: la acción ventas.vender no la exige ningún caso de uso",
      "X4: ventas dice que lo implementa modulos/catalogo, que no existe en src/",
    ]);
  });

  it("el perdón no alcanza a los demás módulos", () => {
    expect(
      crucesDelCatalogo(
        conVentasEnDesarrollo(),
        { "modulos/identidad": ["base.ver"] },
        soloVentasExiste,
        ["ventas"],
      ),
    ).toEqual(["X1: la acción stock.mover no la exige ningún caso de uso"]);
  });

  it("un módulo de la lista que ya está disponible se reclama: el cierre obliga a sacarlo", () => {
    expect(crucesDelCatalogo(SANO, DECLARADAS_SANAS, todasExisten, ["ventas"])).toEqual([
      "sin construir: ventas figura sin construir pero ya está disponible",
    ]);
  });

  it("un módulo de la lista que no existe en el catálogo se reclama", () => {
    expect(crucesDelCatalogo(SANO, DECLARADAS_SANAS, todasExisten, ["fantasma"])).toEqual([
      "sin construir: fantasma no existe en el catálogo",
    ]);
  });

  it("lo que un módulo de la lista SÍ declara se sigue verificando (X1: una acción en otra carpeta)", () => {
    expect(
      crucesDelCatalogo(
        conVentasEnDesarrollo(),
        { ...declaradas, "modulos/tenants": ["ventas.vender"] },
        soloVentasExiste,
        ["ventas"],
      ),
    ).toEqual([
      "X1: modulos/tenants exige ventas.vender, pero ventas no figura implementado por esa carpeta",
    ]);
  });

  it("lo que un módulo de la lista SÍ declara se sigue verificando (X3: requiere un módulo inexistente)", () => {
    expect(
      crucesDelCatalogo(
        conVentasEnDesarrollo({ requiere: ["fantasma"] }),
        declaradas,
        soloVentasExiste,
        ["ventas"],
      ),
    ).toEqual(["X3: ventas requiere fantasma, que no existe"]);
  });

  it("lo que un módulo de la lista SÍ declara se sigue verificando (X5: un efecto inválido)", () => {
    const inventado = { capacidad: null, efecto: "ESCRITURA" } as unknown as DefinicionDeAccion;
    expect(
      crucesDelCatalogo(
        conVentasEnDesarrollo({ acciones: { "ventas.vender": inventado } }),
        declaradas,
        soloVentasExiste,
        ["ventas"],
      ),
    ).toEqual(["X5: la acción ventas.vender de ventas no declara un efecto válido"]);
  });
});

describe("H5 P3: el catálogo de plataforma cumple los cruces", () => {
  const acciones = Object.keys(CATALOGO_DE_PLATAFORMA.plataforma.acciones);

  it("X5: cada acción del catálogo de plataforma declara su efecto, y se usan los tres", () => {
    const efectos = Object.values(CATALOGO_DE_PLATAFORMA.plataforma.acciones).map((a) => a.efecto);
    expect(new Set(efectos)).toEqual(new Set(EFECTOS_DE_ACCION));
  });

  it("X3, X4 y los obligatorios: sin problemas (X1 se completa cuando P5 y P6 declaren los casos de uso)", () => {
    // Acá se presenta cada acción como exigida por su carpeta: lo que se comprueba de verdad es el
    // resto de los cruces (módulos que existen, sin ciclos, carpeta real, obligatorio disponible).
    expect(crucesDelCatalogo(CATALOGO_DE_PLATAFORMA, { plataforma: acciones })).toEqual([]);
  });

  it("lo implementa exactamente la carpeta src/plataforma, que existe", () => {
    expect(CATALOGO_DE_PLATAFORMA.plataforma.implementadoPor).toEqual(["plataforma"]);
    expect(carpetaExiste("plataforma")).toBe(true);
  });

  it("X4 se dispara si la carpeta de plataforma no existe (violación inyectada)", () => {
    expect(
      crucesDelCatalogo(
        CATALOGO_DE_PLATAFORMA,
        { plataforma: acciones },
        (carpeta) => carpeta !== "plataforma",
      ),
    ).toEqual(["X4: plataforma dice que lo implementa plataforma, que no existe en src/"]);
  });

  it("X1 se dispara si una acción de plataforma no la exige ningún caso de uso (violación inyectada)", () => {
    expect(
      crucesDelCatalogo(CATALOGO_DE_PLATAFORMA, {
        plataforma: acciones.filter((a) => a !== "empresas.alta"),
      }),
    ).toEqual(["X1: la acción empresas.alta no la exige ningún caso de uso"]);
  });
});
