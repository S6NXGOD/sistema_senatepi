import { flagLigada } from '@core/infra';
import {
  BadRequestException,
  HttpException,
  Injectable,
  Logger,
  ServiceUnavailableException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';

import { NpuUtils } from './utils/npu.util';
import { CNJ_JANELA_MS, CNJ_REQ_POR_MINUTO, CotaPorMinuto, type PrioridadeCnj } from './utils/cota-cnj.util';
import { esperaDoRetryAfter } from '../../common/retry-after.util';

/**
 * DatajudService — cliente da API Pública do DATAJUD (CNJ).
 *
 * LGPD (Lei nº 13.709/2018): a API Pública do DATAJUD retorna apenas METADADOS
 * PROCESSUAIS PÚBLICOS (classe, assunto, órgão julgador, movimentações). Ela NÃO
 * expõe dados pessoais das partes. Por isso:
 *  - os logs registram somente o NPU (dado público) e o tribunal — nunca dados
 *    pessoais;
 *  - o mapeamento descarta qualquer campo que porventura pudesse conter dado
 *    pessoal, guardando apenas metadados de interesse jurídico.
 */

/**
 * Falha vinda do próprio CNJ. Carrega o status HTTP de ORIGEM (não o nosso 503)
 * para alimentar a tabela `logs_sincronizacao_datajud` — é o que permite
 * distinguir rate limit (429) de indisponibilidade (5xx) na manhã seguinte.
 */
export class DatajudIndisponivelError extends ServiceUnavailableException {
  constructor(
    mensagem: string,
    readonly statusUpstream: number,
    /**
     * SEGUNDOS ATÉ VALER A PENA TENTAR DE NOVO — só no 429, nulo no resto.
     *
     * Sem este número a tela só sabia dizer "em instantes", e quem clicou não
     * tem como distinguir "espere um minuto" de "está quebrado". Vem do
     * cabeçalho `Retry-After` quando o CNJ manda; senão, da janela de cota.
     */
    readonly segundosParaTentar: number | null = null,
  ) {
    super(
      segundosParaTentar
        ? { message: mensagem, statusCode: 503, segundosParaTentar }
        : mensagem,
    );
  }
}

/*
  A CONTA DO `Retry-After` MUDOU DE CASA (06/10/2026).

  Nasceu aqui e passou a servir também ao Tesouro (SICONFI), que levou 42
  respostas 429 numa rodada só. Importar este serviço a partir do módulo de
  municípios fecharia ciclo de importação — e isso só o dev pega. O re-export
  fica para quem já lia daqui.
*/
export { esperaDoRetryAfter } from '../../common/retry-after.util';

/** Complemento tabelado do CNJ: detalha o ato (tipo de documento, de petição…). */
export interface ComplementoDatajud {
  codigo: number | null;
  /** Chave técnica do complemento (ex.: `tipo_de_documento`). */
  descricao: string | null;
  valor: number | null;
  /** Valor legível (ex.: `Mandado de Citação`, `sorteio`). */
  nome: string | null;
}

export interface MovimentacaoDatajud {
  dataMovimento: string; // ISO
  descricao: string;
  codigoMovimento: number | null;
  /** Complementos crus, guardados para auditoria/uso futuro. */
  complementos: ComplementoDatajud[];
  /** Rótulo derivado: o "Contestação" de "Petição — Contestação". */
  detalhe: string | null;
  /** Teor/síntese do ato, quando o tribunal envia. */
  conteudo: string | null;
  /** Órgão que praticou o ato. */
  orgaoJulgador: string | null;
}

export interface AdvogadoDatajud {
  nome: string | null;
  oab: string | null;
}

export interface ParteDatajud {
  nome: string | null;
  /** CPF/CNPJ como veio do DATAJUD — normalmente MASCARADO (ex.: `***.123.456-**`). */
  documento: string | null;
  polo: string | null; // ATIVO / PASSIVO / ...
  tipoPessoa: string | null;
  advogados: AdvogadoDatajud[];
}

export interface ProcessoDatajud {
  numeroCNJ: string; // 20 dígitos
  tribunal: string | null;
  classeProcessual: string | null;
  classeCodigo: number | null;
  assuntoPrincipal: string | null;
  /** Todos os assuntos, com o principal sinalizado. */
  assuntos: { codigo: number | null; nome: string | null; principal: boolean }[];
  orgaoJulgador: string | null;
  orgaoJulgadorCodigo: string | null;
  municipioIBGE: number | null;
  grau: string | null;
  dataDistribuicao: string | null; // ISO
  valorCausa: number | null;
  /** "Eletrônico" / "Físico". */
  formato: string | null;
  /** Sistema de origem (PJe, eproc, Projudi…). */
  sistema: string | null;
  /** 0 = público; > 0 ⇒ segredo de justiça. */
  nivelSigilo: number | null;
  segredoJustica: boolean;
  /** Prioridades legais (Idoso, Réu preso…) quando o tribunal envia. */
  prioridades: string[];
  /** Carimbo de atualização informado pelo próprio CNJ. */
  atualizadoNoCnjEm: string | null;
  /**
   * Partes do processo. A API PÚBLICA do DATAJUD, em regra, NÃO expõe as partes
   * (confirmado em consulta real: o `_source` não traz `partes`/`poloAtivo`).
   * O parser é defensivo para aproveitar tribunais/campos que venham a expor.
   * Quando presentes, os documentos vêm MASCARADOS; o desmascaramento (só do
   * filiado vinculado) é feito no service.
   */
  partes: ParteDatajud[];
  movimentacoes: MovimentacaoDatajud[];
}

/**
 * Uma instância (grau) devolvida pelo CNJ, com o `_id` do documento.
 *
 * É o mesmo `ProcessoDatajud` de sempre acrescido de `docId` — a identidade do
 * documento no índice do tribunal, que é o que permite reconhecer, na próxima
 * sincronização, que aquele G2 é o MESMO G2 e deve ser atualizado em vez de
 * duplicado.
 */
export interface InstanciaDatajud extends ProcessoDatajud {
  /** `_id` do documento no DataJud (ex.: "TJPI_G1_08312362420238180140"). */
  docId: string;
}

/**
 * Data do movimento mais recente de uma instância, em ms.
 *
 * As movimentações já chegam ordenadas por data decrescente do `mapear`, mas
 * depender disso seria depender de um detalhe de outro método; o `reduce`
 * custa nada e não quebra se aquela ordenação mudar.
 */
function ultimoMovimentoMs(instancia: ProcessoDatajud): number {
  return instancia.movimentacoes.reduce((maior, m) => {
    const t = new Date(m.dataMovimento).getTime();
    return Number.isFinite(t) && t > maior ? t : maior;
  }, -Infinity);
}

/**
 * Graus a partir dos quais existe recurso ao tribunal superior.
 *
 * Recurso de revista pressupõe acórdão de 2º grau, então processo que só tem 1º
 * grau nunca está no TST — e consultar o índice superior para ele seria gastar
 * cota do CNJ para receber zero resultados.
 */
const GRAUS_QUE_SOBEM = new Set(['G2', 'G3', 'TR', 'G4']);

@Injectable()
export class DatajudService {
  private readonly logger = new Logger(DatajudService.name);

  /*
    A COTA DO CNJ, GOVERNADA NUM LUGAR SÓ.

    Antes quem espaçava as chamadas era o `setTimeout` de 2–3 s dentro do laço
    do cron — o que dá 20 a 30 req/min contra um teto de 20, não cobre a
    SEGUNDA chamada que um processo em duas instâncias faz, e não enxerga o
    botão da ficha nem o backfill consumindo a mesma cota. Resultado medido:
    6 respostas HTTP 429 em 04/09/2026.

    Aqui é o único ponto por onde toda requisição ao DataJud passa, então é
    aqui que o teto vale para todos os chamadores de uma vez.
  */
  private readonly cota = new CotaPorMinuto(CNJ_REQ_POR_MINUTO, (ms) =>
    this.logger.log(`[DATAJUD] Cota de ${CNJ_REQ_POR_MINUTO}/min atingida — pausando ${Math.ceil(ms / 1000)}s.`),
  );
  /**
   * O ENDEREÇO DE SAÍDA É A CAUSA DOS 429 — e agora é configurável.
   *
   * A cota do CNJ é **por IP**, e o IP de saída do Railway é COMPARTILHADO com
   * outros clientes da plataforma. Medido em 25/09/2026: uma pessoa clicou em
   * "Sincronizar" às 13h30 e levou 429 sendo aquela a nossa ÚNICA chamada da
   * hora — a varredura tinha terminado às 06h35, com 164 consultas. Nenhum
   * ajuste de ritmo nosso resolve isso: o vizinho gasta a mesma cota.
   *
   * O DJEN já não tem esse problema desde 03/09/2026, quando passou a sair por
   * um repassador numa VPS brasileira (`DJEN_BASE_URL`) — ali o IP é nosso.
   * Este endereço era CRAVADO no código, então a mesma saída não estava
   * disponível para o DataJud nem mudando variável de ambiente.
   *
   * O PADRÃO NÃO MUDA NADA: sem `DATAJUD_BASE_URL`, continua indo direto ao
   * CNJ, como sempre foi. Apontar para a ponte é decisão de infraestrutura, não
   * de código, e fica com quem cuida do servidor.
   */
  private readonly baseUrl: string;
  private readonly apiKey: string;
  /**
   * O TETO DE ESPERA — 45s virou 90s em 10/10/2026, e a razão está medida.
   *
   * A API Pública do CNJ sempre foi lenta (10s, 17s e 24s para o mesmo
   * processo no TJPI), e 45s era folga de sobra quando a mediana da varredura
   * era de UM segundo. Não é mais: medido na produção, a mediana de uma
   * consulta de madrugada foi de 0,9s na semana de 24/08 para **31s** na de
   * 05/10, e o p90 bateu exatamente nos 45s.
   *
   * Com o teto a 1,45× a mediana, ele deixou de ser rede de segurança e virou
   * o motivo de falha mais comum: **103 das 210 falhas em 12 dias** eram o
   * nosso próprio relógio desistindo aos 45,0s. Não há como saber se aquelas
   * chamadas responderiam aos 50s — o que se sabe é que o teto está no meio da
   * distribuição, e teto no meio da distribuição corta resposta boa.
   *
   * 90s é ~3× a mediana de hoje. O custo do pior caso é dobrar o desperdício
   * de uma chamada que nunca responderia; o ganho é parar de matar as que
   * responderiam. `DATAJUD_TIMEOUT_MS` baixa de volta sem deploy.
   *
   * O CONSERTO DE VERDADE NÃO É ESTE. Medido no mesmo dia, de uma máquina no
   * Brasil, os mesmos processos que falham pelo Railway respondem em 8–17s.
   * A lentidão está no caminho, e `DATAJUD_BASE_URL` (a ponte brasileira que o
   * DJEN já usa) existe justamente para isso — é decisão de infraestrutura.
   */
  private readonly timeoutMs: number;

  /**
   * Ler TODAS as instâncias do processo, e não só a primeira devolvida.
   *
   * Desligado, o serviço se comporta exatamente como antes da mudança: uma
   * instância por processo, a que o Elasticsearch ranquear em primeiro. É o
   * rollback da funcionalidade sem redeploy.
   */
  private readonly multiInstancia: boolean;

  constructor(private readonly config: ConfigService) {
    // Sem barra no fim: a URL é montada com `/${alias}/_search`, e duas barras
    // viram 404 num proxy que normaliza caminho.
    this.baseUrl = (
      this.config.get<string>('DATAJUD_BASE_URL') || 'https://api-publica.datajud.cnj.jus.br'
    ).replace(/\/+$/, '');

    // Header exata da API Pública do DATAJUD (configurável por ambiente).
    // É a chave PÚBLICA que o CNJ divulga para todos — não é segredo. O CNJ a
    // troca de tempos em tempos: em 11/12/2026 a anterior passou a responder
    // 401 e esta respondeu 200 (testadas lado a lado). A variável de ambiente,
    // se existir no Railway, vence este padrão.
    this.apiKey = this.config.get<string>(
      'DATAJUD_API_KEY',
      'TXpyMllLSUJIOW84aDU4bldtY2M6ZnQxaTN0WkxRcENaanQzWU9aRGw2dw==',
    );
    this.timeoutMs = Number(this.config.get('DATAJUD_TIMEOUT_MS')) || 90_000;
    this.multiInstancia = flagLigada(this.config.get<string>('DATAJUD_MULTI_INSTANCIA'));
  }

  /** A flag está ligada? (rota `/processos/instancias/status` lê daqui) */
  get multiInstanciaAtiva(): boolean {
    return this.multiInstancia;
  }

  /** Alias/índice do tribunal no DATAJUD (ex.: TJPI → api_publica_tjpi, TRE-PI → api_publica_tre-pi). */
  private aliasTribunal(sigla: string): string {
    // Preserva o hífen (usado por TREs), removendo apenas o restante da pontuação.
    const s = (sigla || '').toLowerCase().replace(/[^a-z0-9-]/g, '');
    if (!s) throw new BadRequestException('Informe a sigla do tribunal (ex.: TJPI, TRT22, TRF1).');
    return `api_publica_${s}`;
  }

  /**
   * TODAS as instâncias do processo, pelo NPU, no índice do tribunal.
   *
   * O DataJud guarda UM DOCUMENTO POR GRAU no mesmo índice, com `_id` no
   * formato `<TRIBUNAL>_<GRAU>_<NPU>`, e cada documento traz o próprio array de
   * movimentos. Verificado no NPU 0831236-24.2023.8.18.0140: `TJPI_G2` com 16
   * movimentos e `TJPI_G1` com 42.
   *
   * A versão anterior deste método lia `hits.hits[0]` e devolvia só isso — qual
   * grau sobrevivia dependia da ordenação por relevância do Elasticsearch, e as
   * movimentações do outro nunca chegavam ao banco.
   *
   * DECISÕES DA CONSULTA
   *  - `size: 20`: o default do Elasticsearch é 10 e não havia `size` nenhum
   *    antes. Vinte cobre com folga o número de graus que um processo pode ter e
   *    ainda serve de teto contra uma resposta absurda.
   *  - `_source` sem exclusões: `movimentos` é o que interessa e é o campo
   *    grande; recortá-lo não vale a complexidade.
   *  - CONFERÊNCIA DO NPU: `match` é análise de texto, não igualdade — pode
   *    devolver documento de outro processo. O filtro abaixo é o que impede que
   *    andamento alheio entre na ficha do filiado.
   */
  /**
   * TODAS as instâncias do processo: as do tribunal de origem MAIS a do
   * tribunal superior, quando houver.
   *
   * POR QUE PRECISA DE DUAS CONSULTAS
   * O DataJud guarda cada tribunal num índice próprio. O recurso ao TST não
   * aparece no índice do TRT — é um documento separado, com o mesmo NPU, em
   * `api_publica_tst`. Enquanto só o índice de origem era consultado, essa
   * instância não existia para o sistema: o 0001000-26.2022.5.22.0002 mostrava
   * "2 instâncias" havendo três (o AIRR no TST, baixado em 20/08/2025).
   *
   * O CUSTO É CONTIDO: a consulta ao superior só acontece quando o processo tem
   * instância de 2º grau ou acima — sem acórdão não há recurso de revista. No
   * acervo atual isso significa 4 chamadas extras por varredura, e 2 delas
   * encontram algo.
   */
  async buscarInstanciasPorNPU(
    npu: string,
    siglaTribunal: string,
    /**
     * TEM GENTE ESPERANDO? Diga, e a consulta passa na frente do robô.
     *
     * O padrão é `ROBO` porque quem esquecer de dizer não tem ninguém olhando —
     * errar para o lado de ceder a vez custa segundos ao robô; errar para o
     * outro lado custa minutos a uma pessoa parada na tela.
     */
    prioridade: PrioridadeCnj = 'ROBO',
  ): Promise<InstanciaDatajud[]> {
    const numero = (npu || '').replace(/\D/g, '');
    if (numero.length !== 20) {
      throw new BadRequestException('NPU inválido — informe os 20 dígitos do número único (CNJ).');
    }

    const instancias = await this.consultarIndice(this.aliasTribunal(siglaTribunal), numero, prioridade);
    if (!this.multiInstancia) return instancias;

    const superior = NpuUtils.tribunalSuperior(numero);
    // Sem 2º grau não há o que subir: recurso de revista pressupõe acórdão.
    const subiu = instancias.some((i) => GRAUS_QUE_SOBEM.has((i.grau ?? '').toUpperCase()));
    if (!superior || !subiu) return instancias;

    try {
      const noSuperior = await this.consultarIndice(this.aliasTribunal(superior), numero, prioridade);
      if (noSuperior.length) {
        this.logger.log(`[DATAJUD] NPU ${numero}: +${noSuperior.length} instância(s) em ${superior}.`);
      }
      return [...instancias, ...noSuperior];
    } catch (err) {
      /**
       * Falha no índice superior NÃO derruba a sincronização.
       *
       * O tribunal de origem já respondeu e traz o grosso do processo; perder a
       * instância superior nesta rodada é um dado a menos, e ela volta na
       * próxima. Propagar o erro faria o oposto: uma instabilidade do TST
       * impediria de atualizar o 1º grau, que é onde o processo anda.
       */
      this.logger.warn(
        `[DATAJUD] NPU ${numero}: falha ao consultar ${superior} — seguindo só com ` +
          `${siglaTribunal.toUpperCase()}. (${(err as Error).message})`,
      );
      return instancias;
    }
  }

  /** Uma consulta a UM índice do DataJud. */
  private consultarIndice(
    alias: string,
    numero: string,
    prioridade: PrioridadeCnj = 'ROBO',
  ): Promise<InstanciaDatajud[]> {
    // Em série e dentro da cota. A fila também serializa as duas consultas de um
    // processo que subiu de instância — elas contavam como uma só no log.
    return this.cota.executar(() => this.consultarIndiceAgora(alias, numero), prioridade);
  }

  private async consultarIndiceAgora(alias: string, numero: string): Promise<InstanciaDatajud[]> {
    const url = `${this.baseUrl}/${alias}/_search`;

    // LGPD: log apenas com dado público (NPU + tribunal), sem nada pessoal.
    this.logger.log(`[DATAJUD] Consultando NPU ${numero} em ${alias}`);

    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), this.timeoutMs);
    try {
      const res = await fetch(url, {
        method: 'POST',
        headers: {
          Authorization: `APIKey ${this.apiKey}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          // Com a flag desligada o corpo volta a ser o de antes (sem `size`, o
          // ES aplica 10) e só o primeiro hit é aproveitado — comportamento
          // idêntico ao anterior, para o rollback ser real.
          ...(this.multiInstancia ? { size: 20 } : {}),
          query: { match: { numeroProcesso: numero } },
        }),
        signal: controller.signal,
      });

      if (!res.ok) {
        this.logger.warn(`[DATAJUD] HTTP ${res.status} ao consultar ${alias} (NPU ${numero})`);
        /*
          429 NÃO É UM ERRO ISOLADO — é o aviso de que a janela acabou.

          Sem recuar, a fila inteira sai atrás e toma a mesma recusa: foram
          CINCO 429 seguidos em 11/09/2026. O castigo vale para todos os
          chamadores, porque a cota é do IP e não de quem chamou.
        */
        if (res.status === 429) {
          /*
            E A COTA NÃO FOI NOSSA (medido em 25/09/2026).

            Uma pessoa clicou em "Sincronizar" às 13h30 e levou 429. Naquela
            hora a nossa ÚNICA chamada ao DataJud foi essa: a varredura tinha
            terminado às 06h35, com 164 consultas. O IP de saída do Railway é
            compartilhado, e o vizinho gastou a cota do minuto.

            Não há o que otimizar do nosso lado — o que havia para consertar era
            a mensagem, que dizia "tente novamente em instantes" sem dizer nem o
            porquê nem o quando. A pessoa clica de novo, toma a mesma recusa e
            conclui que o sistema está quebrado.
          */
          const ms = esperaDoRetryAfter(res.headers.get('retry-after')) ?? CNJ_JANELA_MS;
          this.cota.penalizar(ms);
          const segundos = Math.max(1, Math.ceil(this.cota.msDeCastigo / 1000));
          throw new DatajudIndisponivelError(
            'O CNJ recusou por excesso de consultas neste minuto — o limite é do endereço de ' +
              `saída, que dividimos com outros sistemas, e não deste processo. Tente de novo em ${segundos}s; ` +
              'a varredura da madrugada lê este processo de qualquer forma.',
            res.status,
            segundos,
          );
        }
        throw new DatajudIndisponivelError(
          `O CNJ não respondeu à consulta (erro ${res.status}). Nada foi perdido — ` +
            'a varredura da madrugada tenta de novo.',
          res.status,
        );
      }

      const json = (await res.json()) as {
        hits?: { hits?: Array<{ _id?: string; _source?: unknown }> };
      };
      const hits = json?.hits?.hits ?? [];

      const candidatos = this.multiInstancia ? hits : hits.slice(0, 1);
      const instancias: InstanciaDatajud[] = [];
      let descartados = 0;

      for (const hit of candidatos) {
        const fonte = hit?._source as Record<string, any> | undefined;
        if (!fonte) continue;

        // O `match` do Elasticsearch é textual: um documento de OUTRO processo
        // pode pontuar e voltar aqui. Sem esta conferência ele seria gravado sob
        // o NPU pedido, misturando andamento de processo alheio na ficha —
        // o pior erro possível neste módulo.
        const numeroDoDoc = String(fonte.numeroProcesso ?? '').replace(/\D/g, '');
        if (numeroDoDoc && numeroDoDoc !== numero) {
          descartados++;
          continue;
        }

        instancias.push({
          ...this.mapear(fonte, numero),
          // Sem `_id` (não deveria acontecer), monta a chave no mesmo formato do
          // CNJ para a linha continuar reconhecível na próxima sincronização.
          docId: hit._id ?? `${(fonte.tribunal ?? 'ND')}_${(fonte.grau ?? 'G1')}_${numero}`,
        });
      }

      if (descartados) {
        this.logger.warn(
          `[DATAJUD] NPU ${numero}: ${descartados} documento(s) de outro processo descartado(s).`,
        );
      }
      if (!instancias.length) {
        this.logger.log(`[DATAJUD] Nenhum resultado para NPU ${numero} em ${alias}`);
        return [];
      }

      this.logger.log(
        `[DATAJUD] NPU ${numero}: ${instancias.length} instância(s) — ` +
          instancias.map((i) => `${i.grau ?? '?'}:${i.movimentacoes.length}mov`).join(', '),
      );
      return instancias;
    } catch (err) {
      // Erros HTTP tratados acima são repropagados; o resto vira 503 amigável.
      if (err instanceof HttpException) throw err;
      const isTimeout = (err as Error)?.name === 'AbortError';
      this.logger.error(
        `[DATAJUD] Falha ao consultar ${alias} (NPU ${numero}): ${isTimeout ? 'timeout' : (err as Error).message}`,
      );
      /*
        O TIMEOUT SAI TIPADO, e isso deixou de ser detalhe em 10/10/2026.

        Ele caía num `ServiceUnavailableException` cru, com a mesma frase de
        qualquer outra indisponibilidade — a informação "foi o NOSSO relógio
        que desistiu" morria aqui. Resultado: a repescagem do fim da rodada,
        que existe desde 24/09 e recupera 17 de 19, só reconhecia o 429 e
        deixava o timeout de fora. Com a mediana do CNJ em 31s contra um teto
        de 45s, o timeout virou o motivo de falha mais comum (103 de 210 em 12
        dias) — e o único que ninguém tentava de novo.

        `408` é o código de "tempo esgotado" e é lido por `ehDemoraDoCnj`,
        estruturalmente. Ver a nota do 429 em `cota-do-cnj.util`: enquanto o
        reconhecimento depender da frase, reescrever a frase quebra a
        repescagem em silêncio.
      */
      if (isTimeout) {
        throw new DatajudIndisponivelError(
          `O CNJ não respondeu em ${Math.round(this.timeoutMs / 1000)}s. A próxima varredura tenta de novo.`,
          408,
        );
      }
      throw new ServiceUnavailableException('Não foi possível consultar o DATAJUD (CNJ) no momento.');
    } finally {
      clearTimeout(timer);
    }
  }

  /**
   * Um processo pelo NPU — a instância mais relevante.
   *
   * Mantido com a assinatura de sempre para os chamadores que só querem exibir
   * metadados (consulta prévia do modal de importação, formalização de
   * rascunho). Quem precisa gravar o processo usa `buscarInstanciasPorNPU`.
   */
  async buscarProcessoPorNPU(
    npu: string,
    siglaTribunal: string,
    prioridade: PrioridadeCnj = 'ROBO',
  ): Promise<ProcessoDatajud | null> {
    const instancias = await this.buscarInstanciasPorNPU(npu, siglaTribunal, prioridade);
    if (!instancias.length) return null;
    // A escolha completa (baixa, último movimento) exige os dados já gravados;
    // aqui basta a instância que mais recentemente teve andamento.
    return [...instancias].sort((a, b) => ultimoMovimentoMs(b) - ultimoMovimentoMs(a))[0];
  }

  /**
   * Normaliza datas do DATAJUD para ISO-8601 (ou `null` se inválida).
   * O CNJ costuma devolver datas ISO (`2018-05-10T00:00:00.000Z`), mas também
   * aparecem formatos compactos (`yyyyMMddHHmmss` / `yyyyMMdd`). Aceitamos ambos
   * para que uma data mal-formada nunca chegue como `Invalid Date` no Prisma.
   */
  private parseData(v: unknown): string | null {
    if (v == null) return null;
    if (v instanceof Date) return isNaN(v.getTime()) ? null : v.toISOString();
    const s = String(v).trim();
    if (!s) return null;
    if (/^\d{14}$/.test(s)) {
      const iso = `${s.slice(0, 4)}-${s.slice(4, 6)}-${s.slice(6, 8)}T${s.slice(8, 10)}:${s.slice(10, 12)}:${s.slice(12, 14)}Z`;
      const d = new Date(iso);
      return isNaN(d.getTime()) ? null : d.toISOString();
    }
    if (/^\d{8}$/.test(s)) {
      const d = new Date(`${s.slice(0, 4)}-${s.slice(4, 6)}-${s.slice(6, 8)}T00:00:00Z`);
      return isNaN(d.getTime()) ? null : d.toISOString();
    }
    const d = new Date(s);
    return isNaN(d.getTime()) ? null : d.toISOString();
  }

  /**
   * Extrai as partes do processo quando presentes na resposta, normalizando para
   * `{ nome, documento (mascarado), polo, tipoPessoa }`. A API pública em regra
   * não traz partes (LGPD) — então costuma retornar vazio. NÃO desmascara aqui.
   */
  private extrairPartes(src: Record<string, any>): ParteDatajud[] {
    const out: ParteDatajud[] = [];
    const advogadosDe = (p: any): AdvogadoDatajud[] => {
      const lista = p?.advogados ?? p?.advogado ?? p?.representantes ?? [];
      if (!Array.isArray(lista)) return [];
      return lista
        .map((a: any) => ({
          nome: a?.nome ?? a?.nomeAdvogado ?? null,
          oab:
            a?.oab ??
            a?.numeroOAB ??
            (a?.inscricao && a?.ufOab ? `${a.inscricao}/${a.ufOab}` : null) ??
            null,
        }))
        .filter((a: AdvogadoDatajud) => a.nome || a.oab);
    };

    const add = (p: any, poloFallback?: string | null) => {
      if (!p || typeof p !== 'object') return;
      const doc =
        p.documento ??
        p.cpf ??
        p.cpfCnpj ??
        p.numeroDocumento ??
        (Array.isArray(p.documentos)
          ? p.documentos.find((d: any) => /cpf|cnpj/i.test(String(d?.tipo)))?.numero ?? p.documentos[0]?.numero
          : null) ??
        null;
      out.push({
        nome: p.nome ?? p.nomeParte ?? null,
        documento: doc != null ? String(doc) : null,
        polo: this.normalizarPolo(p.polo ?? poloFallback),
        tipoPessoa: p.tipoPessoa ?? p.pessoa ?? null,
        advogados: advogadosDe(p),
      });
    };

    if (Array.isArray(src.partes)) src.partes.forEach((p) => add(p));
    if (Array.isArray(src.poloAtivo)) src.poloAtivo.forEach((p) => add(p, 'ATIVO'));
    if (Array.isArray(src.poloPassivo)) src.poloPassivo.forEach((p) => add(p, 'PASSIVO'));
    if (Array.isArray(src.polos)) {
      src.polos.forEach((grp: any) => {
        const polo = grp?.polo ?? null;
        const membros = grp?.partes ?? grp?.membros ?? [];
        if (Array.isArray(membros)) membros.forEach((p: any) => add(p, polo));
      });
    }
    return out;
  }

  /** "AT"/"ativo"/"POLO ATIVO" → ATIVO; "PA"/"passivo" → PASSIVO. */
  private normalizarPolo(v: unknown): string | null {
    const s = String(v ?? '').trim().toUpperCase();
    if (!s) return null;
    if (s === 'AT' || s.includes('ATIVO')) return 'ATIVO';
    if (s === 'PA' || s.includes('PASSIVO')) return 'PASSIVO';
    return s;
  }

  /**
   * Complementos tabelados → rótulo legível do ato.
   *
   * O CNJ manda, por exemplo, `{descricao: "tipo_de_documento", nome: "Mandado
   * de Citação"}`. Concatenamos os `nome` para virar o "— Mandado de Citação" de
   * "Expedição de documento — Mandado de Citação". Fazemos isso na ESCRITA para
   * a linha do tempo ser uma leitura barata (sem processar JSON a cada abertura).
   */
  private montarDetalhe(complementos: ComplementoDatajud[]): string | null {
    const nomes = complementos
      .map((c) => (c.nome ?? '').trim())
      .filter((n) => n.length > 0)
      // Evita repetir o mesmo rótulo quando o tribunal duplica complementos.
      .filter((n, i, arr) => arr.indexOf(n) === i);
    if (!nomes.length) return null;
    // Deixa a primeira letra maiúscula (o CNJ manda coisas como "sorteio").
    const texto = nomes.join(' · ');
    return texto.charAt(0).toUpperCase() + texto.slice(1);
  }

  /**
   * Complementos do movimento, com FALLBACK entre os formatos que os tribunais
   * usam. Nem todo tribunal manda tudo — e, no mesmo processo, um movimento pode
   * vir completo e o seguinte sem nada.
   *
   *  1. `complementosTabelados` — formato atual: objetos {codigo, descricao, valor, nome}
   *  2. `complementos` / `complemento` — mesma ideia, nomes alternativos
   *  3. `complemento` como STRING (legado): "tipo_de_documento:80:Outros documentos"
   *     ou uma lista dessas strings.
   */
  private extrairComplementos(m: any): ComplementoDatajud[] {
    const brutos = m?.complementosTabelados ?? m?.complementos ?? m?.complemento ?? [];
    const lista = Array.isArray(brutos) ? brutos : [brutos];
    const out: ComplementoDatajud[] = [];

    for (const c of lista) {
      if (!c) continue;

      // Formato legado em texto: "chave:valor:nome" (às vezes só "nome").
      if (typeof c === 'string') {
        const partes = c.split(':').map((p) => p.trim());
        if (partes.length >= 3) {
          out.push({
            codigo: null,
            descricao: partes[0] || null,
            valor: Number.isFinite(Number(partes[1])) ? Number(partes[1]) : null,
            nome: partes.slice(2).join(':') || null,
          });
        } else if (c.trim()) {
          out.push({ codigo: null, descricao: null, valor: null, nome: c.trim() });
        }
        continue;
      }

      if (typeof c === 'object') {
        out.push({
          codigo: typeof c.codigo === 'number' ? c.codigo : null,
          descricao: c.descricao ?? c.chave ?? null,
          valor: typeof c.valor === 'number' ? c.valor : null,
          // Alguns tribunais chamam o rótulo legível de `descricaoComplemento`.
          nome: c.nome ?? c.descricaoComplemento ?? c.valorLiteral ?? null,
        });
      }
    }
    return out.filter((c) => c.nome || c.descricao);
  }

  /** Prioridades legais (Idoso, Réu preso…) — formatos variam por tribunal. */
  private extrairPrioridades(src: Record<string, any>): string[] {
    const brutas = src.prioridades ?? src.prioridade ?? src.tagsProcessuais ?? [];
    const lista = Array.isArray(brutas) ? brutas : [brutas];
    return lista
      .map((p: any) => (typeof p === 'string' ? p : p?.nome ?? p?.descricao ?? null))
      .filter((p: unknown): p is string => typeof p === 'string' && p.trim().length > 0)
      .map((p) => p.trim());
  }

  /**
   * Extrai apenas o essencial da resposta (gigante) do Elasticsearch.
   * NÃO copia dados pessoais além do necessário — só metadados processuais.
   */
  private mapear(src: Record<string, any>, numeroFallback: string): ProcessoDatajud {
    const assuntosBrutos: any[] = Array.isArray(src.assuntos) ? src.assuntos : [];
    const principal = assuntosBrutos.find((a) => a?.principal) ?? assuntosBrutos[0];
    const movimentos: any[] = Array.isArray(src.movimentos) ? src.movimentos : [];
    const nivelSigilo = typeof src.nivelSigilo === 'number' ? src.nivelSigilo : null;

    return {
      numeroCNJ: src.numeroProcesso ? String(src.numeroProcesso).replace(/\D/g, '') : numeroFallback,
      tribunal: src.tribunal ?? null,
      classeProcessual: src.classe?.nome ?? null,
      classeCodigo: typeof src.classe?.codigo === 'number' ? src.classe.codigo : null,
      assuntoPrincipal: principal?.nome ?? null,
      assuntos: assuntosBrutos.map((a) => ({
        codigo: typeof a?.codigo === 'number' ? a.codigo : null,
        nome: a?.nome ?? null,
        principal: !!a?.principal || a === principal,
      })),
      orgaoJulgador: src.orgaoJulgador?.nome ?? null,
      orgaoJulgadorCodigo: src.orgaoJulgador?.codigo != null ? String(src.orgaoJulgador.codigo) : null,
      municipioIBGE:
        typeof src.orgaoJulgador?.codigoMunicipioIBGE === 'number'
          ? src.orgaoJulgador.codigoMunicipioIBGE
          : null,
      grau: src.grau ?? null,
      dataDistribuicao: this.parseData(src.dataAjuizamento),
      valorCausa: typeof src.valorCausa === 'number' ? src.valorCausa : null,
      formato: src.formato?.nome ?? null,
      sistema: src.sistema?.nome ?? null,
      nivelSigilo,
      // Segredo de justiça: qualquer nível acima de 0 restringe o acesso.
      segredoJustica: (nivelSigilo ?? 0) > 0,
      prioridades: this.extrairPrioridades(src),
      atualizadoNoCnjEm: this.parseData(src.dataHoraUltimaAtualizacao),
      // Documentos vêm mascarados; o desmascaramento (só do filiado) é no service.
      partes: this.extrairPartes(src),
      movimentacoes: movimentos
        .map((m) => {
          const complementos = this.extrairComplementos(m);
          return {
            dataMovimento: this.parseData(m?.dataHora),
            descricao: m?.nome ?? null,
            codigoMovimento: typeof m?.codigo === 'number' ? m.codigo : null,
            complementos,
            detalhe: this.montarDetalhe(complementos),
            // Teor do ato: nomes variam entre tribunais.
            conteudo: m?.conteudo ?? m?.descricao ?? m?.texto ?? null,
            orgaoJulgador: m?.orgaoJulgador?.nome ?? null,
          };
        })
        .filter((m): m is MovimentacaoDatajud => !!m.dataMovimento && !!m.descricao)
        .sort((a, b) => new Date(b.dataMovimento).getTime() - new Date(a.dataMovimento).getTime()),
    };
  }
}
