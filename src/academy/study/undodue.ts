/**
 * Al deshacer una respuesta del repaso final, la tarjeta vuelve a su fecha real.
 * La cola las trata como «ahora»; esa fecha falsa no debe llegar a la base de datos.
 */
export function dueToRestore(shown: string, realDue: string | undefined, now: Date): string {
  return realDue && new Date(shown).getTime() <= now.getTime() ? realDue : shown;
}

/** Sanguijuela: solo si ESTE fallo sumó un olvido (con 8 olvidos, un fallo en aprendizaje no la aparta otra vez). */
export function leechNow(grade: number, lapsesBefore: number, lapsesAfter: number, isLeechCount: (n: number) => boolean): boolean {
  return grade === 1 && lapsesAfter > lapsesBefore && isLeechCount(lapsesAfter);
}
