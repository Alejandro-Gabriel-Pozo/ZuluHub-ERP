import type { DefinicionDeDato, Proposito } from "./tipos-de-datos";

/** Los datos de la pantalla «Tarifas» (maqueta aprobada, DEC-RES-077). Son del área Reservas, en su propio archivo por el largo. */
const VENTANAS_DE_TARIFAS = "apps/web/ui/plantillas/reservas/VentanasDeTarifas.cliente.tsx";
const VENTANAS_DE_PRECIOS = "apps/web/ui/plantillas/reservas/VentanasDePrecios.cliente.tsx";
const VENTANAS_DE_FERIADOS = "apps/web/ui/plantillas/reservas/VentanasDeFeriados.cliente.tsx";
const VENTANAS_DE_REGLAS = "apps/web/ui/plantillas/reservas/VentanasDeReglas.cliente.tsx";
const PRUEBA_DEL_CAMPO_NUMERO = "apps/web/ui/componentes/CampoNumero.test.tsx";
const DOMINIO_DE_TARIFAS = "src/modulos/tarifas/dominio/tarifas.ts";
const DE_TARIFAS = (para: string): Proposito => ({
  para,
  fuente:
    "arquitectura/decisiones/autorizaciones-del-dueno.md (maqueta de «Tarifas» aprobada el 23/12/2026, DEC-RES-077); quién: Gerente y Administrador",
});
const PONER_TARIFAS = ["tarifas.crear", "tarifas.editar"] as const;
const REQUIERE_RESERVAS = { modulo: "reservas", estadoDeEmpresa: ["ACTIVE"] } as const;

export const DATOS_DE_TARIFAS = {
  "nombre-de-la-tarifa": {
    ficha: "src/primitivas/texto/nombre-de-tarifa.ts",
    propositos: [DE_TARIFAS("Nombre de la tarifa al crearla y editarla: único por sucursal.")],
    consumidores: [VENTANAS_DE_TARIFAS],
    ponerPor: PONER_TARIFAS,
    requiere: REQUIERE_RESERVAS,
  },
  "nombre-del-grupo-de-sucursales": {
    ficha: "src/primitivas/texto/nombre-de-grupo-de-sucursales.ts",
    propositos: [
      DE_TARIFAS("Nombre del grupo, para reconocerlo al vincular: único en la empresa."),
    ],
    consumidores: ["apps/web/ui/plantillas/reservas/VentanasDeGrupos.cliente.tsx"],
    ponerPor: ["sucursales.editar"],
    requiere: REQUIERE_RESERVAS,
  },
  "sucursales-del-grupo": {
    ficha: "src/modulos/empresas/dominio/grupo-de-sucursales.ts",
    propositos: [DE_TARIFAS("Qué sucursales marca el grupo al vincular (de 2 a 100).")],
    consumidores: ["apps/web/ui/plantillas/reservas/VentanasDeGrupos.cliente.tsx"],
    ponerPor: ["sucursales.editar"],
    requiere: REQUIERE_RESERVAS,
  },
  "sucursales-a-vincular": {
    ficha: DOMINIO_DE_TARIFAS,
    propositos: [DE_TARIFAS("Con qué sucursales se comparte la tarifa (hasta 10).")],
    consumidores: ["apps/web/ui/plantillas/reservas/VentanasDeVinculos.cliente.tsx"],
    ponerPor: ["tarifas.editar"],
    requiere: REQUIERE_RESERVAS,
  },
  "redondeo-de-la-tarifa": {
    ficha: "src/primitivas/dinero/variacion-de-tarifa.ts",
    propositos: [DE_TARIFAS("A qué múltiplo se redondea un porcentaje de la tarifa.")],
    consumidores: [VENTANAS_DE_TARIFAS],
    ponerPor: PONER_TARIFAS,
    requiere: REQUIERE_RESERVAS,
  },
  "concepto-base-de-la-tarifa": {
    ficha: DOMINIO_DE_TARIFAS,
    propositos: [DE_TARIFAS("El producto que la tarifa cobra como base (el alojamiento).")],
    consumidores: [VENTANAS_DE_TARIFAS],
    ponerPor: ["tarifas.crear"],
    requiere: REQUIERE_RESERVAS,
  },
  "como-se-cobra-el-concepto": {
    ficha: DOMINIO_DE_TARIFAS,
    propositos: [
      DE_TARIFAS("Cómo se cobra el concepto: por armado, por adultos, por persona o por menor."),
    ],
    consumidores: [VENTANAS_DE_TARIFAS],
    ponerPor: PONER_TARIFAS,
    requiere: REQUIERE_RESERVAS,
  },
  "fecha-desde-de-la-temporada": {
    ficha: DOMINIO_DE_TARIFAS,
    propositos: [DE_TARIFAS("La primera noche de la temporada.")],
    consumidores: [VENTANAS_DE_TARIFAS],
    ponerPor: ["tarifas.editar"],
    requiere: REQUIERE_RESERVAS,
  },
  "fecha-hasta-de-la-temporada": {
    ficha: DOMINIO_DE_TARIFAS,
    propositos: [DE_TARIFAS("El día siguiente a la última noche de la temporada.")],
    consumidores: [VENTANAS_DE_TARIFAS],
    ponerPor: ["tarifas.editar"],
    requiere: REQUIERE_RESERVAS,
  },
  "precio-de-la-tarifa": {
    ficha: DOMINIO_DE_TARIFAS,
    propositos: [DE_TARIFAS("El precio de una noche para un tipo de habitación; 0 es sin cargo.")],
    consumidores: [VENTANAS_DE_PRECIOS],
    ponerPor: ["tarifas.editar"],
    requiere: REQUIERE_RESERVAS,
  },
  "concepto-a-tarifar": {
    ficha: DOMINIO_DE_TARIFAS,
    propositos: [DE_TARIFAS("De qué concepto de la tarifa se ven los precios.")],
    consumidores: [VENTANAS_DE_PRECIOS],
    ponerPor: ["tarifas.editar"],
    requiere: REQUIERE_RESERVAS,
  },
  "concepto-de-la-tarifa": {
    ficha: DOMINIO_DE_TARIFAS,
    propositos: [DE_TARIFAS("El producto que se suma a la tarifa como concepto.")],
    consumidores: [VENTANAS_DE_TARIFAS],
    ponerPor: ["tarifas.editar"],
    requiere: REQUIERE_RESERVAS,
  },
  "rol-del-concepto": {
    ficha: DOMINIO_DE_TARIFAS,
    propositos: [DE_TARIFAS("Si el concepto es base (obligatorio) o adicional.")],
    consumidores: [VENTANAS_DE_TARIFAS],
    ponerPor: ["tarifas.editar"],
    requiere: REQUIERE_RESERVAS,
  },
  "concepto-incluido": {
    ficha: DOMINIO_DE_TARIFAS,
    propositos: [DE_TARIFAS("Si el concepto adicional viene incluido: figura y no suma.")],
    consumidores: [VENTANAS_DE_TARIFAS],
    ponerPor: ["tarifas.editar"],
    requiere: REQUIERE_RESERVAS,
  },
  "fecha-del-feriado": {
    ficha: DOMINIO_DE_TARIFAS,
    propositos: [DE_TARIFAS("El día que la sucursal toma como feriado para sus tarifas.")],
    consumidores: [VENTANAS_DE_FERIADOS],
    ponerPor: ["tarifas.editar"],
    requiere: REQUIERE_RESERVAS,
  },
  "nombre-del-feriado": {
    ficha: "src/primitivas/texto/nombre-de-tarifa.ts",
    propositos: [DE_TARIFAS("El nombre del feriado, para reconocerlo en la lista.")],
    consumidores: [VENTANAS_DE_FERIADOS],
    ponerPor: ["tarifas.editar"],
    requiere: REQUIERE_RESERVAS,
  },
  "cuando-rige-la-regla": {
    ficha: DOMINIO_DE_TARIFAS,
    propositos: [DE_TARIFAS("Si la regla rige un día de la semana o los feriados.")],
    consumidores: [VENTANAS_DE_REGLAS],
    ponerPor: ["tarifas.editar"],
    requiere: REQUIERE_RESERVAS,
  },
  "dia-de-la-regla": {
    ficha: DOMINIO_DE_TARIFAS,
    propositos: [DE_TARIFAS("El día de la semana en que rige la regla.")],
    consumidores: [VENTANAS_DE_REGLAS],
    ponerPor: ["tarifas.editar"],
    requiere: REQUIERE_RESERVAS,
  },
  "concepto-de-la-regla": {
    ficha: DOMINIO_DE_TARIFAS,
    propositos: [DE_TARIFAS("El concepto de la tarifa al que la regla le cambia el precio.")],
    consumidores: [VENTANAS_DE_REGLAS],
    ponerPor: ["tarifas.editar"],
    requiere: REQUIERE_RESERVAS,
  },
  "tipo-de-habitacion-de-la-regla": {
    ficha: DOMINIO_DE_TARIFAS,
    propositos: [DE_TARIFAS("El tipo de habitación alcanzado; sin elegir, todos.")],
    consumidores: [VENTANAS_DE_REGLAS],
    ponerPor: ["tarifas.editar"],
    requiere: REQUIERE_RESERVAS,
  },
  "ocupacion-de-la-regla": {
    ficha: DOMINIO_DE_TARIFAS,
    propositos: [DE_TARIFAS("El armado o la cantidad de adultos alcanzados; sin elegir, todos.")],
    consumidores: [VENTANAS_DE_REGLAS],
    ponerPor: ["tarifas.editar"],
    requiere: REQUIERE_RESERVAS,
  },
  "tipo-de-regla": {
    ficha: DOMINIO_DE_TARIFAS,
    propositos: [DE_TARIFAS("Porcentaje, monto fijo o precio de reemplazo.")],
    consumidores: [VENTANAS_DE_REGLAS],
    ponerPor: ["tarifas.editar"],
    requiere: REQUIERE_RESERVAS,
  },
  "valor-de-la-regla": {
    ficha: DOMINIO_DE_TARIFAS,
    propositos: [DE_TARIFAS("Cuánto cambia el precio: con signo en porcentaje y monto fijo.")],
    consumidores: [VENTANAS_DE_REGLAS, PRUEBA_DEL_CAMPO_NUMERO],
    ponerPor: ["tarifas.editar"],
    requiere: REQUIERE_RESERVAS,
  },
} as const satisfies Readonly<Record<string, DefinicionDeDato>>;
