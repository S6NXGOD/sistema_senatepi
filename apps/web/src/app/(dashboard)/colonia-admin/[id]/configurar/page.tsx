'use client';

import { useMemo } from 'react';
import { useParams, useRouter } from 'next/navigation';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import { Card } from '@/components/ui/card';
import { Carregando, Esqueleto } from '@/components/ui/esqueleto';
import { FalhaAoCarregar } from '@/components/falha-ao-carregar';
import {
  AcaoDaFoto, CabecalhoDaTemporada, EstadoInicial, FormTemporada, SemPermissao,
} from '@/components/colonia/form-temporada';
import {
  ConfiguracaoTemporada, TemporadaPayload, atualizarTemporada, enviarFotoTemporada, getConfiguracao, mensagemDaApi,
} from '@/lib/colonia';
import { unidadeDaConfiguracao } from '@/lib/colonia-temporada';
import { formularioDaTemporada } from '@/lib/colonia-formulario';
import { useAuth } from '@/lib/auth';
import { podeEditar } from '@/lib/permissoes';

/**
 * CONFIGURAR A TEMPORADA (23/12/2026). Lugar, foto e textos mudam à vontade;
 * período e acomodação que já têm reserva chegam travados — o servidor
 * confere de novo, dentro da transação, antes de apagar qualquer coisa.
 */
export default function ConfigurarTemporadaPage() {
  const { id } = useParams<{ id: string }>();
  const router = useRouter();
  const qc = useQueryClient();
  const { user, carregando: carregandoUsuario } = useAuth();
  const pode = podeEditar(user?.role, user?.permissoes, 'colonia');

  const cfg = useQuery({
    queryKey: ['colonia-config', id],
    queryFn: () => getConfiguracao(id),
    enabled: !!id,
    // Não recarregar ao voltar para a aba: quem foi conferir o mapa não pode
    // voltar e achar a tela diferente (o formulário guarda o que foi digitado).
    refetchOnWindowFocus: false,
  });
  const inicial = useMemo(() => (cfg.data ? estadoDaTemporada(cfg.data) : null), [cfg.data]);
  const voltar = `/colonia-admin/${id}`;

  const salvar = useMutation({
    mutationFn: async ({ payload, foto }: { payload: TemporadaPayload; foto: AcaoDaFoto }) => {
      const r = await atualizarTemporada(id, { ...payload, ...(foto.tipo === 'remover' ? { removerFoto: true } : {}) });
      let fotoFalhou = false;
      if (foto.tipo === 'nova') {
        try {
          await enviarFotoTemporada(id, foto.arquivo);
        } catch {
          fotoFalhou = true;
        }
      }
      return { ...r, fotoFalhou };
    },
    onSuccess: (r) => {
      qc.invalidateQueries({ queryKey: ['colonia-config', id] });
      qc.invalidateQueries({ queryKey: ['colonia-painel', id] });
      qc.invalidateQueries({ queryKey: ['colonia-campanhas'] });
      if (r.fotoFalhou) toast.warning('Salvo, mas a foto não subiu. Tente enviar de novo.');
      else toast.success('Temporada salva.');
      router.push(voltar);
    },
    onError: (e) => toast.error(mensagemDaApi(e, 'Não foi possível salvar a temporada.')),
  });

  return (
    <div className="mx-auto max-w-5xl space-y-5 xl:max-w-[1500px]">
      <CabecalhoDaTemporada
        voltarHref={voltar}
        migalha={cfg.data?.temporada.nome ?? 'Temporada'}
        titulo="Configurar temporada"
      />

      {carregandoUsuario || cfg.isLoading ? (
        <Carregando texto="Carregando a temporada…" className="space-y-5">
          <Esqueleto className="h-64 w-full rounded-xl" />
          <Esqueleto className="h-80 w-full rounded-xl" />
        </Carregando>
      ) : !pode ? (
        <SemPermissao voltarHref={voltar} />
      ) : cfg.isError || !cfg.data || !inicial ? (
        <Card><FalhaAoCarregar erro={cfg.error} oQue="a temporada" onTentarDeNovo={() => cfg.refetch()} /></Card>
      ) : (
        <FormTemporada
          modo="editar"
          inicial={inicial}
          slugTravado={cfg.data.slugTravado}
          uso={{ reservas: cfg.data.totais.reservas, inscricoes: cfg.data.totais.inscricoes }}
          salvando={salvar.isPending}
          cancelarHref={voltar}
          onSalvar={(payload, foto) => salvar.mutate({ payload, foto })}
        />
      )}
    </div>
  );
}

function estadoDaTemporada(c: ConfiguracaoTemporada): EstadoInicial {
  const t = c.temporada;
  const periodos = [...c.periodos].sort((a, b) => a.numero - b.numero || Date.parse(a.dataInicio) - Date.parse(b.dataInicio));
  return {
    nome: t.nome,
    slug: t.slug,
    localNome: t.localNome ?? '',
    localCidade: t.localCidade ?? '',
    localDestaques: t.localDestaques ?? '',
    localMapaUrl: t.localMapaUrl ?? '',
    unidadeNome: t.unidadeNome || 'Quarto',
    estruturaUnidade: t.estruturaUnidade ?? '',
    // `guardadaNos` presente = já existe: guardar e liberar é no painel (a API
    // anterior, na janela de troca, não o manda — e recusaria `guardada`).
    unidades: [...c.unidades].sort((a, b) => a.numero - b.numero)
      .map((u) => ({ ...unidadeDaConfiguracao(u, t), guardadaNos: u.guardadaNos ?? [] })),
    periodos: periodos.map((p) => ({
      id: p.id, numero: p.numero, dataInicio: p.dataInicio, dataFim: p.dataFim, travado: p.travado, sorteio: p.sorteio === true,
    })),
    fotoUrl: t.fotoUrl,
    avisos: t.avisos ?? '',
    formulario: formularioDaTemporada(t.formulario),
    dataSorteio: t.dataSorteio,
  };
}
