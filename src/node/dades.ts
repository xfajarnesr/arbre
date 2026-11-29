// Quin fitxer de dades fan servir el visor, el pòster i el banc de proves: el net si existeix, sinó el brut.
import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import type { TreeFile } from '../model/types';

export function carregaDefinitiu(app: string): TreeFile {
  const net = resolve(app, 'data/definitiu-net.json');
  const brut = resolve(app, 'data/definitiu.json');
  if (existsSync(net)) return JSON.parse(readFileSync(net, 'utf8')) as TreeFile;
  console.warn('⚠ data/definitiu-net.json no existeix: es fan servir les dades sense corregir (npm run corregir).');
  return JSON.parse(readFileSync(brut, 'utf8')) as TreeFile;
}
