import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { ESTADO_VAZIO } from '@/lib/formularios-editor';
import { derivarPaleta } from '@/lib/paleta';
import { tenant } from '@/tenant.config';
import { Capa } from './capa';
import { Apresentacao } from './secoes-do-editor';

/**
 * SEM COR PRÓPRIA, O FORMULÁRIO TEM A COR QUE O SINDICATO USA HOJE — a trocada
 * em Configurações → Identidade visual, e não a que veio com o sistema
 * (27/12/2026).
 */
const VERMELHO = '#FB1416';
jest.mock('@/components/identidade-provider', () => ({ useIdentidade: () => ({ corPrimaria: '#FB1416', logos: {} }) }));
jest.mock('./campo-de-texto-rico', () => ({ CampoDeTextoRico: () => null }));

const capa = (cor: string | null) => renderToStaticMarkup(createElement(Capa, { f: { miniaturaUrl: null, cor } }));
const editor = () =>
  renderToStaticMarkup(
    createElement(Apresentacao, { estado: ESTADO_VAZIO, setEstado: () => undefined, exemploDeTitulo: 'Festa', onEnviando: () => undefined }),
  );

it('na lista: sem arte e sem cor, a capa segue as cores da página', () => {
  expect(capa(null)).toContain('from-brand-800 to-brand-600');
  expect(capa(null)).not.toContain('style=');
});

it('na lista: com cor própria, a capa é da cor do formulário', () => {
  expect(capa('#0f4c81')).toMatch(/style="[^"]*--brand-800:\d+ \d+ \d+/);
});

it('no editor: a amostra "Cor do sindicato" mostra a cor trocada na tela', () => {
  const amostra = new RegExp(`<button[^>]*aria-label="Cor do ${tenant.sigla}"[^>]*style="background-color:([^"]+)"`).exec(editor());
  expect(amostra?.[1]).toBe(derivarPaleta(VERMELHO)!['800']);
});
