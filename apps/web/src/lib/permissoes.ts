// Espelho (frontend) do modelo de permissões definido no backend.
// Mantém em sincronia com apps/api/src/common/permissions/permissoes.constants.ts

import { V } from '@/lib/vocabulario';

export type PerfilUsuario = 'ADMINISTRADOR' | 'COORDENACAO' | 'ADVOGADO' | 'TRIAGEM';
export type NivelPermissao = 'SEM_ACESSO' | 'VISUALIZAR' | 'EDITAR';

export const RANK_NIVEL: Record<NivelPermissao, number> = {
  SEM_ACESSO: 0,
  VISUALIZAR: 1,
  EDITAR: 2,
};

export const NIVEL_LABEL: Record<NivelPermissao, string> = {
  SEM_ACESSO: 'Sem acesso',
  VISUALIZAR: 'Só visualizar',
  EDITAR: 'Visualizar e editar',
};

export type ModuloKey =
  | 'dashboard' | 'atendimentos' | 'processos' | 'agenda' | 'filiados' | 'colaboradores'
  | 'escalas' | 'eventos' | 'formularios' | 'colonia' | 'acessos' | 'cobrancas' | 'recibos' | 'empresas' | 'organizacoes' | 'municipios'
  | 'relatorios' | 'auditoria' | 'usuarios' | 'duplicados';

export interface ModuloInfo {
  key: ModuloKey;
  label: string;
  grupo: 'Principal' | 'Operacional' | 'Administração';
  /** Uma frase sob o nome, na matriz — só quando o nome não diz o que a permissão faz. */
  ajuda?: string;
}

export const MODULOS: ModuloInfo[] = [
  { key: 'dashboard', label: 'Dashboard', grupo: 'Principal' },
  { key: 'atendimentos', label: 'Triagem / Atendimento', grupo: 'Principal' },
  { key: 'processos', label: 'Processos', grupo: 'Principal' },
  { key: 'agenda', label: 'Agenda e Prazos', grupo: 'Principal' },
  { key: 'filiados', label: V.Filiados, grupo: 'Principal' },
  { key: 'colaboradores', label: 'Colaboradores', grupo: 'Principal' },
  { key: 'escalas', label: 'Escalas dos Advogados', grupo: 'Operacional' },
  { key: 'eventos', label: 'Eventos', grupo: 'Operacional' },
  {
    key: 'formularios',
    label: 'Formulários',
    grupo: 'Operacional',
    ajuda: 'Confirmação de presença, tamanho de camisa, inscrição, pesquisa. Quem só visualiza lê as respostas e baixa a planilha, com os dados de quem respondeu. Com edição, a pessoa monta, abre e encerra formulários e descarta respostas.',
  },
  // A edição cresceu (temporadas, quarto da diretoria, sorteio): a matriz diz o que ela abre.
  {
    key: 'colonia',
    label: 'Colônia de Férias',
    grupo: 'Operacional',
    ajuda: `Com edição, a pessoa abre e fecha o link, configura temporadas, guarda e libera quartos da diretoria, aloca, cancela reservas e faz o sorteio. Atualizar o cadastro do ${V.filiado} por uma reserva pede também a edição de ${V.Filiados}.`,
  },
  { key: 'acessos', label: 'Portaria / Acesso ao Clube', grupo: 'Operacional' },
  { key: 'cobrancas', label: 'Cobranças', grupo: 'Operacional' },
  // MÓDULO PRÓPRIO, e não uma aba de Cobranças: quem recebe no balcão é a
  // Triagem, cujo preset tem `cobrancas: SEM_ACESSO`. Ver o espelho da API.
  {
    key: 'recibos',
    label: 'Recibos',
    grupo: 'Operacional',
    ajuda: 'Emitir e reimprimir o recibo de valores recebidos. Com edição, a pessoa também cancela um recibo — o número fica queimado, com o motivo e o nome dela.',
  },
  { key: 'empresas', label: 'Empresas contribuintes (Patronal)', grupo: 'Operacional' },
  // A TELA de órgãos/organizações. O DADO é de `processos` — os mesmos
  // endpoints servem o seletor de partes e o combobox de empregador, e por
  // isso o controller da API continua em `@Modulo('processos')`. Ver a nota
  // longa no espelho do backend.
  { key: 'organizacoes', label: 'Organizações (órgãos e partes)', grupo: 'Operacional' },
  // A chave continua `municipios` (identificador); o rótulo é o nome da tela.
  { key: 'municipios', label: 'Contas públicas (LRF e saúde)', grupo: 'Operacional' },
  // "Cadastros Base" saiu: cargos e departamentos passaram a viver dentro de
  // Colaboradores e seguem a permissão dele.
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
  // 15/09/2026: a fila de cadastros duplicados, que o Administrador delega. Ver o espelho da API.
  {
    key: 'duplicados',
    label: 'Cadastros duplicados',
    grupo: 'Administração',
    ajuda: `Revisar ${V.filiados} cadastrados duas vezes. Com edição, a pessoa consolida — e consolidar apaga um dos cadastros. Só o Administrador libera.`,
  },
];

export const MODULO_KEYS = MODULOS.map((m) => m.key);

/**
 * Módulos que SÓ o Administrador libera ou retira, mesmo de quem gerencia
 * usuários: carregam poder de apagar (trava 5 na API).
 */
export const MODULOS_QUE_SO_O_ADMINISTRADOR_CONCEDE: readonly ModuloKey[] = ['duplicados'];

export function soOAdministradorConcede(modulo: ModuloKey): boolean {
  return MODULOS_QUE_SO_O_ADMINISTRADOR_CONCEDE.includes(modulo);
}
export type MatrizPermissoes = Partial<Record<ModuloKey, NivelPermissao>>;

const todos = (nivel: NivelPermissao): Record<ModuloKey, NivelPermissao> =>
  MODULO_KEYS.reduce((acc, k) => ({ ...acc, [k]: nivel }), {} as Record<ModuloKey, NivelPermissao>);

export const PRESETS_PERFIL: Record<PerfilUsuario, Record<ModuloKey, NivelPermissao>> = {
  ADMINISTRADOR: todos('EDITAR'),
  COORDENACAO: {
    dashboard: 'VISUALIZAR', atendimentos: 'EDITAR', processos: 'EDITAR', agenda: 'EDITAR',
    filiados: 'EDITAR', colaboradores: 'EDITAR', escalas: 'EDITAR', eventos: 'EDITAR', formularios: 'EDITAR', colonia: 'EDITAR',
    // `organizacoes` espelha `processos` em todos os perfis: é a mesma tabela
    // por outra porta. Divergir daria o absurdo de quem edita a parte dentro
    // do processo não poder corrigir o nome dela no cadastro.
    acessos: 'EDITAR', cobrancas: 'EDITAR', recibos: 'EDITAR', empresas: 'EDITAR', organizacoes: 'EDITAR',
    municipios: 'EDITAR',
    relatorios: 'VISUALIZAR', auditoria: 'VISUALIZAR', usuarios: 'SEM_ACESSO',
    // Consolidar apaga cadastro: nenhum perfil nasce com a fila. O Administrador libera.
    duplicados: 'SEM_ACESSO',
  },
  ADVOGADO: {
    dashboard: 'VISUALIZAR', atendimentos: 'VISUALIZAR', processos: 'EDITAR', agenda: 'EDITAR',
    filiados: 'VISUALIZAR', colaboradores: 'SEM_ACESSO', escalas: 'VISUALIZAR', eventos: 'SEM_ACESSO',
    formularios: 'SEM_ACESSO', colonia: 'SEM_ACESSO',
    // O advogado não recebe dinheiro do filiado — e recibo é ato de caixa.
    acessos: 'SEM_ACESSO', cobrancas: 'SEM_ACESSO', recibos: 'SEM_ACESSO', empresas: 'SEM_ACESSO', organizacoes: 'EDITAR',
    municipios: 'VISUALIZAR',
    // Vê relatórios, mas só com os NÚMEROS DELE — o recorte é no serviço.
    relatorios: 'VISUALIZAR', auditoria: 'SEM_ACESSO', usuarios: 'SEM_ACESSO',
    duplicados: 'SEM_ACESSO',
  },
  TRIAGEM: {
    dashboard: 'VISUALIZAR', atendimentos: 'EDITAR', processos: 'SEM_ACESSO', agenda: 'VISUALIZAR',
    // EDITAR: a Triagem É o balcão — ver a nota no espelho da API.
    filiados: 'EDITAR', colaboradores: 'SEM_ACESSO', escalas: 'SEM_ACESSO', eventos: 'SEM_ACESSO',
    // Quem for cuidar de uma festa ganha Formulários pela matriz, pessoa a pessoa.
    formularios: 'SEM_ACESSO', colonia: 'SEM_ACESSO',
    // Quem fica no balcão é quem valida a entrada no clube.
    acessos: 'EDITAR',
    // A secretaria (Triagem) cadastra a empresa e define a senha provisória.
    // `organizacoes` acompanha `processos`, que a Triagem não vê.
    // `recibos: EDITAR` é o PONTO do módulo existir: o balcão recebe a taxa
    // de 2ª via, a diária da colônia e a inscrição do evento.
    cobrancas: 'SEM_ACESSO', recibos: 'EDITAR', empresas: 'EDITAR', organizacoes: 'SEM_ACESSO',
    municipios: 'VISUALIZAR',
    relatorios: 'SEM_ACESSO', auditoria: 'SEM_ACESSO', usuarios: 'SEM_ACESSO',
    duplicados: 'SEM_ACESSO',
  },
};

/** Metadados de exibição dos perfis (cards do formulário). */
export interface PerfilInfo {
  key: PerfilUsuario;
  label: string;
  descricao: string;
}
export const PERFIS: PerfilInfo[] = [
  { key: 'TRIAGEM', label: 'Triagem', descricao: `Atendimento inicial de ${V.filiados} e registro de demandas.` },
  { key: 'ADVOGADO', label: 'Advogado(a)', descricao: 'Acesso a processos, agenda de prazos e acompanhamento jurídico.' },
  { key: 'COORDENACAO', label: 'Coordenação', descricao: 'Gestão de equipe, financeiro e relatórios gerenciais.' },
  { key: 'ADMINISTRADOR', label: 'Administrador', descricao: 'Acesso completo a todos os módulos e configurações.' },
];
export const PERFIL_LABEL: Record<PerfilUsuario, string> = {
  ADMINISTRADOR: 'Administrador', COORDENACAO: 'Coordenação', ADVOGADO: 'Advogado(a)', TRIAGEM: 'Triagem',
};

/** Nível efetivo de um usuário em um módulo (matriz própria → preset do perfil). */
export function nivelEfetivo(
  role: PerfilUsuario | string | null | undefined,
  permissoes: unknown,
  modulo: ModuloKey,
): NivelPermissao {
  if (role === 'ADMINISTRADOR') return 'EDITAR';
  const perfil = (role as PerfilUsuario) in PRESETS_PERFIL ? (role as PerfilUsuario) : 'TRIAGEM';
  const matriz = (permissoes ?? {}) as MatrizPermissoes;
  const doUsuario = matriz?.[modulo];
  if (doUsuario && doUsuario in RANK_NIVEL) return doUsuario;
  return PRESETS_PERFIL[perfil]?.[modulo] ?? 'SEM_ACESSO';
}

/** Pode ao menos visualizar o módulo? (usado no gating de navegação) */
export function podeVer(
  role: PerfilUsuario | string | null | undefined,
  permissoes: unknown,
  modulo: ModuloKey,
): boolean {
  return RANK_NIVEL[nivelEfetivo(role, permissoes, modulo)] >= RANK_NIVEL.VISUALIZAR;
}

/** Pode gravar no módulo? (usado para não exibir ações que a API vai recusar) */
export function podeEditar(
  role: PerfilUsuario | string | null | undefined,
  permissoes: unknown,
  modulo: ModuloKey,
): boolean {
  return RANK_NIVEL[nivelEfetivo(role, permissoes, modulo)] >= RANK_NIVEL.EDITAR;
}

/**
 * Pode EXCLUIR registros do sistema?
 *
 * Regra global: **apenas o ADMINISTRADOR apaga**. A única delegação é a fila de
 * cadastros duplicados, que ele libera na matriz — lá a tela usa
 * `podeEditar(..., 'duplicados')`, e não esta função. O
 * `PermissionsGuard` já barra todo DELETE no backend (a única exceção são as
 * rotas de autoatendimento do próprio perfil), então esta função existe para a
 * TELA não oferecer um botão que a API vai recusar com 403.
 *
 * Use sempre esta função em vez de comparar a role à mão: era a comparação
 * espalhada que fazia alguns componentes esquecerem a regra — a Coordenação
 * chegou a ver "Excluir filiado", que só falhava depois do clique.
 */
export function podeExcluir(role: PerfilUsuario | string | null | undefined): boolean {
  return role === 'ADMINISTRADOR';
}

/**
 * QUEM PODE MEXER EM QUEM — o espelho, na tela, das travas do servidor.
 *
 * O servidor decide (`quem-pode-mexer-em-quem.ts` na API). Isto existe para a
 * tela NÃO OFERECER o que o servidor vai recusar — a mesma regra que já vale no
 * resto do sistema: botão que devolve 403 é pior que botão ausente, porque
 * ensina a pessoa a desconfiar da tela inteira.
 *
 * Foi exatamente o modo de falhar do relato original: o administrador marcou
 * `usuarios: EDITAR` para a coordenação, a tela mostrou "Novo usuário", e o
 * clique voltou "Forbidden resource".
 *
 * NÃO É A SEGURANÇA. Se estas funções sumissem, nada se abriria: a API barra
 * igual. São conforto e honestidade da interface.
 */

/** Só um Administrador cria ou promove outro Administrador. */
export function podeAtribuirPerfilAdmin(role?: PerfilUsuario | null): boolean {
  return role === 'ADMINISTRADOR';
}

/** Conta de Administrador só é alterada (ou excluída) por outro Administrador. */
export function podeMexerNoUsuario(
  meuPerfil: PerfilUsuario | null | undefined,
  perfilDoAlvo: PerfilUsuario,
): boolean {
  if (perfilDoAlvo !== 'ADMINISTRADOR') return true;
  return meuPerfil === 'ADMINISTRADOR';
}

/**
 * O TETO QUE POSSO CONCEDER num módulo: o meu próprio nível efetivo.
 *
 * Sem isto, a coordenação montaria uma matriz com `auditoria: EDITAR` tendo
 * `auditoria: VISUALIZAR` — escalada de privilégio por interposta pessoa, que é
 * o furo clássico de RBAC. O servidor recusa; a tela nem oferece.
 */
export function tetoQuePossoConceder(
  meuPerfil: PerfilUsuario | null | undefined,
  minhasPermissoes: unknown,
  modulo: ModuloKey,
): NivelPermissao {
  if (!meuPerfil) return 'SEM_ACESSO';
  if (meuPerfil === 'ADMINISTRADOR') return 'EDITAR';
  return nivelEfetivo(meuPerfil, minhasPermissoes, modulo);
}
