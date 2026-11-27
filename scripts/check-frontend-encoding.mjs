// Fail early on accidental ANSI saves, rather than failing inside the bundler.
import {readdir,readFile} from 'node:fs/promises';
import {fileURLToPath} from 'node:url';
import {join,relative,extname} from 'node:path';
const root=fileURLToPath(new URL('../frontend/',import.meta.url));
const decoder=new TextDecoder('utf-8',{fatal:true});
const excluded=new Set(['node_modules','dist','vendor','.git']);
let checked=0;
const errors=[];
async function walk(directory){
  for(const entry of await readdir(directory,{withFileTypes:true})){
    if(excluded.has(entry.name)) continue;
    const path=join(directory,entry.name);
    if(entry.isDirectory()) await walk(path);
    else if(['.js','.mjs','.html','.css','.json'].includes(extname(path))){
      checked++;
      try{decoder.decode(await readFile(path));}
      catch{errors.push(relative(root,path));}
    }
  }
}
await walk(root);
if(errors.length){
  process.stderr.write(`Invalid UTF-8 source files (save as UTF-8):\n${errors.join('\n')}\n`);
  process.exitCode=1;
}else process.stdout.write(`UTF-8 source check passed (${checked} files, including Cashbook.js).\n`);
