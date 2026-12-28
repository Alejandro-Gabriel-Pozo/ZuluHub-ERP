# Plan de prueba de carga (sin construir ni ejecutar)

Dueño, 28/12/2026 (vía orquestador): «Prueba de carga: sí al plan, sin ejecutarla. En un entorno aparte, con datos inventados, nunca sobre un cliente funcionando. Que mida varias personas cobrando, pasando noches y abriendo mesas a la vez. Decime cuánto cuesta. No atrasa la migración.»

## Qué pregunta contesta

Con varias personas trabajando a la vez: ¿responde en un tiempo aceptable, sin errores, sin cobrar dos veces y con la caja cerrando al centavo?

## Qué hay ya

- 48 archivos de pruebas `*concurrencia*` contra Postgres real (cobrar, cierre de caja, catálogo, compras, etc.): prueban que **dos acciones simultáneas no rompen datos**. No miden tiempos ni pasan por la app web.
- El recorrido (`test/recorrido/`) levanta la app construida con `next start`, la maneja con Chromium y ya sabe armar un hotel, una jornada de caja y un servicio abierto. Es la base a reusar.
- No hay herramienta de carga instalada.

## Herramienta

**Un script propio con Playwright (ya instalado) sobre el recorrido.** Varios navegadores a la vez, cada uno con su usuario.

- k6 o Artillery quedan afuera: son dependencia nueva y la app guarda con acciones de servidor de Next, que no son direcciones estables para llamar desde afuera; habría que imitarlas y se rompen con cada compilación.
- Límite: un navegador por persona pesa. Alcanza para decenas de usuarios, no para miles (no hace falta para un hotel).

## Dónde corre

- **Etapa 1 (propuesta):** app y Postgres 18 descartables en la misma máquina. Datos inventados, se borran al terminar. Sin Neon, sin Vercel, sin clientes.
- **Etapa 2 (solo si la 1 pasa y se quiere medir tiempos reales):** vista previa en Vercel contra una base de Neon de prueba (proyecto o rama aparte; **nunca** `production` de Pedernal ni de Hoteles del Neuquén, ni la base de un cliente).

La etapa 1 no dice cuánto tarda en internet: mide la app y la base, no la red ni el arranque en frío.

## Escenarios

Cada uno con 5, 15 y 30 personas a la vez (SUPUESTO: un hotel chico usa 3 a 8).

1. **Cobrar:** varias cajas cobrando a la vez; la misma cuenta desde dos pantallas; doble clic en «Cobrar»; reintento después de cortar la red.
2. **Pasar noches:** la misma estadía desde dos pestañas; varias estadías a la vez.
3. **Mesas:** abrir, pedir, cerrar y cobrar; dos mozos abriendo la misma mesa.
4. **Mezcla:** los tres juntos durante 15 minutos y al final cierre de caja.

Riesgo a mirar: cada instancia de la app usa **3 conexiones** a la base y abandona a los **5 segundos** si no consigue una (`src/adaptadores/postgres/pozos.ts`). Es lo primero que puede fallar con carga.

## Qué se mide y cuándo está «aprobado»

| Medida                                               | Aprobado (SUPUESTO, ajustable) |
| ---------------------------------------------------- | ------------------------------ |
| Cobros, noches o mesas duplicados                    | 0                              |
| Diferencia entre lo cobrado, la caja y el libro      | 0 centavos                     |
| Errores inesperados (un «ya está cobrado» no cuenta) | 0                              |
| Cobrar, percentil 95                                 | hasta 2 s                      |
| Abrir mesa, percentil 95                             | hasta 1 s                      |
| Pasar noches, percentil 95                           | hasta 3 s                      |

Los duplicados y los saldos se controlan consultando la base al terminar, no mirando la pantalla.

## Cuánto cuesta

|                       | Etapa 1                                           | Etapa 2                                                                                                                                                                         |
| --------------------- | ------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Plata                 | 0 (corre en una sesión o en GitHub, repo público) | Neon: 0 dentro del plan gratis (100 horas de cómputo por proyecto); en el plan pago, ≈ US$ 0,11 por hora de cómputo: menos de US$ 1. Vercel: **no sé** qué plan tiene la cuenta |
| Trabajo de una sesión | construir ≈ 1 día; cada corrida ≈ 1 hora          | ≈ medio día más, y que el dueño cargue las variables de la vista previa                                                                                                         |

No sé cuánto consumo de la cuenta de Claude representa ese trabajo. El precio de Neon se consultó el 28/12/2026 ([precios](https://neon.com/pricing)).

## Para no atrasar la migración

No toca código de la aplicación ni la base real. Se construye después de migrar. Si la prueba encuentra algo, se informa; no se arregla dentro de la misma tarea.

## Decisiones antes de construir

1. ¿Los umbrales de la tabla sirven?
2. ¿Alcanza la etapa 1?
