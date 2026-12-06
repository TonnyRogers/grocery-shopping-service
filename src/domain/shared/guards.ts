import { InvalidValueError } from './errors.js';

/** Normaliza e valida um texto obrigatório com tamanho máximo. */
export function requireText(value: string, field: string, maxLength: number): string {
  const text = value.trim();
  if (text.length === 0) {
    throw new InvalidValueError(`${field} must not be empty`);
  }
  if (text.length > maxLength) {
    throw new InvalidValueError(`${field} must have at most ${maxLength} characters`);
  }
  return text;
}

const CALENDAR_DATE = /^\d{4}-\d{2}-\d{2}$/;

/**
 * Converte uma data de calendário (YYYY-MM-DD) para Date à meia-noite UTC.
 * Premissa: o domínio trata "dia da compra" como data civil, sem fuso horário.
 */
export function parseCalendarDate(value: string): Date {
  const date = new Date(`${value}T00:00:00.000Z`);
  if (!CALENDAR_DATE.test(value) || Number.isNaN(date.getTime()) || toCalendarDate(date) !== value) {
    throw new InvalidValueError(`Invalid calendar date: ${value}`);
  }
  return date;
}

export function toCalendarDate(date: Date): string {
  return date.toISOString().slice(0, 10);
}
