# Textos y pantallas declarados

Movido literal desde CLAUDE.md el 22/12/2026. Por ahora el texto también sigue en CLAUDE.md, que es el que manda.

- **Lo que el dueño no aprobó lleva su fuente, y todo texto y toda pantalla están declarados.** Todo texto que ve el cliente se declara en
  `src/capacidades/vocabulario/catalogo-*.ts` con `usos` (qué función o dato lo consume) y `fuente` (un `DEC-` aceptado, o `HEREDADO` solo para la
  línea base); toda pantalla, con su ficha en `src/capacidades/pantallas/` (botones, modales, campos con su dato, estados y textos). **Fuente
  aceptable:** (a) una fila del dueño citada en un DEC; (b) por delegación del 15/11 (`decisiones-del-dueno-2026-11.md`, fila 173 para textos y
  fila 174 para pantallas), el orquestador acepta o rechaza un **inventario de textos** o una **ficha de pantalla** (plantilla abajo) y lo asienta
  en un DEC con `quien: "padre"` y esa fila en `donde`. El orquestador lleva al dueño lo que cambie dinero, permisos, un texto fiscal o legal,
  contradiga una decisión anterior, sea una palabra de negocio nueva sin parecido aprobado o agregue una función de negocio nueva. «Lo aprobó el
  backend» sigue sin ser fuente. Caso real: los textos de tipos de documento de la pantalla del detalle del facturador figuraban como «aprobados
  por el backend»; la fuente real era la grabación de ARCA (`test/utilidades/arca-grabaciones/corrida1/012-FEParamGetTiposDoc-respuesta-http200.xml`)
  y hubo que buscarla después. Sin fuente verificable no se agrega: va a preguntas pendientes.
  Estado del chequeo: hoy `test/arquitectura/declaracion-de-pantallas.test.ts` **mide** (R1 a R4 de textos y P1 a P4 de pantallas; informe en
  `arquitectura/declaraciones/informe.json`) y no falla por lo existente; los campos `usos` y `fuente` son opcionales. Lo que se exija (clave
  nueva sin `usos` ni `fuente`, valor repetido, texto escrito a mano en `apps/`, ficha por pantalla) se activa en los tramos siguientes con deuda
  con vencimiento y presupuesto por archivo que solo baja; esta regla se actualiza entonces. Previene: palabras duplicadas o sin dueño (61 textos
  repetidos y 413 sin consumidor al 15/11) y pantallas con texto o botones que nadie declaró.
  Plantilla que entrega la sesión para que el orquestador acepte o rechace. Textos: `Clave | Texto | Dónde se ve | Función o dato que lo
consume | Fuente | ¿Cambia dinero, permisos, fiscal o una decisión previa?` (la última columna decide si lo acepta el orquestador o va al dueño).
  Pantallas: pasos y campos (cada uno con su dato), botones (texto, acción de permiso, qué hacen y qué pasa sin permiso), modales, estados y textos
  propios, cada uno con su fuente.
