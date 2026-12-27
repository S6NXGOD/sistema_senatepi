'use client';

import { useEffect, useRef, useState } from 'react';
import { chaveLocal } from '@/lib/armazenamento';
import { lerRascunhoGuardado, mudou, type EstadoDoEditor, type RascunhoGuardado } from '@/lib/formularios-editor';

const chave = (id: string | null) => chaveLocal('formulario-rascunho', id ?? 'novo');

export function lerRascunhoDe(id: string | null): RascunhoGuardado | null {
  try {
    return lerRascunhoGuardado(localStorage.getItem(chave(id)));
  } catch {
    return null;
  }
}
export function esquecerRascunhoDe(id: string | null) {
  try {
    localStorage.removeItem(chave(id));
  } catch {
    /* sem armazenamento não há o que esquecer */
  }
}

/**
 * O QUE AINDA NÃO FOI SALVO fica neste aparelho: a aba fechada sem querer ou a
 * sessão que venceu não levam embora meia hora de trabalho. Na volta, a tela
 * oferece — não aplica sozinha, porque a pessoa pode ter vindo recomeçar.
 */
export function useRascunho({ id, versao, estado, inicial, continuar, aplicar }: {
  id: string | null;
  versao: string | null;
  estado: EstadoDoEditor;
  inicial: EstadoDoEditor;
  /** Já escolheu continuar, na tela anterior: não pergunta de novo. */
  continuar: boolean;
  aplicar: (e: EstadoDoEditor) => void;
}) {
  const [achado, setAchado] = useState<RascunhoGuardado | null>(null);
  const parado = useRef(false);
  const alterado = mudou(estado, inicial);

  useEffect(() => {
    const r = lerRascunhoDe(id);
    if (!r || !mudou(r.estado, inicial)) return;
    if (continuar) aplicar(r.estado);
    else setAchado(r);
    // Só ao abrir a tela.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    if (!alterado || parado.current) return;
    const t = window.setTimeout(() => {
      try {
        localStorage.setItem(chave(id), JSON.stringify({ estado, em: new Date().toISOString(), versao } satisfies RascunhoGuardado));
      } catch {
        /* cheio ou bloqueado: a tela segue, só não há recuperação */
      }
    }, 500);
    return () => window.clearTimeout(t);
  }, [alterado, estado, id, versao]);

  // Fechar a aba ou recarregar com algo por salvar: o navegador pergunta antes.
  useEffect(() => {
    if (!alterado) return;
    const perguntar = (e: BeforeUnloadEvent) => { if (!parado.current) e.preventDefault(); };
    window.addEventListener('beforeunload', perguntar);
    return () => window.removeEventListener('beforeunload', perguntar);
  }, [alterado]);

  return {
    alterado,
    achado,
    /** Decidiu sobre o que foi achado: continuar dele ou jogar fora. */
    resolver() {
      setAchado(null);
      if (!alterado) esquecerRascunhoDe(id);
    },
    /** Salvou: nada mais a guardar, nem a perguntar na saída. */
    concluir() {
      parado.current = true;
      esquecerRascunhoDe(id);
    },
  };
}
