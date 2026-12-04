/**
 * Los proveedores reciben `fetch` por inyección de dependencias: en los
 * tests se reemplaza por uno falso y no sale nada a la red.
 */
export const FETCH = Symbol('FETCH');
export type Fetch = typeof fetch;
