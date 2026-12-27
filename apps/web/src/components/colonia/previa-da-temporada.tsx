'use client';

import { useMemo } from 'react';
import { PreviaAoVivo, type AbaDaMoldura } from '@/components/previa-ao-vivo';
import {
  FONTE_DA_PREVIA, ehMensagemDaPrevia,
  type AbaDaPrevia, type MensagemParaAPrevia, type RascunhoDaPrevia,
} from '@/lib/colonia-previa';

const ABAS: AbaDaMoldura<AbaDaPrevia>[] = [
  { valor: 'pagina', rotulo: 'Página' },
  { valor: 'formulario', rotulo: 'Formulário' },
  { valor: 'comprovante', rotulo: 'Comprovante' },
];

const lerMensagem = (d: unknown) => (ehMensagemDaPrevia(d) && d.tipo !== 'estado' ? d : null);

/** A prévia da temporada: a página do filiado, o formulário e o comprovante, enquanto a diretoria configura. */
export function PreviaDaTemporada({ rascunho, aba, setAba, aberta, setAberta }: {
  rascunho: RascunhoDaPrevia;
  aba: AbaDaPrevia;
  setAba: (a: AbaDaPrevia) => void;
  aberta: boolean;
  setAberta: (v: boolean) => void;
}) {
  const mensagem = useMemo<MensagemParaAPrevia>(() => ({ fonte: FONTE_DA_PREVIA, tipo: 'estado', rascunho, aba }), [rascunho, aba]);
  return (
    <PreviaAoVivo
      endereco="/colonia/previa/ao-vivo"
      titulo="Prévia da página da colônia"
      abas={ABAS}
      aba={aba}
      setAba={setAba}
      mensagem={mensagem}
      lerMensagem={lerMensagem}
      aberta={aberta}
      setAberta={setAberta}
    />
  );
}
