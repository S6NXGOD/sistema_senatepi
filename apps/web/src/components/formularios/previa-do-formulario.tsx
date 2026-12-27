'use client';

import { useMemo } from 'react';
import { PreviaAoVivo, type AbaDaMoldura } from '@/components/previa-ao-vivo';
import type { PaginaDoFormulario } from '@/lib/formularios';
import { FONTE_DA_PREVIA, lerResposta, type AbaDaPrevia, type EstadoDaPrevia } from '@/lib/formularios-previa';

const ABAS: AbaDaMoldura<AbaDaPrevia>[] = [
  { valor: 'formulario', rotulo: 'Formulário' },
  { valor: 'final', rotulo: 'Depois de enviar' },
];

/** A página do link enquanto se monta: o formulário e a tela de depois de enviar. */
export function PreviaDoFormulario({ pagina, mensagemFinal, aba, setAba, aberta, setAberta }: {
  pagina: PaginaDoFormulario;
  mensagemFinal: string | null;
  aba: AbaDaPrevia;
  setAba: (a: AbaDaPrevia) => void;
  aberta: boolean;
  setAberta: (v: boolean) => void;
}) {
  const mensagem = useMemo<EstadoDaPrevia>(() => ({ fonte: FONTE_DA_PREVIA, tipo: 'estado', pagina, mensagemFinal, aba }), [pagina, mensagemFinal, aba]);
  return (
    <PreviaAoVivo
      endereco="/formulario/previa/ao-vivo"
      titulo="Prévia do formulário"
      abas={ABAS}
      aba={aba}
      setAba={setAba}
      mensagem={mensagem}
      lerMensagem={lerResposta}
      aberta={aberta}
      setAberta={setAberta}
    />
  );
}
