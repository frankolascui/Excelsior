import { describe, expect, it } from 'vitest';
import { blockEndFor, smartAdd } from './smart-add';

const NOW = new Date(2027, 0, 2, 12, 30).getTime(); // sábado 2 de enero de 2027, 12:30
const p = (t: string) => smartAdd(t, NOW);

describe('apuntar una misión en una línea', () => {
  it.each([
    ['Comprar pan mañana a las 18', { title: 'Comprar pan', day: '2027-01-03', time: '18:00' }],
    ['Llamar a Ana pasado mañana', { title: 'Llamar a Ana', day: '2027-01-04' }],
    ['Entregar práctica el viernes importante', { title: 'Entregar práctica', day: '2027-01-08', impact: 'alto' }],
    ['Estudiar sábado', { title: 'Estudiar', day: '2027-01-09' }],
    ['Dentista el 15 a las 9:30', { title: 'Dentista', day: '2027-01-15', time: '09:30' }],
    ['Pagar matrícula el 1', { title: 'Pagar matrícula', day: '2027-02-01' }],
    ['Examen 20 de mayo', { title: 'Examen', day: '2027-05-20' }],
    ['Reserva el 1/1', { title: 'Reserva', day: '2028-01-01' }],
    ['Correr a las 7 de la mañana', { title: 'Correr', day: '2027-01-03', time: '07:00' }],
    ['Cine a las 8 de la tarde', { title: 'Cine', day: '2027-01-02', time: '20:00' }],
    ['Merendar a las 5', { title: 'Merendar', day: '2027-01-02', time: '17:00' }],
    ['mañana, llamar al banco!', { title: 'llamar al banco', day: '2027-01-03', impact: 'alto' }],
    ['Enviar MAÑANA el informe', { title: 'Enviar el informe', day: '2027-01-03' }],
  ])('%s', (text, want) => expect(p(text)).toEqual(want));

  it.each([
    'Terminar el tema 3', 'Leer 20 páginas', 'Repasar la clase del viernes', 'Rutina de la mañana', 'Ordenar esta mañana', 'Subir el 15 % de peso',
    'Ver los lunes al sol', 'Reunión importante con Ana', 'Leer el capítulo 2.3', 'Hacer 3x10 dominadas', 'Quedar a las 25', 'mañana', 'Entregar el 31 de febrero', 'Preparar lunes-viernes',
  ])('no toca «%s»', (text) => expect(p(text)).toEqual({ title: text }));

  it('lo que quitas con la «x» se queda como texto', () => {
    expect(smartAdd('Comprar pan mañana a las 18', NOW, ['time'])).toEqual({ title: 'Comprar pan a las 18', day: '2027-01-03' });
    expect(smartAdd('Comprar pan mañana', NOW, ['day'])).toEqual({ title: 'Comprar pan mañana' });
  });
  it('el bloque dura media hora y no pasa de medianoche', () => {
    expect(blockEndFor('18:00')).toBe('18:30');
    expect(blockEndFor('23:50')).toBe('23:59');
  });
});
