import { UserRole } from '@prisma/client';

/**
 * Modelo de permissões por módulo (matriz por usuário).
 *
 * Cada usuário tem um PERFIL (UserRole) que define um preset de permissões, e
 * pode ter uma matriz própria (`User.permissoes`) que sobrescreve o preset,
 * módulo a módulo. A resolução efetiva é: matriz do usuário → preset do perfil.
 *
 * O ADMINISTRADOR tem acesso total e é o ÚNICO que pode apagar (DELETE) qualquer
 * coisa no sistema — regra aplicada globalmente no PermissionsGuard. A única
 * delegação é a fila de cadastros duplicados (`@ExclusaoDelegada`), e quem a
 * libera na matriz é ele (15/09/2026).
 */

export type NivelPermissao = 'SEM_ACESSO' | 'VISUALIZAR' | 'EDITAR';

/** Ranking para comparação (EDITAR abrange VISUALIZAR). */
export const RANK_NIVEL: Record<NivelPermissao, number> = {
  SEM_ACESSO: 0,
  VISUALIZAR: 1,
  EDITAR: 2,
};

export type ModuloKey =
  | 'dashboard'
  | 'atendimentos'
  | 'processos'
  | 'agenda'
  | 'filiados'
  | 'colaboradores'
  | 'escalas'
  | 'eventos'
  | 'formularios'
  | 'colonia'
  | 'acessos'
  | 'cobrancas'
  | 'recibos'
  | 'empresas'
  | 'organizacoes'
  | 'municipios'
  | 'relatorios'
  | 'auditoria'
  | 'usuarios'
  | 'duplicados';

export interface ModuloInfo {
  key: ModuloKey;
  label: string;
  grupo: 'Principal' | 'Operacional' | 'Administração';
}

/** Registro dos módulos permissionáveis (ordem de exibição na matriz). */
export const MODULOS: ModuloInfo[] = [
  { key: 'dashboard', label: 'Dashboard', grupo: 'Principal' },
  { key: 'atendimentos', label: 'Triagem / Atendimento', grupo: 'Principal' },
  { key: 'processos', label: 'Processos', grupo: 'Principal' },
  { key: 'agenda', label: 'Agenda e Prazos', grupo: 'Principal' },
  { key: 'filiados', label: 'Filiados', grupo: 'Principal' },
  { key: 'colaboradores', label: 'Colaboradores', grupo: 'Principal' },
  { key: 'escalas', label: 'Escalas dos Advogados', grupo: 'Operacional' },
  { key: 'eventos', label: 'Eventos', grupo: 'Operacional' },
  /**
   * MÓDULO PRÓPRIO, e não uma aba de Eventos (27/12/2026): serve também para o
   * que não é evento (tamanho de camisa, pesquisa), e quem cuida da festa não
   * precisa, por isso, mexer na inscrição e no certificado dos eventos.
   */
  { key: 'formularios', label: 'Formulários', grupo: 'Operacional' },
  { key: 'colonia', label: 'Colônia de Férias', grupo: 'Operacional' },
  { key: 'acessos', label: 'Portaria / Acesso ao Clube', grupo: 'Operacional' },
  { key: 'cobrancas', label: 'Cobranças', grupo: 'Operacional' },
  /**
   * MÓDULO PRÓPRIO, e não uma aba de `cobrancas` — a decisão que mais importa
   * neste cadastro.
   *
   * Quem pega o dinheiro no balcão é a TRIAGEM, e o preset dela tem
   * `cobrancas: SEM_ACESSO`. Pendurar o recibo ali daria o absurdo de a
   * pessoa que recebe não poder entregar o papel. Separado, o sindicato
   * decide os dois independentemente: quem monta carnê e quem dá recibo não
   * são, necessariamente, as mesmas pessoas.
   */
  { key: 'recibos', label: 'Recibos', grupo: 'Operacional' },
  { key: 'empresas', label: 'Empresas contribuintes (Patronal)', grupo: 'Operacional' },
  /**
   * A TELA de cadastro de órgãos/organizações (`partes_externas`).
   *
   * NÃO é o dado — o dado é de `processos`, e o `PartesExternasController`
   * segue com `@Modulo('processos')` de propósito: os MESMOS endpoints
   * alimentam o seletor de partes do processo e o combobox de empregador do
   * vínculo profissional. Gatear o controller aqui derrubaria as duas coisas
   * num cliente sem esta tela.
   *
   * Existe como módulo separado porque colide com `empresas` em quem tem os
   * dois: no SENATEPI "Empresas" (patronal, faz repasse) e "Organizações"
   * (órgão/parte) apareceriam lado a lado, mesmo ícone, nomes sinônimos, e
   * obrigariam a cadastrar o mesmo hospital duas vezes. Enquanto os dois
   * cadastros não forem unificados, a tela fica só onde não há ambiguidade.
   */
  { key: 'organizacoes', label: 'Organizações (órgãos e partes)', grupo: 'Operacional' },
  // Rótulo "Contas públicas": é o nome da tela no menu. A CHAVE continua
  // `municipios` — chave de permissão é identificador, e trocá-la apagaria o
  // nível de quem já tem matriz própria.
  { key: 'municipios', label: 'Contas públicas (LRF e saúde)', grupo: 'Operacional' },
  // "Cadastros Base" saiu: cargos e departamentos são listas de apoio de
  // Colaboradores e seguem a permissão DELE. Uma linha só para editar duas
  // listas não se pagava — e não valia nada, porque o controller checava
  // `@Roles` em vez do módulo.
  /**
   * MÓDULO PRÓPRIO, e não uma aba do painel.
   *
   * Relatório de equipe mostra quanto cada pessoa entregou, quanto tem em
   * aberto e quanto está atrasado. É instrumento de GESTÃO, do mesmo tipo da
   * carga da equipe — e a decisão de quem enxerga isso é do sindicato, não
   * nossa. Sem chave própria, ou ficaria escondido para sempre atrás de
   * `@Roles`, ou apareceria para todo mundo que tem o painel.
   */
  { key: 'relatorios', label: 'Relatórios', grupo: 'Administração' },
  { key: 'auditoria', label: 'Logs de Auditoria', grupo: 'Administração' },
  { key: 'usuarios', label: 'Usuários e Perfis', grupo: 'Administração' },
  /**
   * O MUTIRÃO DE CADASTROS DUPLICADOS DE FILIADOS (15/09/2026).
   *
   * Não é "editar filiado": consolidar APAGA um cadastro, e "não é duplicado"
   * tira o par da fila. Por isso nasce SEM_ACESSO em todo perfil e só o
   * Administrador libera ou retira (trava 5 em `quem-pode-mexer-em-quem.ts`).
   * Com EDITAR aqui, a pessoa apaga pela fila — a única exclusão delegável.
   */
  { key: 'duplicados', label: 'Cadastros duplicados', grupo: 'Administração' },
];

export const MODULO_KEYS = MODULOS.map((m) => m.key);

/**
 * Módulos que SÓ o Administrador libera ou retira, mesmo de quem gerencia
 * usuários: carregam poder de apagar. A marca `@ExclusaoDelegada` só vale neles.
 */
export const MODULOS_QUE_SO_O_ADMINISTRADOR_CONCEDE: readonly ModuloKey[] = ['duplicados'];

type MatrizPermissoes = Record<ModuloKey, NivelPermissao>;

const todos = (nivel: NivelPermissao): MatrizPermissoes =>
  MODULO_KEYS.reduce((acc, k) => ({ ...acc, [k]: nivel }), {} as MatrizPermissoes);

/**
 * Presets por perfil. O admin picar um perfil no formulário pré-preenche a matriz
 * com estes valores (que podem então ser ajustados módulo a módulo).
 */
export const PRESETS_PERFIL: Record<UserRole, MatrizPermissoes> = {
  ADMINISTRADOR: todos('EDITAR'),

  COORDENACAO: {
    dashboard: 'VISUALIZAR',
    atendimentos: 'EDITAR',
    processos: 'EDITAR',
    agenda: 'EDITAR',
    filiados: 'EDITAR',
    colaboradores: 'EDITAR',
    escalas: 'EDITAR',
    eventos: 'EDITAR',
    formularios: 'EDITAR',
    colonia: 'EDITAR',
    // A portaria é operação de balcão: coordenação e triagem validam entrada.
    acessos: 'EDITAR',
    cobrancas: 'EDITAR',
    recibos: 'EDITAR',
    empresas: 'EDITAR',
    // Espelha `processos` em todos os perfis: é a mesma tabela, vista por
    // outra porta. Divergir daria o absurdo de quem edita a parte dentro do
    // processo não poder corrigir o nome dela na tela de cadastro.
    organizacoes: 'EDITAR',
    // Quem senta na mesa de negociação com a prefeitura é quem precisa poder
    // mandar buscar o número atualizado no Tesouro e corrigir uma ligação errada.
    municipios: 'EDITAR',
    relatorios: 'VISUALIZAR',
    auditoria: 'VISUALIZAR',
    usuarios: 'SEM_ACESSO',
    // Consolidar apaga cadastro: nenhum perfil nasce com a fila. O Administrador libera.
    duplicados: 'SEM_ACESSO',
  },

  ADVOGADO: {
    dashboard: 'VISUALIZAR',
    atendimentos: 'VISUALIZAR',
    processos: 'EDITAR',
    agenda: 'EDITAR',
    filiados: 'VISUALIZAR',
    colaboradores: 'SEM_ACESSO',
    escalas: 'VISUALIZAR',
    eventos: 'SEM_ACESSO',
    // Acompanha `eventos`: a resposta traz nome, telefone e CPF de muita gente.
    formularios: 'SEM_ACESSO',
    colonia: 'SEM_ACESSO',
    acessos: 'SEM_ACESSO',
    cobrancas: 'SEM_ACESSO',
    // O advogado não recebe dinheiro do filiado — e recibo é ato de caixa.
    recibos: 'SEM_ACESSO',
    empresas: 'SEM_ACESSO',
    // O advogado edita partes dentro do processo; corrigir o cadastro delas
    // é a mesma atribuição.
    organizacoes: 'EDITAR',
    // Consulta: o dado fiscal entra na peça e na audiência. Curar o catálogo
    // não é atribuição de quem litiga.
    municipios: 'VISUALIZAR',
    /**
     * VÊ RELATÓRIOS, mas só com os NÚMEROS DELE.
     *
     * O recorte é no SERVIÇO, e não na permissão: um relatório de equipe que
     * mostrasse a produção dos nove colegas para cada advogado seria ranking, e
     * ranking em time pequeno corrói mais do que informa. O que o advogado
     * precisa é do próprio espelho — o que entregou, o que tem em aberto, o que
     * está atrasado.
     */
    relatorios: 'VISUALIZAR',
    auditoria: 'SEM_ACESSO',
    usuarios: 'SEM_ACESSO',
    duplicados: 'SEM_ACESSO',
  },

  TRIAGEM: {
    dashboard: 'VISUALIZAR',
    atendimentos: 'EDITAR',
    processos: 'SEM_ACESSO',
    agenda: 'VISUALIZAR',
    /**
     * EDITAR, e não VISUALIZAR — corrigido em 21/08/2026 junto com o gate.
     *
     * A Triagem É o balcão: cadastrar filiado e atualizar cadastro é a função
     * dela, e as rotas sempre permitiram (`@Roles(..., TRIAGEM)` em POST e
     * PATCH de /filiados). O preset dizia VISUALIZAR e ninguém percebia porque
     * o módulo `filiados` NÃO passava pela matriz — o `PermissionsGuard` só
     * enxergava `@ModuloTenant`, que é outra chave, e caía no `@Roles`.
     *
     * Ao ligar a matriz, manter VISUALIZAR aqui tiraria do balcão a função
     * principal dele. Isto NÃO é uma concessão nova: é escrever o acesso que a
     * Triagem já exerce todo dia.
     */
    filiados: 'EDITAR',
    colaboradores: 'SEM_ACESSO',
    escalas: 'SEM_ACESSO',
    eventos: 'SEM_ACESSO',
    // Quem for cuidar de uma festa ganha pela matriz, pessoa a pessoa.
    formularios: 'SEM_ACESSO',
    colonia: 'SEM_ACESSO',
    // Quem fica no balcão é quem valida a entrada no clube.
    acessos: 'EDITAR',
    cobrancas: 'SEM_ACESSO',
    /**
     * EDITAR, e é o PONTO deste módulo existir.
     *
     * O balcão é quem recebe a taxa de 2ª via, a diária da colônia e a
     * inscrição do evento — e quem a pessoa olha quando pede "me dá um
     * recibo". Sem isto, a função nasceria inútil para quem mais a usa.
     */
    recibos: 'EDITAR',
    // A secretaria (Triagem) é quem cadastra a empresa e define a senha provisória.
    empresas: 'EDITAR',
    // Acompanha `processos`, que a Triagem não vê.
    organizacoes: 'SEM_ACESSO',
    // VISUALIZAR, e não SEM_ACESSO: é o balcão que cadastra filiado, e o seletor
    // de município lê deste módulo. Sem isto o campo Cidade quebraria com 403
    // justamente para quem mais o usa.
    municipios: 'VISUALIZAR',
    // Relatório de equipe é instrumento de gestão jurídica; o balcão tem a
    // própria fila no painel.
    relatorios: 'SEM_ACESSO',
    auditoria: 'SEM_ACESSO',
    usuarios: 'SEM_ACESSO',
    duplicados: 'SEM_ACESSO',
  },
};

/** Nível efetivo de um usuário em um módulo (matriz própria → preset do perfil). */
export function nivelEfetivo(
  role: UserRole,
  permissoes: unknown,
  modulo: ModuloKey,
): NivelPermissao {
  if (role === UserRole.ADMINISTRADOR) return 'EDITAR';
  const matriz = (permissoes ?? {}) as Partial<Record<ModuloKey, NivelPermissao>>;
  const doUsuario = matriz?.[modulo];
  if (doUsuario && doUsuario in RANK_NIVEL) return doUsuario;
  return PRESETS_PERFIL[role]?.[modulo] ?? 'SEM_ACESSO';
}

/** Sanitiza uma matriz recebida do cliente, mantendo só módulos/níveis válidos. */
export function sanitizarPermissoes(entrada: unknown): Partial<Record<ModuloKey, NivelPermissao>> {
  const out: Partial<Record<ModuloKey, NivelPermissao>> = {};
  if (!entrada || typeof entrada !== 'object') return out;
  for (const k of MODULO_KEYS) {
    const v = (entrada as Record<string, unknown>)[k];
    if (typeof v === 'string' && v in RANK_NIVEL) out[k] = v as NivelPermissao;
  }
  return out;
}
