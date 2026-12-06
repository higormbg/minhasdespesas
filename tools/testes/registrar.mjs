// Carregado antes dos testes (node --import): ambiente de navegador mínimo e o app em modo
// demonstração (dados fictícios de web/js/mock-data.js), sem tocar na API nem em dados reais.
import { register } from 'node:module';
import './ambiente.mjs';

register('./ganchos.mjs', import.meta.url);
