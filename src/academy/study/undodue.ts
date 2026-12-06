/**
 * Al deshacer una respuesta del repaso final, la tarjeta vuelve a su fecha real.
 * La cola las trata como «ahora»; esa fecha falsa no debe llegar a la base de datos.
 */
export function dueToRestore(shown: string, realDue: string | undefined, now: Date): string {
  return realDue && new Date(shown).getTime() <= now.getTime() ? realDue : shown;
}
