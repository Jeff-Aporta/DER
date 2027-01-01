/** Lo que se recuerda de cada archivo de pruebas: el código con el que corrió y hasta cuándo se pausa. */
export type Memory = Record<string, { hash: string; until: number }>;
/** Lo que dijo el informe de un archivo. */
export type Seen = { green: boolean; ms: number };
