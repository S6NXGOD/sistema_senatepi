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
  AcaoDaFoto, CabecalhoDaTemporada, EstadoInicial, FormTemporada, SemPermissao, mensagemDaApi,
} from '@/components/colonia/form-temporada';
import {
  CampanhaResumo, ConfiguracaoTemporada, TemporadaPayload,
  criarTemporada, enviarFotoTemporada, getConfiguracao, listarCampanhas,
} from '@/lib/colonia';
import { DESENHO_JULHO, plural, regraDaAnterior, renumerar } from '@/lib/colonia-temporada';
import { useAuth } from '@/lib/auth';
import { podeEditar } from '@/lib/permissoes';

/**
 * NOVA TEMPORADA (23/12/2026). Ninguém monta colônia do zero: a tela já abre
 * com o que valeu na última (lugar, foto, acomodações, a regra dos períodos).
 * A diretoria escolhe a data e muda só o que for diferente.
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
    <div className="mx-auto max-w-5xl space-y-5">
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
                Já veio com o que valeu na <strong>{base.temporada.nome}</strong>: o lugar, a foto e
                os {base.unidades.length} {plural(base.temporada.unidadeNome || 'Quarto', base.unidades.length)}.
                Escolha a data e mude só o que for diferente.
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
  const unidades = cfg?.unidades.length ? cfg.unidades : DESENHO_JULHO;
  return {
    nome: '',
    slug: '',
    localNome: t?.localNome ?? '',
    localCidade: t?.localCidade ?? '',
    localDestaques: t?.localDestaques ?? '',
    localMapaUrl: t?.localMapaUrl ?? '',
    unidadeNome: t?.unidadeNome || 'Quarto',
    estruturaUnidade: t?.estruturaUnidade ?? '',
    // Temporada nova não herda trava nenhuma: a numeração recomeça do 1.
    unidades: renumerar(unidades.map((u) => ({ numero: u.numero, climatizacao: u.climatizacao, modoReserva: u.modoReserva, travada: false }))),
    periodos: [],
    regra: { primeiroCheckin: '', ...regraDaAnterior(cfg?.periodos ?? []) },
    fotoUrl: t?.fotoUrl ?? null,
  };
}
