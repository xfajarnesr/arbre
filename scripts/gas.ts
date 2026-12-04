// npm run gas → apps-script/Codi.gs (vegeu src/node/gasBuild.ts).
import { writeFileSync } from 'node:fs';
import { CODI_GS, generaCodiGs } from '../src/node/gasBuild';

const text = await generaCodiGs();
writeFileSync(CODI_GS, text);
console.log(`apps-script/Codi.gs: ${(text.length / 1024).toFixed(0)} kB, ${text.split('\n')[3].trim()}`);
