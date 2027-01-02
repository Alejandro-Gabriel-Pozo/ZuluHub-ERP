import { describe, expect, it } from "vitest";
import { ofertaParaCargar } from "../../apps/web/ui/plantillas/reservas/cargar-el-recargo";
import {
  armarLaReserva,
  type DatosDeLaReserva,
} from "../../apps/web/ui/plantillas/reservas/modelo-de-la-reserva";
import type { OfertasDeLaPantalla } from "../../apps/web/ui/plantillas/reservas/modelo-de-reservas";
import {
  RUTA_DE_VINCULAR_CLIENTE,
  rutaDeLaReserva,
} from "../../apps/web/ui/plantillas/reservas/rutas-de-reservas";
import { leerLaPrecarga } from "../../apps/web/ui/plantillas/clientes/precarga-de-parte";
import { rutaDeVueltaValida } from "../../apps/web/ui/navegacion/ruta-de-vuelta";

/**
 * El modelo de vista de «Reserva» (DEC-RES-046): el título con el número, los datos del huésped que existen, una tarjeta por habitación con su estado y qué botones lleva según el estado Y el permiso de
 * cada acción. Todo con textos del catálogo y sin ninguno inventado.
 * Previene: un botón que el estado no permite, uno sin el permiso de su acción, el documento de quien no es el titular, un importe en la pantalla y el motivo de una cancelada que se pierde.
 */
const TODAS: Partial<OfertasDeLaPantalla> = {
  registrarEntrada: true,
  registrarSalida: true,
  noSePresento: true,
  cancelarEstadia: true,
  editarEstadia: true,
  crearCliente: true,
  verClientes: true,
  editarCliente: true,
  verCuenta: true,
};
const habitacion = (h: Partial<DatosDeLaReserva["habitaciones"][number]>) => ({
  id: "e1",
  habitacion: "101",
  estado: "CONFIRMADA" as const,
  tipo: "Estándar Doble",
  armado: "Doble matrimonial",
  cama: null,
  entrada: "2026-12-12",
  salida: "2026-12-15",
  noches: 3,
  adultos: 2,
  menores: 0,
  motivoDeCancelacion: null,
  conCliente: false,
  version: 1,
  habitacionId: "a0000000-0000-4000-8000-000000000101",
  titular: "Pérez, Ana",
  telefono: "+54 9 299 412-3456",
  email: "ana.perez@correo.com",
  documentoTipo: "DNI",
  documentoNumero: "30123456",
  armadoId: null,
  camaId: null,
  parteId: null,
  precio: null,
  bloqueosAlEntrar: [],
  ...h,
});
const DATOS: DatosDeLaReserva = {
  id: "11111111-1111-4111-8111-111111111111",
  hoy: "2026-12-13",
  jornada: "2026-12-13",
  numero: 17,
  huesped: {
    titular: "Pérez, Ana",
    documentoTipo: "DNI",
    documentoNumero: "30123456",
    telefono: "+54 9 299 412-3456",
    email: "ana.perez@correo.com",
    nota: "Llegan tarde, después de las 22.",
    yaSeAlojo: false,
  },
  habitaciones: [
    habitacion({}),
    habitacion({ id: "e2", habitacion: "102", estado: "EN_CASA", menores: 1 }),
    habitacion({ id: "e3", habitacion: "103", estado: "FINALIZADA", noches: 1 }),
    habitacion({
      id: "e4",
      habitacion: "201",
      estado: "CANCELADA",
      motivoDeCancelacion: "El huésped avisó que no viaja.",
    }),
    habitacion({ id: "e5", habitacion: "202", estado: "NO_SHOW" }),
  ],
};
const botonesDe = (ofertas: Partial<OfertasDeLaPantalla>, id: string) =>
  armarLaReserva(DATOS, ofertas)
    .habitaciones.tarjetas.find((t) => t.id === id)
    ?.botones.map((b) => b.accion);

describe("armarLaReserva", () => {
  describe("entrada anticipada y salida tarde: avisa en la ventana de su acción y no cambia botones", () => {
    const tarjeta = (
      h: Partial<DatosDeLaReserva["habitaciones"][number]>,
      motivoDeReprogramar: string | null = null,
    ) =>
      armarLaReserva({ ...DATOS, habitaciones: [habitacion(h)] }, TODAS, {
        productos: null,
        clientes: null,
        motivoDeReprogramar,
      }).habitaciones.tarjetas[0];
    const avisos = (t: ReturnType<typeof tarjeta>, accion: string) =>
      t?.botones.find((b) => b.accion === accion)?.avisos ?? [];

    it("la anticipada va en la entrada y la tarde en la salida, con la fecha si era otro día", () => {
      const anticipada = { tipo: "ENTRADA_ANTICIPADA", hora: "14:00", dia: null } as const;
      expect(avisos(tarjeta({ horario: anticipada }), "entrada")).toEqual([
        "Entrada anticipada: la habitación se entrega a las 14:00.",
      ]);
      const tarde = (dia: string | null) =>
        tarjeta({ estado: "EN_CASA", horario: { tipo: "SALIDA_TARDE", hora: "10:00", dia } });
      expect(avisos(tarde(null), "salida")).toEqual(["Salida tarde: la salida era a las 10:00."]);
      expect(avisos(tarde("2026-12-12"), "salida")).toEqual([
        "Salida tarde: la salida era el 12/12/2026 a las 10:00.",
      ]);
      expect(tarde(null)?.botones.map((b) => b.accion)).toEqual(
        tarjeta({ estado: "EN_CASA" })?.botones.map((b) => b.accion),
      );
    });

    it("el recargo se ofrece en la salida tarde y a quien entró antes; apagado y con motivo si no puede", () => {
      const tarde = { tipo: "SALIDA_TARDE", hora: "10:00", dia: null } as const;
      const entro = { tipo: "ENTRO_ANTES", hora: "14:00", dia: null } as const;
      const con = (
        horario: typeof tarde | typeof entro,
        oferta: Readonly<{ permitida: boolean; motivo: string | null }> | null,
        permiteConsumos = true,
      ) =>
        armarLaReserva(
          {
            ...DATOS,
            habitaciones: [habitacion({ estado: "EN_CASA", horario, permiteConsumos })],
          },
          TODAS,
          { productos: null, clientes: null, cargoALaHabitacion: oferta },
        ).habitaciones.tarjetas[0];
      const enLaSalida = (x: ReturnType<typeof con>) =>
        x?.botones.find((b) => b.accion === "salida")?.cargar;
      const si = { permitida: true, motivo: null };
      expect(enLaSalida(con(tarde, si))?.href).toBe(
        `/ventas/venta-rapida?estadia=e1&reserva=${DATOS.id}`,
      );
      expect(enLaSalida(con(tarde, si))?.cuenta?.texto).toBe("Ver cuenta");
      expect(con(tarde, si)?.cargar).toBeNull();
      expect(con(entro, si)?.cargar?.texto).toBe("Cargar a la habitación");
      expect(enLaSalida(con(entro, si))).toBeUndefined();
      const motivo = "Pedíselo a alguien con el permiso «Cargar consumos».";
      expect(enLaSalida(con(tarde, { permitida: false, motivo }))).toMatchObject({
        href: null,
        motivo,
      });
      expect(enLaSalida(con(tarde, si, false))?.href).toBeNull();
      expect(enLaSalida(con(tarde, null))).toBeUndefined();
    });

    it("el enlace nombra el primer permiso que falte, también los que hacen falta solo para abrir la venta", async () => {
      const sin = (falta: string) =>
        ofertaParaCargar((accion) =>
          Promise.resolve(
            accion === falta
              ? { permitida: false, motivo: `falta ${accion}` }
              : { permitida: true, motivo: null },
          ),
        );
      for (const falta of ["estadias.cargar_consumo", "ventas.ver", "productos.ver"]) {
        expect(await sin(falta)).toEqual({ permitida: false, motivo: `falta ${falta}` });
      }
      expect(await sin("ninguno")).toEqual({ permitida: true, motivo: null });
    });

    it("antes de su fecha la ventana dice primero que no es el día y después, a quien no puede, a quién pedirlo", () => {
      const motivo = "Pedíselo a alguien con el permiso «Reprogramar».";
      const frase = "Todavía no es el día de entrada: primero cambiá la fecha con «Reprogramar».";
      const enCurso = (entrada: string, m: string | null) =>
        tarjeta({ entrada }, m)?.botones.find((b) => b.accion === "entrada")?.avisosEnCurso ?? [];
      const rechazo = "RESERVAS_ENTRADA_ANTES_DE_FECHA";
      expect(enCurso("2026-12-14", motivo)).toEqual([{ frase, resto: motivo, rechazo }]);
      expect(enCurso("2026-12-14", null)).toEqual([{ frase, resto: "", rechazo }]);
      expect(enCurso("2026-12-13", motivo)).toEqual([]);
    });
  });

  it("el aviso del documento sale junto a «Ver cuenta» solo en la habitación que lo trae y solo a quien ve cuentas (DEC-RES-118)", () => {
    const datos = {
      ...DATOS,
      habitaciones: [habitacion({ estado: "EN_CASA", avisarDocumento: true })],
    };
    const cuenta = (ofertas: Partial<OfertasDeLaPantalla>) =>
      armarLaReserva(datos, ofertas).habitaciones.tarjetas[0]?.cuenta;
    expect(cuenta(TODAS)?.aviso).toBe(
      "Falta el documento del cliente. Puede hacer falta para facturar.",
    );
    expect(cuenta({ ...TODAS, verCuenta: false })).toBeNull();
    expect(armarLaReserva(DATOS, TODAS).habitaciones.tarjetas[1]?.cuenta?.aviso).toBeNull();
  });

  describe("aviso al registrar la salida: noches sin precio (dueño, 29/12)", () => {
    const noche = (total: string | null, n: string) => ({
      noche: n,
      total,
      regalable: true,
      conceptos: [],
    });
    const conNoches = (estado: "EN_CASA" | "CONFIRMADA", ...totales: (string | null)[]) => ({
      ...DATOS,
      habitaciones: [
        habitacion({
          estado,
          salidaSiSaleHoy: "2026-12-15",
          precio: {
            noches: totales.map((t, i) => noche(t, `2026-12-1${String(2 + i)}`)),
            total: null,
          },
        }),
      ],
    });
    const aviso = (datos: DatosDeLaReserva, ofertas = TODAS) =>
      armarLaReserva(datos, ofertas).habitaciones.tarjetas[0]?.avisoDeSalida;

    it("dice cuántas, en singular y plural, y no sale si todas tienen precio (también $ 0)", () => {
      expect(aviso(conNoches("EN_CASA", "100.00", null))).toBe(
        "El saldo no incluye 1 noche sin precio.",
      );
      expect(aviso(conNoches("EN_CASA", null, null))).toBe(
        "El saldo no incluye 2 noches sin precio.",
      );
      expect(aviso(conNoches("EN_CASA", "100.00", "0.00"))).toBeNull();
    });

    it("si se va antes, cuenta solo las sin precio que quedan en la estadía", () => {
      const datos = conNoches("EN_CASA", null, null, null);
      const hasta = (salidaSiSaleHoy: string) =>
        aviso({
          ...datos,
          habitaciones: datos.habitaciones.map((h) => ({ ...h, salidaSiSaleHoy })),
        });
      expect(hasta("2026-12-13")).toBe("El saldo no incluye 1 noche sin precio.");
      expect(hasta("2026-12-14")).toBe("El saldo no incluye 2 noches sin precio.");
      expect(hasta("2026-12-12")).toBeNull();
    });

    it("solo junto a «Registrar salida»: sin ese botón no sale, ni sin el precio leído", () => {
      expect(aviso(conNoches("CONFIRMADA", null))).toBeNull();
      expect(aviso(conNoches("EN_CASA", null), { ...TODAS, registrarSalida: false })).toBeNull();
      expect(aviso({ ...DATOS, habitaciones: [habitacion({ estado: "EN_CASA" })] })).toBeNull();
    });
  });

  it("el título lleva el número y el huésped muestra sus datos con los textos del catálogo", () => {
    const r = armarLaReserva(DATOS, TODAS);
    expect(r.titulo).toBe("Reserva N.º 17");
    expect(r.huesped.titulo).toBe("Huésped");
    expect(r.huesped.datos).toEqual([
      { rotulo: "Titular", valor: "Pérez, Ana" },
      { rotulo: "Documento", valor: "DNI 30123456" },
      { rotulo: "Teléfono", valor: "+54 9 299 412-3456" },
      { rotulo: "Email", valor: "ana.perez@correo.com" },
      { rotulo: "Nota", valor: "Llegan tarde, después de las 22." },
    ]);
    expect(r.habitaciones.titulo).toBe("Habitaciones");
  });

  it("solo salen los datos que existen; un documento incompleto no sale; un tipo desconocido sale como se guardó", () => {
    const sin = armarLaReserva(
      {
        ...DATOS,
        huesped: {
          titular: "Pérez, Ana",
          documentoTipo: "DNI",
          documentoNumero: null,
          telefono: null,
          email: null,
          nota: null,
          yaSeAlojo: false,
        },
      },
      TODAS,
    );
    expect(sin.huesped.datos).toEqual([{ rotulo: "Titular", valor: "Pérez, Ana" }]);
    const raro = armarLaReserva(
      { ...DATOS, huesped: { ...DATOS.huesped, documentoTipo: "LC", documentoNumero: "1" } },
      TODAS,
    );
    expect(raro.huesped.datos[1]).toEqual({ rotulo: "Documento", valor: "LC 1" });
    const pasaporte = armarLaReserva(
      { ...DATOS, huesped: { ...DATOS.huesped, documentoTipo: "PASAPORTE" } },
      TODAS,
    );
    expect(pasaporte.huesped.datos[1]?.valor).toBe("Pasaporte 30123456");
  });

  it("una tarjeta por habitación: título, estado, producto, fechas, noches, adultos y menores", () => {
    const [primera, segunda, tercera, cuarta, quinta] = armarLaReserva(DATOS, TODAS).habitaciones
      .tarjetas;
    expect(primera).toMatchObject({
      titulo: "Habitación 101",
      estado: "confirmada",
      textoDelEstado: "Confirmada",
      producto: "Estándar Doble · Doble matrimonial",
      detalle: "Entrada 12/12/2026 · Salida 15/12/2026 · 3 noches · Adultos 2 · Menores 0",
      motivo: null,
    });
    expect(segunda).toMatchObject({ textoDelEstado: "En la casa" });
    expect(segunda?.detalle).toContain("Menores 1");
    expect(tercera).toMatchObject({ textoDelEstado: "Finalizada" });
    expect(tercera?.detalle).toContain("1 noche ·");
    expect(cuarta).toMatchObject({
      estado: "cancelada",
      textoDelEstado: "Cancelada",
      motivo: "Motivo: El huésped avisó que no viaja.",
    });
    expect(quinta).toMatchObject({
      estado: "no_show",
      textoDelEstado: "No se presentó",
      motivo: null,
    });
  });

  it("el producto une lo que se pudo leer (tipo, armado y cama) y se omite si no hay nada", () => {
    const t = (h: Partial<DatosDeLaReserva["habitaciones"][number]>) =>
      armarLaReserva({ ...DATOS, habitaciones: [habitacion(h)] }, {}).habitaciones.tarjetas[0]
        ?.producto;
    expect(t({ cama: "Matrimonial" })).toBe("Estándar Doble · Doble matrimonial · Matrimonial");
    expect(t({ tipo: null, cama: "Matrimonial" })).toBe("Doble matrimonial · Matrimonial");
    expect(t({ tipo: null, armado: null, cama: null })).toBeNull();
  });

  it("una confirmada ofrece entrada, «No se presentó» y «Cancelar»; en la casa, la salida y deshacer; las cerradas, deshacer", () => {
    expect(botonesDe(TODAS, "e1")).toEqual(["entrada", "no_show", "cancelar"]);
    expect(botonesDe(TODAS, "e2")).toEqual(["salida", "deshacer"]);
    for (const id of ["e3", "e4", "e5"]) expect(botonesDe(TODAS, id)).toEqual(["deshacer"]);
    const textos = armarLaReserva(DATOS, TODAS).habitaciones.tarjetas.flatMap((t) =>
      t.botones.map((b) => b.texto),
    );
    expect(textos).toEqual([
      "Registrar entrada",
      "No se presentó",
      "Cancelar",
      "Registrar salida",
      "Deshacer",
      "Deshacer",
      "Deshacer",
      "Deshacer",
    ]);
  });

  it("una cancelada muestra «Ver cuenta» y «Pendiente de resolver» solo si su seña está sin resolver y se pueden ver cuentas", () => {
    const de = (senaPendiente: boolean, verCuenta: boolean) =>
      armarLaReserva(
        {
          ...DATOS,
          habitaciones: [habitacion({ estado: "CANCELADA", senaPendiente })],
        },
        { ...TODAS, verCuenta },
      ).habitaciones.tarjetas[0]?.cuenta;
    expect(de(true, true)?.aviso).toBe("Pendiente de resolver");
    expect(de(false, true)).toBeNull();
    expect(de(true, false)).toBeNull();
  });

  it("con toda la seña retenida o a favor se sigue entrando a la cuenta (ahí se anula), sin el aviso de pendiente", () => {
    const tarjeta = armarLaReserva(
      {
        ...DATOS,
        habitaciones: [
          habitacion({ estado: "CANCELADA", senaPendiente: false, senaResuelta: true }),
        ],
      },
      { ...TODAS, verCuenta: true },
    ).habitaciones.tarjetas[0]?.cuenta;
    expect(tarjeta).toMatchObject({ texto: "Ver cuenta", aviso: null });
  });

  it("«No se presentó» no se ofrece antes del día de la entrada", () => {
    const acciones = (hoy: string) =>
      armarLaReserva({ ...DATOS, jornada: hoy }, TODAS)
        .habitaciones.tarjetas.find((t) => t.id === "e1")
        ?.botones.map((b) => b.accion);
    expect(acciones("2026-12-11")).toEqual(["entrada", "cancelar"]);
    expect(acciones("2026-12-12")).toContain("no_show");
  });

  it("cada botón sale solo con el permiso de SU acción", () => {
    expect(botonesDe({ registrarEntrada: true }, "e1")).toEqual(["entrada"]);
    expect(botonesDe({ noSePresento: true }, "e1")).toEqual(["no_show"]);
    expect(botonesDe({ cancelarEstadia: true }, "e1")).toEqual(["cancelar"]);
    expect(botonesDe({ registrarSalida: true }, "e1")).toEqual([]);
    expect(botonesDe({ registrarSalida: true }, "e2")).toEqual(["salida"]);
    // Deshacer lo último sale con el permiso de haberlo hecho o con el de deshacer lo ajeno.
    expect(botonesDe({ registrarEntrada: true, cancelarEstadia: true }, "e2")).toEqual([
      "deshacer",
    ]);
    expect(botonesDe({ deshacerEstadia: true }, "e2")).toEqual(["deshacer"]);
    expect(botonesDe({ deshacerEstadia: true }, "e1")).toEqual([]);
  });

  it("sin ninguna oferta (solo puede ver, o no se leyeron los permisos): ningún botón", () => {
    for (const id of ["e1", "e2", "e3", "e4", "e5"]) {
      expect(botonesDe({}, id)).toEqual([]);
      expect(
        botonesDe(
          {
            registrarEntrada: false,
            registrarSalida: false,
            noSePresento: false,
            cancelarEstadia: false,
          },
          id,
        ),
      ).toEqual([]);
    }
  });

  it("los textos de la ventana de cancelar son los del catálogo", () => {
    expect(armarLaReserva(DATOS, TODAS).ventana).toEqual({
      cancelar: "Cancelar habitación",
      volver: "Volver",
      cerrar: "Cerrar",
      motivo: "Motivo",
    });
  });

  it("ningún importe llega ni se dibuja", () => {
    const claves = JSON.stringify(Object.keys(DATOS.habitaciones[0] ?? {}));
    expect(claves).not.toContain("importe");
    expect(JSON.stringify(armarLaReserva(DATOS, TODAS))).not.toContain("$");
  });

  it("la dirección de la reserva lleva solo su id", () => {
    expect(rutaDeLaReserva(DATOS.id)).toBe(`/reservas/reserva?id=${DATOS.id}`);
    expect(rutaDeLaReserva("a b&c")).toBe("/reservas/reserva?id=a%20b%26c");
  });
});

describe("el aviso «Este huésped ya se alojó antes» y «Crear cliente a partir de este huésped» (DEC-RES-048)", () => {
  const RECURRENTE: DatosDeLaReserva = { ...DATOS, huesped: { ...DATOS.huesped, yaSeAlojo: true } };
  const aviso = (datos: DatosDeLaReserva, ofertas: Partial<OfertasDeLaPantalla>) =>
    armarLaReserva(datos, ofertas).aviso;
  const dirigido = (href: string) => new URL(href, "https://pedernal.test");

  it("sin que el huésped haya estado antes no hay aviso ni botón, con todos los permisos", () => {
    expect(aviso(DATOS, TODAS)).toBeNull();
  });

  it("con el huésped recurrente sale el aviso con su texto aprobado y el botón con el texto nuevo", () => {
    expect(aviso(RECURRENTE, TODAS)).toMatchObject({
      texto: "Este huésped ya se alojó antes",
      crearCliente: { texto: "Crear cliente a partir de este huésped" },
    });
  });

  it("el botón lleva a Clientes precargado con el titular ENTERO en «Nombre» (sin partir por coma), el documento, el teléfono y el correo, y vuelve a la página de vincular", () => {
    const href = aviso(RECURRENTE, TODAS)?.crearCliente?.href ?? "";
    const url = dirigido(href);
    expect(url.pathname).toBe("/clientes/nuevo");
    expect(Object.fromEntries(url.searchParams.entries())).toEqual({
      volver: `${RUTA_DE_VINCULAR_CLIENTE}?reservaId=${DATOS.id}`,
      nombre: "Pérez, Ana",
      documentoTipo: "DNI",
      documentoNumero: "30123456",
      telefono: "+54 9 299 412-3456",
      email: "ana.perez@correo.com",
      rol: "cliente",
    });
    // Lo que Clientes lee de esa dirección: lo mismo, validado; y la ruta de vuelta es una de las que acepta.
    const leido = leerLaPrecarga(Object.fromEntries(url.searchParams.entries()));
    expect(leido).toEqual({
      nombre: "Pérez, Ana",
      documentoTipo: "DNI",
      documentoNumero: "30123456",
      telefono: "+54 9 299 412-3456",
      email: "ana.perez@correo.com",
    });
    expect(rutaDeVueltaValida(url.searchParams.get("volver"))).toBe(
      `${RUTA_DE_VINCULAR_CLIENTE}?reservaId=${DATOS.id}`,
    );
  });

  it("el documento, el teléfono y el correo van solo si la estadía los tiene", () => {
    const datos: DatosDeLaReserva = {
      ...RECURRENTE,
      huesped: {
        ...RECURRENTE.huesped,
        documentoTipo: "DNI",
        documentoNumero: null,
        telefono: null,
        email: null,
      },
    };
    const url = dirigido(aviso(datos, TODAS)?.crearCliente?.href ?? "");
    expect([...url.searchParams.keys()].sort()).toEqual(["nombre", "rol", "volver"]);
  });

  it.each([
    ["sin editar la estadía", { editarEstadia: false }],
    ["sin permiso de Clientes para crear", { crearCliente: false }],
    ["sin ninguno de los dos", { editarEstadia: false, crearCliente: false }],
    ["sin que el servidor haya mandado las ofertas", {}],
  ] as const)("%s: el aviso queda y el botón NO se dibuja (sin texto nuevo)", (_caso, cambio) => {
    const ofertas =
      cambio === undefined || Object.keys(cambio).length === 0 ? {} : { ...TODAS, ...cambio };
    expect(aviso(RECURRENTE, ofertas)).toEqual({
      texto: "Este huésped ya se alojó antes",
      crearCliente: null,
    });
  });

  it("si todas las habitaciones ya tienen cliente, el botón no se ofrece (el aviso sí)", () => {
    const vinculada: DatosDeLaReserva = {
      ...RECURRENTE,
      habitaciones: RECURRENTE.habitaciones.map((h) => ({ ...h, conCliente: true })),
    };
    expect(aviso(vinculada, TODAS)?.crearCliente).toBeNull();
    expect(aviso(vinculada, TODAS)?.texto).toBe("Este huésped ya se alojó antes");
  });

  it("alcanza con que UNA habitación no tenga cliente para ofrecerlo", () => {
    const parcial: DatosDeLaReserva = {
      ...RECURRENTE,
      habitaciones: RECURRENTE.habitaciones.map((h, i) => ({ ...h, conCliente: i !== 2 })),
    };
    expect(aviso(parcial, TODAS)?.crearCliente?.texto).toBe(
      "Crear cliente a partir de este huésped",
    );
  });
});

describe("modificar una habitación (DEC-RES-049)", () => {
  const H101 = "a0000000-0000-4000-8000-000000000101";
  const PRODUCTOS = [
    {
      id: H101,
      nombre: "101",
      tipo: "Estándar Doble",
      productos: [
        {
          id: "arm-matri",
          nombre: "Doble matrimonial",
          plazas: 2,
          camas: [{ id: "cama-m", nombre: "Matrimonial", descripcion: "1 cama de dos plazas" }],
        },
        {
          id: "arm-twin",
          nombre: "Doble twin",
          plazas: 2,
          camas: [
            { id: "cama-t", nombre: "Twin", descripcion: "2 camas de una plaza" },
            { id: "cama-s", nombre: "Dos singles", descripcion: "2 camas separadas" },
          ],
        },
      ],
    },
  ];
  const CLIENTES = [
    { id: "p-activo", nombre: "Agencia Patagonia Tur SRL", activo: true },
    { id: "p-baja", nombre: "Minera del Sur SA", activo: false },
  ];
  const EXTRAS = { productos: PRODUCTOS, clientes: CLIENTES };
  const TODO: Partial<OfertasDeLaPantalla> = { ...TODAS, reprogramarEstadia: true };
  const tarjetaDe = (
    id: string,
    ofertas: Partial<OfertasDeLaPantalla> = TODO,
    extras: Parameters<typeof armarLaReserva>[2] = EXTRAS,
    datos: DatosDeLaReserva = DATOS,
  ) => {
    const t = armarLaReserva(datos, ofertas, extras).habitaciones.tarjetas.find((x) => x.id === id);
    if (t === undefined) throw new Error(id);
    return t;
  };
  const partes = (id: string, ofertas?: Partial<OfertasDeLaPantalla>) =>
    Object.entries(tarjetaDe(id, ofertas).modificar)
      .filter(([, v]) => v !== null)
      .map(([k]) => k);

  it("solo una habitación abierta (confirmada o en la casa) se modifica; finalizada, cancelada y no se presentó, nada", () => {
    expect(partes("e1")).toEqual(["editar", "reprogramar", "producto", "cliente"]);
    expect(partes("e2")).toEqual(["editar", "reprogramar", "producto", "cliente"]);
    for (const id of ["e3", "e4", "e5"]) expect(partes(id)).toEqual([]);
  });

  it("cada parte con SU permiso: editar, producto y cliente con editarEstadia; reprogramar con reprogramarEstadia; sin ninguno, nada", () => {
    expect(partes("e1", {})).toEqual([]);
    expect(partes("e1", { reprogramarEstadia: true })).toEqual(["reprogramar"]);
    expect(partes("e1", { editarEstadia: true })).toEqual(["editar", "producto", "cliente"]);
  });

  it("sin productos leídos de esa habitación no se ofrece «Cambiar producto»; sin clientes activos leídos, ni «Vincular cliente»", () => {
    const sin = tarjetaDe("e1", TODO, { productos: null, clientes: null }).modificar;
    expect(sin.producto).toBeNull();
    expect(sin.cliente).toBeNull();
    const otraHabitacion = tarjetaDe("e1", TODO, {
      productos: [{ ...PRODUCTOS[0]!, id: "otra" }],
      clientes: [{ ...CLIENTES[1]! }],
    }).modificar;
    expect(otraHabitacion.producto).toBeNull();
    expect(otraHabitacion.cliente).toBeNull();
  });

  it("«Vincular cliente» ofrece solo los activos y no sale si la habitación ya tiene cliente; el vinculado se nombra en la tarjeta", () => {
    expect(tarjetaDe("e1").modificar.cliente).toEqual({
      opciones: [{ valor: "p-activo", etiqueta: "Agencia Patagonia Tur SRL" }],
    });
    const datos = { ...DATOS, habitaciones: [habitacion({ parteId: "p-baja", conCliente: true })] };
    const t = tarjetaDe("e1", TODO, EXTRAS, datos);
    expect(t.modificar.cliente).toBeNull();
    expect(t.cliente).toBe("Cliente: Minera del Sur SA");
    expect(tarjetaDe("e1").cliente).toBeNull();
  });

  it("«Editar» trae los datos de ESA habitación como texto, sin importe; un tipo de documento que no se ofrece se agrega con su valor (nunca se pierde)", () => {
    const editar = tarjetaDe("e1").modificar.editar;
    expect(editar).toMatchObject({
      titular: "Pérez, Ana",
      telefono: "+54 9 299 412-3456",
      documentoTipo: "DNI",
      documentoNumero: "30123456",
      adultos: "2",
      menores: "0",
    });
    expect(Object.keys(editar ?? {})).not.toContain("importePactado");
    expect(editar?.tiposDeDocumento.map((t) => t.valor)).toEqual(["DNI", "CUIT", "PASAPORTE"]);
    const datos = { ...DATOS, habitaciones: [habitacion({ documentoTipo: "CDI" })] };
    expect(
      tarjetaDe("e1", TODO, EXTRAS, datos).modificar.editar?.tiposDeDocumento.map((t) => t.valor),
    ).toEqual(["DNI", "CUIT", "PASAPORTE", "CDI"]);
  });

  it("«Reprogramar»: confirmada, entrada libre desde hoy (o desde la que ya tiene si es anterior); en la casa, la entrada fija y la salida después de hoy", () => {
    expect(tarjetaDe("e1").modificar.reprogramar).toEqual({
      entrada: "2026-12-12",
      salida: "2026-12-15",
      entradaFija: false,
      minimoDeEntrada: "2026-12-12",
      minimoDeSalida: null,
    });
    const futura = {
      ...DATOS,
      habitaciones: [habitacion({ entrada: "2026-12-20", salida: "2026-12-22" })],
    };
    expect(tarjetaDe("e1", TODO, EXTRAS, futura).modificar.reprogramar?.minimoDeEntrada).toBe(
      "2026-12-13",
    );
    expect(tarjetaDe("e2").modificar.reprogramar).toMatchObject({
      entradaFija: true,
      minimoDeSalida: "2026-12-14",
    });
  });

  it("«Cambiar producto»: los productos que ESA habitación admite con las etiquetas de «Cargar reserva»; arranca con el armado y la cama que tiene", () => {
    const datos = {
      ...DATOS,
      habitaciones: [habitacion({ armadoId: "arm-twin", camaId: "cama-t" })],
    };
    expect(tarjetaDe("e1", TODO, EXTRAS, datos).modificar.producto).toEqual({
      armadoId: "arm-twin",
      camaId: "cama-t",
      productos: [
        {
          id: "arm-matri",
          etiqueta: "Habitación Estándar Doble Doble matrimonial",
          camas: [{ id: "cama-m", etiqueta: "Matrimonial (1 cama de dos plazas)" }],
        },
        {
          id: "arm-twin",
          etiqueta: "Habitación Estándar Doble Doble twin",
          camas: [
            { id: "cama-t", etiqueta: "Twin (2 camas de una plaza)" },
            { id: "cama-s", etiqueta: "Dos singles (2 camas separadas)" },
          ],
        },
      ],
    });
  });

  it("la tarjeta nombra al titular de ESA habitación solo si no es el del grupo «Huésped», y lleva su versión", () => {
    expect(tarjetaDe("e1").titular).toBeNull();
    const datos = {
      ...DATOS,
      habitaciones: [habitacion({}), habitacion({ id: "e2", titular: "Gómez, Luis", version: 4 })],
    };
    const t = tarjetaDe("e2", TODO, EXTRAS, datos);
    expect(t.titular).toBe("Titular: Gómez, Luis");
    expect(t.version).toBe(4);
  });

  it("los textos de modificar son los del catálogo (los nuevos de DEC-RES-049 y los ya aprobados)", () => {
    expect(armarLaReserva(DATOS, TODO).modificar).toMatchObject({
      editar: "Editar",
      reprogramar: "Reprogramar",
      cambiarProducto: "Cambiar producto",
      vincularCliente: "Vincular cliente",
      vincularConfirmar: "¿Vincular a {nombre}? No se puede deshacer.",
      guardar: "Guardar",
      volver: "Volver",
      cliente: "Cliente",
      producto: "Producto",
      cama: "Cama",
    });
  });
});

describe("«Permite cargar consumos a la habitación» (DEC-RES-110)", () => {
  const de = (
    permiteConsumos: boolean,
    ofertas: Partial<OfertasDeLaPantalla>,
    estado = "EN_CASA",
  ) =>
    armarLaReserva(
      {
        ...DATOS,
        habitaciones: [{ ...habitacion({}), permiteConsumos, estado: estado as "EN_CASA" }],
      },
      ofertas,
    ).habitaciones.tarjetas[0]?.consumos ?? null;

  it("en «sí» lo apaga quien edita estadías; en «no» solo lo prende quien tiene el permiso propio", () => {
    expect(de(true, { editarEstadia: true })).toEqual({
      texto: "Permite cargar consumos a la habitación",
      permite: true,
      cambio: "no_permitir",
      falta: null,
    });
    expect(de(false, { editarEstadia: true })).toMatchObject({ permite: false, cambio: null });
    expect(de(false, { editarEstadia: true, habilitarConsumos: true })).toMatchObject({
      cambio: "permitir",
    });
    expect(de(true, { habilitarConsumos: true })).toMatchObject({ cambio: null });
  });

  it("dice que falta el documento solo si lo que impide cargar es el cliente; lleva a su ficha a quien puede editarlo", () => {
    const falta = (motivoSinConsumos: string | null, ofertas: Partial<OfertasDeLaPantalla> = {}) =>
      armarLaReserva(
        {
          ...DATOS,
          habitaciones: [
            {
              ...habitacion({}),
              permiteConsumos: true,
              motivoSinConsumos,
              parteId: motivoSinConsumos === "SIN_CLIENTE" ? null : "c-1",
              estado: "EN_CASA" as const,
            },
          ],
        },
        { editarEstadia: true, ...ofertas },
      ).habitaciones.tarjetas[0]?.consumos?.falta ?? null;
    const texto = "Todavía no se pueden cargar consumos: falta el documento del cliente.";
    expect(falta("SIN_CLIENTE")).toEqual({ texto, href: null, sinPermiso: false });
    expect(falta("SIN_DOCUMENTO")).toEqual({ texto, href: null, sinPermiso: true });
    expect(falta("SIN_DOCUMENTO", { editarCliente: true })).toEqual({
      texto,
      href: "/clientes/c-1",
      sinPermiso: false,
    });
    expect(falta("NO_ES_DEL_HUESPED")).toBeNull();
    expect(falta(null)).toBeNull();
  });

  it("no se muestra sin permiso para ninguno de los dos sentidos ni en una estadía cerrada", () => {
    expect(de(true, {})).toBeNull();
    expect(de(true, { editarEstadia: true, habilitarConsumos: true }, "FINALIZADA")).toBeNull();
  });
});

describe("registrar la salida con saldo sin cobrar (DEC-RES-174)", () => {
  const salidaDe = (extras: Partial<Parameters<typeof armarLaReserva>[2]> = {}) =>
    armarLaReserva(DATOS, TODAS, {
      productos: null,
      clientes: null,
      cobroEnElPlan: true,
      cobro: { permitida: true, motivo: null },
      saldosAlSalir: { e2: { saldo: "200.00" } },
      ...extras,
    })
      .habitaciones.tarjetas.find((t) => t.id === "e2")
      ?.botones.find((b) => b.accion === "salida");

  it("avisa el importe, lleva al cobro y liga lo visto; sin saldo, la salida de siempre", () => {
    expect(salidaDe()?.saldo).toMatchObject({
      aviso: "Queda un saldo de $ 200,00.",
      confirmar: "Registrar la salida igual",
      visto: "200.00",
      cobrar: { texto: "Cobrar ahora" },
      motivo: null,
    });
    expect(salidaDe({ saldosAlSalir: {} })?.saldo).toBeUndefined();
  });
  it("sin poder ver cuentas avisa sin importe", () => {
    expect(salidaDe({ saldosAlSalir: { e2: { saldo: null } } })?.saldo).toMatchObject({
      aviso: "Queda un saldo sin cobrar.",
      visto: "SIN_IMPORTE",
    });
  });
  it("sin poder cobrar dice por qué y a quién pedírselo; fuera del plan, también", () => {
    const motivo = "Pedíselo a alguien con el permiso «Registrar cobros».";
    expect(salidaDe({ cobro: { permitida: false, motivo } })?.saldo).toMatchObject({
      cobrar: null,
      motivo,
    });
    const fuera = salidaDe({ cobroEnElPlan: false, cobro: null })?.saldo;
    expect(fuera?.cobrar).toBeNull();
    expect(fuera?.motivo).toBe(
      "Desde acá no se puede cobrar: el plan de la empresa no lo incluye. Pedíselo al dueño de la cuenta.",
    );
  });
});

describe("al registrar la entrada: bloqueos por horas o sin fin", () => {
  const boton = (
    bloqueosAlEntrar: NonNullable<ReturnType<typeof habitacion>["bloqueosAlEntrar"]>,
  ) =>
    armarLaReserva(
      { ...DATOS, habitaciones: [habitacion({ bloqueosAlEntrar })] },
      TODAS,
    ).habitaciones.tarjetas[0]?.botones.find((b) => b.accion === "entrada");
  const de = (
    estado: "EN_CURSO" | "TERMINADO" | "PROGRAMADO",
    extra: Readonly<{ motivo?: string; sinFin?: boolean }> = {},
  ) => ({
    desde: "2026-12-13",
    hasta: extra.sinFin === true ? "2200-12-31" : "2026-12-13",
    horaDesde: "10:00",
    horaHasta: extra.sinFin === true ? null : "16:00",
    sinFin: extra.sinFin === true,
    motivo: extra.motivo ?? "Limpieza.",
    estado,
  });

  it("en curso: la frase del rechazo aparte de cuándo termina y el motivo; el botón sigue", () => {
    const b = boton([de("EN_CURSO")]);
    expect(b?.avisos).toEqual([]);
    expect(b?.avisosEnCurso).toEqual([
      {
        frase:
          "La habitación está bloqueada. Cambiá de habitación, o pedile a un gerente que levante el bloqueo.",
        resto: "Termina el 13/12/2026 a las 16:00. Limpieza.",
      },
    ]);
    expect(boton([de("EN_CURSO", { sinFin: true, motivo: "" })])?.avisosEnCurso?.[0]?.resto).toBe(
      "Sin fecha de fin.",
    );
  });

  it("terminado nombra el bloqueo; programado dice desde y hasta; sin motivo no van los dos puntos", () => {
    const avisos = boton([
      de("TERMINADO"),
      de("TERMINADO", { motivo: "" }),
      de("PROGRAMADO"),
      de("PROGRAMADO", { sinFin: true }),
      de("PROGRAMADO", { sinFin: true, motivo: "" }),
    ])?.avisos;
    expect(avisos).toEqual([
      "El bloqueo terminó el 13/12/2026 a las 16:00: Limpieza.",
      "El bloqueo terminó el 13/12/2026 a las 16:00.",
      "La habitación está bloqueada del 13/12/2026 10:00 al 13/12/2026 16:00: Limpieza.",
      "La habitación está bloqueada desde el 13/12/2026 10:00, sin fecha de fin: Limpieza.",
      "La habitación está bloqueada desde el 13/12/2026 10:00, sin fecha de fin.",
    ]);
  });
});

describe("lo facturado a cuenta al registrar la salida", () => {
  const salidaDe = (extras: Partial<Parameters<typeof armarLaReserva>[2]>) =>
    armarLaReserva(DATOS, TODAS, { productos: null, clientes: null, ...extras })
      .habitaciones.tarjetas.find((t) => t.id === "e2")
      ?.botones.find((b) => b.accion === "salida");
  const saldo = { saldosAlSalir: { e2: { saldo: "200.00" } } };

  it("con importe, el texto del folio y la suma al lado; sin nada a cuenta, no hay línea", () => {
    const conLinea = salidaDe({ ...saldo, aCuentaAlSalir: { e2: { importe: "3000.00" } } });
    expect(conLinea?.aCuenta).toEqual({
      texto: "Facturado a cuenta: pendiente",
      importe: "$ 3.000,00",
    });
    // No cambia lo que se confirma.
    expect(conLinea?.saldo).toEqual(salidaDe(saldo)?.saldo);
    expect(salidaDe(saldo)?.aCuenta).toBeUndefined();
  });
  it("sin ver cuentas corrientes: «El resto está a cuenta» solo si arriba hay saldo; si no, el mismo texto sin importe", () => {
    const aCuentaAlSalir = { e2: { importe: null } };
    expect(salidaDe({ ...saldo, aCuentaAlSalir })?.aCuenta).toEqual({
      texto: "El resto está a cuenta",
      importe: null,
    });
    const solo = salidaDe({ aCuentaAlSalir });
    expect(solo?.aCuenta).toEqual({ texto: "Facturado a cuenta: pendiente", importe: null });
    expect(solo?.saldo).toBeUndefined();
  });
});

describe("el aviso al editar personas con precio pactado", () => {
  const conPrecio = (total: string | null): DatosDeLaReserva => ({
    ...DATOS,
    habitaciones: [
      habitacion({
        precio: {
          noches: [{ noche: "2026-12-12", total, regalable: false, conceptos: [] }],
          total,
        },
      }),
    ],
  });
  const aviso = (datos: DatosDeLaReserva, ajustarPrecio: boolean) =>
    armarLaReserva(datos, { ...TODAS, ajustarPrecio }).habitaciones.tarjetas[0]?.modificar.editar
      ?.avisoDePrecio;

  it("solo con precio pactado, y dice cómo corregirlo según el permiso", () => {
    expect(aviso(conPrecio(null), true)).toBeNull();
    expect(aviso(conPrecio("100.00"), true)).toBe(
      "El precio pactado no cambia al guardar. Podés dejarlo así o corregirlo en el precio de la habitación.",
    );
    expect(aviso(conPrecio("100.00"), false)).toContain("«Ajustar el precio pactado»");
  });
});
