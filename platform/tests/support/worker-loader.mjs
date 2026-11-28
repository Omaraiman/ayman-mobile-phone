// Node's test runner loads the Worker API with a test-only binding. Production uses cloudflare:workers.
import ts from 'typescript';
import { readFile } from 'node:fs/promises';

export async function resolve(specifier, context, next) {
  if (specifier === 'cloudflare:workers') return { url:'portal-test:env', shortCircuit:true };
  if (specifier.startsWith('.') && context.parentURL?.endsWith('.ts') && !/\.[\w]+$/.test(specifier))
    return next(specifier+'.ts', context);
  return next(specifier,context);
}
export async function load(url, context, next) {
  if (url === 'portal-test:env')
    return { format:'module', source:'export const env = globalThis.portalTestEnv;', shortCircuit:true };
  if (url.endsWith('.ts')) {
    const source = await readFile(new URL(url),'utf8');
    return { format:'module', shortCircuit:true, source:ts.transpileModule(source, {
      compilerOptions:{target:ts.ScriptTarget.ES2022,module:ts.ModuleKind.ESNext}
    }).outputText };
  }
  if (url.endsWith('.json') && url.includes('/lib/'))
    return { format:'module', shortCircuit:true, source:'export default '+await readFile(new URL(url),'utf8') };
  return next(url,context);
}

