'use client';

import { useMemo } from 'react';
import { useRouter } from 'next/navigation';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import { History } from 'lucide-react';
import { Card } from '@/components/ui/card';
import { Carregando, Esqueleto } from '@/components/ui/esqueleto';
import { FalhaAoCarregar } from '@/components/falha-ao-carregar';
import {
  AcaoDaFoto, CabecalhoDaTemporada, EstadoInicial, FormTemporada, SemPermissao,
} from '@/components/colonia/form-temporada';
import {
  CampanhaResumo, ConfiguracaoTemporada, TemporadaPayload,
  criarTemporada, enviarFotoTemporada, getConfiguracao, listarCampanhas, mensagemDaApi,
} from '@/lib/colonia';
import {
  DESENHO_JULHO, arrumarUnidades, contar, guardadoEm, lotesPadrao, palavrasDaTemporada, unidadeDaConfiguracao,
} from '@/lib/colonia-temporada';
import { ehFormularioPadrao, formularioDaTemporada } from '@/lib/colonia-formulario';
import { useAuth } from '@/lib/auth';
import { podeEditar } from '@/lib/permissoes';

/**
 * NOVA TEMPORADA (23/12/2026). Ninguém monta colônia do zero: a tela já abre
 * com o que valeu na última — os MESMOS lotes e horários (andam juntos para o
 * dia escolhido), o lugar, a foto e as acomodações. A diretoria escolhe o
 * primeiro check-in e muda só o que for diferente.
 */
export default function NovaTemporadaPage() {
  const router = useRouter();
  const qc = useQueryClient();
  const { user, carregando: carregandoUsuario } = useAuth();
  const pode = podeEditar(user?.role, user?.permissoes, 'colonia');

  const campanhas = useQuery({ queryKey: ['colonia-campanhas'], queryFn: listarCampanhas });
  const ultima = useMemo(() => ultimaMontada(campanhas.data ?? []), [campanhas.data]);
  const anterior = useQuery({
    queryKey: ['colonia-config', ultima?.id],
    queryFn: () => getConfiguracao(ultima!.id),
    enabled: !!ultima,
    retry: false, // sem a configuração anterior a tela abre com o desenho padrão
  });

  const base = anterior.data;
  const inicial = useMemo(() => estadoInicial(base), [base]);
  const palavras = palavrasDaTemporada(inicial.unidades.map((u) => u.tipo));
  const guardadas = inicial.unidades.filter((u) => u.guardada).length;
  // O que mais veio da anterior, se ela tinha: "os avisos e o formulário da reserva".
  const tambem = [
    inicial.avisos.trim() ? 'os avisos' : null,
    ehFormularioPadrao(inicial.formulario) ? null : 'o formulário da reserva',
  ].filter(Boolean).join(' e ');

  const criar = useMutation({
    mutationFn: async ({ payload, foto }: { payload: TemporadaPayload; foto: AcaoDaFoto }) => {
      const copiarFoto = foto.tipo === 'manter' && base?.temporada.fotoUrl ? { copiarFotoDe: base.temporada.id } : {};
      const criada = await criarTemporada({ ...payload, ...copiarFoto });
      let fotoFalhou = false;
      if (foto.tipo === 'nova') {
        try {
          await enviarFotoTemporada(criada.id, foto.arquivo);
        } catch {
          fotoFalhou = true;
        }
      }
      return { ...criada, fotoFalhou };
    },
    onSuccess: (r) => {
      qc.invalidateQueries({ queryKey: ['colonia-campanhas'] });
      if (r.fotoFalhou) toast.warning('A temporada foi criada, mas a foto não subiu. Envie de novo em "Configurar".');
      else toast.success('Temporada criada com o link fechado. Confira a prévia e abra o link quando estiver tudo certo.');
      router.push(`/colonia-admin/${r.id}`);
    },
    onError: (e) => toast.error(mensagemDaApi(e, 'Não foi possível criar a temporada.')),
  });

  const carregando = carregandoUsuario || campanhas.isLoading || (!!ultima && anterior.isLoading);

  return (
    <div className="mx-auto max-w-5xl space-y-5 xl:max-w-[1500px]">
      <CabecalhoDaTemporada voltarHref="/colonia-admin" migalha="Colônia de Férias" titulo="Nova temporada" />

      {carregando ? (
        <Carregando texto="Buscando a última temporada…" className="space-y-5">
          <Esqueleto className="h-14 w-full rounded-xl" />
          <Esqueleto className="h-64 w-full rounded-xl" />
          <Esqueleto className="h-80 w-full rounded-xl" />
        </Carregando>
      ) : !pode ? (
        <SemPermissao voltarHref="/colonia-admin" />
      ) : campanhas.isError ? (
        <Card><FalhaAoCarregar erro={campanhas.error} oQue="as temporadas" onTentarDeNovo={() => campanhas.refetch()} /></Card>
      ) : (
        <>
          {base && (
            <div className="flex items-start gap-2.5 rounded-xl border border-brand-200 bg-brand-50/60 p-3 text-sm dark:border-brand-900/50 dark:bg-brand-900/20">
              <History className="mt-0.5 h-4 w-4 shrink-0 text-brand-800 dark:text-brand-400" />
              <p>
                Já veio igual à <strong>{base.temporada.nome}</strong>: os mesmos lotes e horários, o lugar, a foto,
                {' '}{palavras.os} {contar(inicial.unidades.length, palavras)}
                {guardadas > 0 ? ` (${guardadas} ${guardadoEm(palavras, guardadas)} para a diretoria)` : ''}
                {tambem ? ` e ${tambem}` : ''}.
                Escolha o dia do primeiro check-in e mude só o que for diferente.
              </p>
            </div>
          )}
          <FormTemporada
            modo="nova"
            inicial={inicial}
            legendaDaFoto={base?.temporada.fotoUrl ? `Foto da ${base.temporada.nome}` : null}
            salvando={criar.isPending}
            cancelarHref="/colonia-admin"
            onSalvar={(payload, foto) => criar.mutate({ payload, foto })}
          />
        </>
      )}
    </div>
  );
}

/** A última temporada MONTADA (a mais recente no cadastro) é a base da próxima. */
function ultimaMontada(lista: CampanhaResumo[]): CampanhaResumo | undefined {
  return [...lista].sort((a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt))[0];
}

function estadoInicial(cfg: ConfiguracaoTemporada | undefined): EstadoInicial {
  const t = cfg?.temporada;
  const unidades = cfg?.unidades.length
    ? cfg.unidades.map((u) => unidadeDaConfiguracao(u, t ?? {}))
    : DESENHO_JULHO;
  return {
    nome: '',
    slug: '',
    localNome: t?.localNome ?? '',
    localCidade: t?.localCidade ?? '',
    localDestaques: t?.localDestaques ?? '',
    localMapaUrl: t?.localMapaUrl ?? '',
    unidadeNome: t?.unidadeNome || 'Quarto',
    estruturaUnidade: t?.estruturaUnidade ?? '',
    // Temporada nova não herda trava nenhuma: a numeração recomeça do 1. Os
    // nomes escritos à mão ("Apto 101") vêm junto — o lugar costuma ser o mesmo.
    // O quarto reserva da diretoria também vem (`guardada`), mas nenhum lote
    // existe ainda: `guardadaNos` é da temporada anterior.
    unidades: arrumarUnidades(unidades.map((u) => ({ ...u, travada: false, guardadaNos: undefined }))),
    // Os lotes da anterior, SEM id, número ou trava: são o molde. Andam juntos
    // para o dia que a diretoria escolher (o 1º de julho entrou às 10h e o
    // 1º da nova também entra, até alguém mudar).
    periodos: cfg?.periodos.length
      ? [...cfg.periodos]
        .sort((a, b) => Date.parse(a.dataInicio) - Date.parse(b.dataInicio))
        .map((p) => ({ dataInicio: p.dataInicio, dataFim: p.dataFim }))
      : lotesPadrao(),
    origemDosLotes: cfg?.periodos.length ? t?.nome ?? null : null,
    fotoUrl: t?.fotoUrl ?? null,
    // O "Bom saber" e o formulário costumam valer de novo (o lugar é o mesmo).
    avisos: t?.avisos ?? '',
    formulario: formularioDaTemporada(t?.formulario),
    // A data do sorteio é da temporada anterior: a nova não herda.
    dataSorteio: null,
  };
}
