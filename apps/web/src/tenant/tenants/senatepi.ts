import type { PaletaMarca, TenantConfigWeb } from '../tenant.types';

/**
 * Paleta institucional do SENATEPI — ESCALA COMPLETA.
 *
 * Faltavam 100, 200, 300, 500 e 700. Como o Tailwind não emite classe para tom
 * inexistente, `bg-brand-700 text-white` virava texto branco sobre fundo
 * branco. O 700 foi escolhido escuro o bastante para passar em contraste AA
 * (4.6:1) com texto branco — o caso das abas e dos botões primários.
 */
const PALETA_SENATEPI: PaletaMarca = {
  900: '#145E07',
  800: '#1B7F0A', // Verde escuro (institucional)
  700: '#2C860F',
  600: '#4FA11B', // Verde médio
  500: '#75B32C',
  400: '#9BC53D', // Verde claro
  300: '#B5D268',
  200: '#D0E29E',
  100: '#E4F0CC',
  50: '#F1F8E9',
};

/** SENATEPI — Sindicato da Enfermagem do Piauí. Cliente nº 1, em produção. */
export const senatepi: TenantConfigWeb = {
  id: 'senatepi',
  sigla: 'SENATEPI',
  nome: 'SINDICATO DOS ENFERMEIROS, AUXILIARES E TÉCNICOS EM ENFERMAGEM DO ESTADO DO PIAUÍ',
  /*
    "O sindicato é da enfermagem e não dos enfermeiros" — o dono, 25/09/2026.
    Auxiliares e técnicos são duas das três categorias do nome completo.
  */
  descricao: 'Sindicato da Enfermagem do Piauí',
  paleta: PALETA_SENATEPI,
  vocabulario: {
    filiado: 'filiado',
    filiados: 'filiados',
    matricula: 'matrícula',
    // Hospitais e clínicas — cada empregador é uma pessoa jurídica distinta.
    empregador: 'Instituição / Empresa',
    lotacaoDica: 'Setor, unidade ou ala',
  },
  // `acessos` (portaria do clube) fica de fora: a colônia do SENATEPI tem
  // controle próprio, com regra de reserva e sorteio. A portaria nasceu para
  // o clube do SINDSERM e ligá-la aqui só somaria um menu sem uso.
  //
  // `organizacoes` esteve de fora enquanto colidia com `empresas`. Depois da
  // unificação (uma organização, com o dossiê patronal pendurado nela) os dois
  // itens deixaram de ser redundantes: um é o CADASTRO, o outro é o TRABALHO
  // patronal sobre quem contribui. Ver a nota completa no arquivo da API.
  modulos: [
    'dashboard', 'atendimentos', 'processos', 'agenda', 'filiados',
    // A fila de cadastros duplicados acompanha `filiados` (15/09/2026).
    'duplicados',
    'colaboradores', 'escalas', 'eventos', 'formularios', 'colonia', 'cobrancas',
    // O recibo do valor recebido — ligado SÓ aqui por ora. No SINDSERM a
    // contribuição vem por desconto em folha da Prefeitura e não há caixa
    // (nem `cobrancas`): uma tela de recibo lá seria uma tela sem dinheiro
    // para receber. O código é compartilhado; ligar é acrescentar esta linha.
    'recibos',
    'empresas', 'organizacoes', 'municipios',
    'relatorios', 'auditoria', 'usuarios',
  ],
  // O SENATEPI usa todos os campos do cadastro.
  camposOcultos: [],
  /**
   * Categoria fechada: os três cargos da enfermagem, com escape para o caso
   * atípico (enfermeiro em função administrativa). É esta lista que permite
   * contar quantos técnicos há em cada empregador.
   */
  cargos: ['Enfermeiro(a)', 'Técnico(a) em Enfermagem', 'Auxiliar de Enfermagem'],
};
