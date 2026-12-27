import type { PaginaDoFormulario } from './formularios';

/**
 * A PRÉVIA AO VIVO DO EDITOR — o que a tela manda ao iframe e o que ele responde.
 * Quem recebe confere a origem e a janela; aqui é só o formato.
 */
export const FONTE_DA_PREVIA = 'formulario-previa';

export type AbaDaPrevia = 'formulario' | 'final';

export interface EstadoDaPrevia {
  fonte: typeof FONTE_DA_PREVIA;
  tipo: 'estado';
  pagina: PaginaDoFormulario;
  mensagemFinal: string | null;
  aba: AbaDaPrevia;
}

export type RespostaDaPrevia =
  | { fonte: typeof FONTE_DA_PREVIA; tipo: 'pronta' }
  | { fonte: typeof FONTE_DA_PREVIA; tipo: 'aba'; aba: AbaDaPrevia };

const daPrevia = (d: unknown): d is { tipo: unknown; aba?: unknown; pagina?: unknown } =>
  !!d && typeof d === 'object' && (d as { fonte?: unknown }).fonte === FONTE_DA_PREVIA;
const ehAba = (v: unknown): v is AbaDaPrevia => v === 'formulario' || v === 'final';

export function lerEstado(d: unknown): EstadoDaPrevia | null {
  return daPrevia(d) && d.tipo === 'estado' && ehAba(d.aba) && !!d.pagina && typeof d.pagina === 'object' ? (d as unknown as EstadoDaPrevia) : null;
}

export function lerResposta(d: unknown): RespostaDaPrevia | null {
  if (!daPrevia(d)) return null;
  if (d.tipo === 'pronta') return { fonte: FONTE_DA_PREVIA, tipo: 'pronta' };
  return d.tipo === 'aba' && ehAba(d.aba) ? { fonte: FONTE_DA_PREVIA, tipo: 'aba', aba: d.aba } : null;
}
