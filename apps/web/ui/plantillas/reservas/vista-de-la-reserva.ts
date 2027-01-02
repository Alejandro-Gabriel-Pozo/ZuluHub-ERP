/**
 * Lo que la pantalla «Reserva» dibuja (maqueta v1 del dueño; DEC-RES-046), ya con todo resuelto: textos, estados y qué botones lleva cada habitación. Lo arma `modelo-de-la-reserva.ts` (puro, sin React)
 * y lo consumen `PantallaDeLaReserva.tsx` y `AccionesDeLaHabitacion.cliente.tsx`. Este archivo no importa el vocabulario: el navegador lo carga entero. Las pruebas están en
 * `test/web/modelo-de-la-reserva.test.ts`.
 */
import type { TextosDelConsejo } from "./modelo-del-consejo";
import type { ErrorPublico } from "../../../../../src/capacidades/experiencia/respuesta";
import type { LineaArmada } from "./modelo-del-folio";

export type EstadoDeLaTarjeta = "confirmada" | "en_casa" | "finalizada" | "cancelada" | "no_show";

/** Las acciones de recepción de una habitación. */
export type AccionDeLaHabitacion = "entrada" | "salida" | "no_show" | "cancelar" | "deshacer";

export type CargarALaHabitacion = Readonly<{
  texto: string;
  /** `null`: apagado, con su `motivo`. */
  href: string | null;
  motivo: string | null;
  cuenta: Readonly<{ texto: string; href: string }> | null;
}>;

export type BotonDeLaHabitacion = Readonly<{
  /** Solo en «Registrar salida» con salida tarde: cargar el recargo antes de irse. */
  cargar?: CargarALaHabitacion | undefined;
  accion: AccionDeLaHabitacion;
  texto: string;
  /** Lo que se pregunta antes de hacerlo (y, al deshacer, qué se deshace); ya con el nombre. */
  pregunta?: string | undefined;
  /** Solo en «Registrar entrada»: lo bloqueado de la habitación; avisa y deja seguir. */
  avisos?: readonly string[] | undefined;
  /** Los que impiden la entrada: `frase` es la misma del rechazo del servidor, y con él a la vista no se repite. */
  avisosEnCurso?:
    | readonly Readonly<{
        frase: string;
        resto: string;
        /** El rechazo que ya dice la frase; sin él, el del bloqueo. */
        rechazo?: string | undefined;
      }>[]
    | undefined;
  /** Solo en «Deshacer» y si la persona puede verla: la cuenta, para anular lo de la seña. */
  cuenta?: Readonly<{ texto: string; href: string }> | undefined;
  /** Solo en «Registrar salida» y si queda algo sin cobrar. */
  saldo?: SaldoDeLaSalida | undefined;
  /** Solo en «Registrar salida»: lo que está a cuenta de otro y sin cobrar. Informa, no cambia la confirmación. */
  aCuenta?: Readonly<{ texto: string; importe: string | null }> | undefined;
}>;

export type SaldoDeLaSalida = Readonly<{
  /** «Queda un saldo de $ X.» (sin importe para quien no puede ver cuentas). */
  aviso: string;
  /** El botón que sale igual. */
  confirmar: string;
  /** Lo que la página liga a la acción: el importe visto o `SIN_IMPORTE`. */
  visto: string;
  cobrar: Readonly<{ texto: string; href: string }> | null;
  /** Por qué no está «Cobrar ahora» y quién lo resuelve. */
  motivo: string | null;
}>;

export type DatoDelHuesped = Readonly<{ rotulo: string; valor: string }>;

type Opcion = Readonly<{ valor: string; etiqueta: string }>;

/** Un producto que ESA habitación admite, con sus camas (las mismas etiquetas que «Cargar reserva»). */
type ProductoDeLaHabitacion = Readonly<{
  id: string;
  etiqueta: string;
  camas: readonly Readonly<{ id: string; etiqueta: string }>[];
}>;

/**
 * Modificar una habitación abierta (DEC-RES-049): cada parte sale solo con el permiso de SU acción (y lo que necesita para ofrecerse); `null`, no se dibuja. Los valores iniciales son los de la estadía
 * (texto: los números de personas viajan como texto). La versión es la que se vio: la página la liga con cada acción.
 */
export type ModificarLaHabitacion = Readonly<{
  editar: Readonly<{
    /** Para el aviso por capacidad. */
    habitacionId: string;
    entrada: string;
    salida: string;
    /** El aviso de que el precio pactado no cambia, con su salida; `null` si no hay precio pactado. */
    avisoDePrecio: string | null;
    titular: string;
    telefono: string;
    email: string;
    documentoTipo: string;
    documentoNumero: string;
    adultos: string;
    menores: string;
    /** Los tipos que se ofrecen; el de la estadía, si no es uno de ellos, también (con su valor guardado). */
    tiposDeDocumento: readonly Opcion[];
  }> | null;
  reprogramar: Readonly<{
    entrada: string;
    salida: string;
    /** Con el huésped en la casa la entrada no se mueve: sale apagada y no viaja. */
    entradaFija: boolean;
    /** El primer día que se ofrece para la entrada (hoy, o la entrada que ya tiene si es anterior). */
    minimoDeEntrada: string;
    /** Con el huésped en la casa, la salida va después de hoy. `null`: el día después de la entrada elegida. */
    minimoDeSalida: string | null;
  }> | null;
  producto: Readonly<{
    armadoId: string;
    camaId: string;
    productos: readonly ProductoDeLaHabitacion[];
  }> | null;
  /** Los clientes activos para elegir. */
  cliente: Readonly<{ opciones: readonly Opcion[] }> | null;
}>;

/** El precio de una habitación, ya con formato (DEC-RES-082). */
export type NocheDeLaTarjeta = Readonly<{
  /** `AAAA-MM-DD`: la clave con la que la página liga sus acciones. */
  noche: string;
  fecha: string;
  importe: string;
  /** Los conceptos de la noche, con su importe en texto decimal. */
  conceptos: readonly Readonly<{ id: string; nombre: string; importe: string }>[];
  editar: boolean;
  quitar: boolean;
  copiar: boolean;
  cortesia: boolean;
}>;

/** El reparto de un total escrito a mano, como lo calculó el servidor. */
export type RepartoParaLaVentana =
  | Readonly<{
      tipo: "REPARTO";
      /** Viaja con «Guardar»: si ya no es lo que quedaría, no se guarda. */
      visto: readonly Readonly<{ noche: string; total: string }>[];
      noches: readonly Readonly<{ fecha: string; importe: string }>[];
      totalParaMostrar: string;
    }>
  | Readonly<{ tipo: "CERO" }>
  | Readonly<{ tipo: "ERROR"; error: ErrorPublico }>;

export type VerElReparto = (total: string) => Promise<RepartoParaLaVentana>;

/** «Poner precio» a las noches sin precio: el botón con su ventana, o el motivo por el que no se puede y quién lo resuelve. */
export type PonerPrecioDeLaTarjeta =
  | Readonly<{
      tipo: "AVISO";
      aviso: string;
      /** Para quien puede resolverlo. */
      enlace?: Readonly<{ texto: string; href: string }> | undefined;
    }>
  | Readonly<{
      tipo: "VENTANA";
      abrir: string;
      rotuloDeTarifas: string;
      /** Las tarifas y, si la persona puede y hay concepto, «A mano» (valor `""`). */
      opciones: readonly Readonly<{ valor: string; etiqueta: string }>[];
      /** Lo que va a quedar con cada tarifa, noche por noche. */
      tarifas: readonly Readonly<{
        tarifaId: string;
        /** Cada noche con su importe en texto decimal: viaja ligado para que el servidor compruebe que nada cambió. */
        visto: readonly Readonly<{ noche: string; total: string }>[];
        noches: readonly Readonly<{ fecha: string; importe: string }>[];
        totalParaMostrar: string;
      }>[];
      aMano: boolean;
      etiquetaDelTotal: string;
      /** «1 noche» o «3 noches»: cuántas se van a pactar a mano. */
      noches: string;
      /** Lo que se dice si el total escrito deja una noche en $ 0. */
      cero: string;
      /** Que no hay tarifa que sirva y que se puede escribir a mano. */
      nota: string | null;
      /** Después de la salida se exige el porqué (DEC-RES-123 y 124). */
      pideMotivo?: boolean;
    }>;

export type TextosDelPrecio = Readonly<{
  editar: string;
  quitar: string;
  copiar: string;
  cortesia: string;
  importe: string;
  total: string;
  motivo: string;
  guardar: string;
  volver: string;
  cerrar: string;
}>;

export type PrecioDeLaTarjeta = Readonly<{
  titulo: string;
  noches: readonly NocheDeLaTarjeta[];
  poner: PonerPrecioDeLaTarjeta | null;
  textos: TextosDelPrecio;
  total: Readonly<{ rotulo: string; importe: string }>;
}>;

/** El «sí o no» de cargar consumos: cómo está y adónde lo puede llevar esta persona (`null`: solo lo ve). */
export type ConsumosDeLaTarjeta = Readonly<{
  texto: string;
  permite: boolean;
  cambio: "no_permitir" | "permitir" | null;
  /** Encendido pero todavía sin poder cargar: qué falta completar (lo decide el servidor). */
  falta: Readonly<{
    texto: string;
    /** La ficha del cliente, para completar el documento; `null` si no hay cliente o la persona no puede editarlo. */
    href: string | null;
    /** Hay cliente pero la persona no puede editarlo: se dice a quién pedirlo. */
    sinPermiso: boolean;
  }> | null;
}>;

export type TarjetaDeLaReserva = Readonly<{
  /** Solo en una estadía abierta y para quien puede cambiarlo en algún sentido. */
  consumos?: ConsumosDeLaTarjeta | null | undefined;
  /** «Ver cuenta», con su dirección; `null` si no se ofrece. */
  cuenta?: Readonly<{ texto: string; href: string; aviso?: string | null }> | null | undefined;
  /** «Registrar cobro»: con `href` lleva a la hoja; sin él va apagado con el `motivo`. */
  cobro?:
    Readonly<{ texto: string; href: string | null; motivo: string | null }> | null | undefined;
  precio: PrecioDeLaTarjeta | null;
  /** Solo en una finalizada, cancelada o no presentada cuyo folio se pudo leer: por qué sigue abierto, o «Saldada». */
  folio?: readonly LineaArmada[] | null | undefined;
  /** El id de la estadía. */
  id: string;
  /** «Habitación 101». */
  titulo: string;
  estado: EstadoDeLaTarjeta;
  /** Solo el día en que entró antes de hora: cargar el recargo. */
  cargar?: CargarALaHabitacion | null | undefined;
  /** «Confirmada», «En la casa», «Finalizada», «Cancelada» o «No se presentó». */
  textoDelEstado: string;
  /** «Estándar Doble · Doble matrimonial»; `null` si no se pudo leer ni el tipo, ni el armado, ni la cama. */
  producto: string | null;
  /** «Entrada 12/12/2026 · Salida 15/12/2026 · 3 noches · Adultos 2 · Menores 0». */
  detalle: string;
  /** «Motivo: …» en una cancelada; `null` en las demás. */
  motivo: string | null;
  /** Solo las acciones que la persona puede hacer y que el estado permite. */
  botones: readonly BotonDeLaHabitacion[];
  /** «El saldo no incluye {noches} sin precio.», junto a «Registrar salida»; avisa y no traba. */
  avisoDeSalida?: string | null | undefined;
  /** «Titular: …» si el de esta habitación no es el de la primera (el del grupo «Huésped»); si no, `null`. */
  titular: string | null;
  /** «Cliente: …» si la habitación tiene un cliente vinculado que se pudo nombrar; si no, `null`. */
  cliente: string | null;
  /** La versión de la estadía que se ve: la página la liga con cada cambio. */
  version: number;
  modificar: ModificarLaHabitacion;
}>;

/** Los textos de las ventanas de modificar una habitación, ya resueltos una vez. `noche`, `noches` y `vincularConfirmar` traen sus marcadores (`{n}`, `{nombre}`). */
export type TextosDeModificar = Readonly<{
  consejo: TextosDelConsejo;
  editar: string;
  reprogramar: string;
  cambiarProducto: string;
  vincularCliente: string;
  vincularConfirmar: string;
  guardar: string;
  volver: string;
  cerrar: string;
  titular: string;
  telefono: string;
  email: string;
  tipoDeDocumento: string;
  numeroDeDocumento: string;
  adultos: string;
  menores: string;
  entrada: string;
  salida: string;
  noche: string;
  noches: string;
  producto: string;
  cama: string;
  sinElegir: string;
  cliente: string;
}>;

export type TextosDeLaVentanaDeCancelar = Readonly<{
  /** «Cancelar»: abre la ventana y la confirma. */
  cancelar: string;
  volver: string;
  cerrar: string;
  motivo: string;
}>;

/** El aviso «Este huésped ya se alojó antes» de la ficha, con la acción de crear el cliente solo si se ofrece (permisos y vínculos); `href` ya lleva el formulario precargado y la ruta de vuelta. */
export type AvisoDelHuesped = Readonly<{
  texto: string;
  /** Un segundo renglón, cuando hay dos avisos del huésped. */
  detalle?: string;
  crearCliente: Readonly<{ texto: string; href: string }> | null;
}>;

/** El documento del titular ya es de una ficha: se propone vincularla; si está desactivada, se dice quién la activa. */
export type FichaDelTitular =
  | Readonly<{
      tipo: "VINCULAR";
      /** Con qué cliente: la página la liga con la acción. */
      parteId: string;
      /** «Vincular cliente»: abre la ventana, la titula y confirma. */
      vincular: string;
      /** «¿Vincular a {nombre}? No se puede deshacer.», ya con el nombre. */
      pregunta: string;
      /** «Habitación 101»…: las que van a quedar vinculadas. */
      habitaciones: readonly string[];
      volver: string;
      cerrar: string;
    }>
  | Readonly<{ tipo: "DESACTIVADA"; texto: string }>;

export type ReservaArmada = Readonly<{
  /** «Reserva N.º 17». */
  titulo: string;
  /** «Huésped» y sus datos (solo los que existen). */
  huesped: Readonly<{ titulo: string; datos: readonly DatoDelHuesped[] }>;
  /** `null` si el huésped no se alojó antes (o no se pudo saber). */
  aviso: AvisoDelHuesped | null;
  /** `null` si ninguna ficha tiene el documento del titular, o todas las habitaciones ya tienen cliente. */
  ficha: FichaDelTitular | null;
  /** «Habitaciones» y una tarjeta por habitación. */
  habitaciones: Readonly<{ titulo: string; tarjetas: readonly TarjetaDeLaReserva[] }>;
  ventana: TextosDeLaVentanaDeCancelar;
  modificar: TextosDeModificar;
}>;
