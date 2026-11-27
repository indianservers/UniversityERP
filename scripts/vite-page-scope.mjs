import {existsSync} from 'node:fs';
import {extname,relative} from 'node:path';
// Resolve changed modules to actual page entrypoints; unknown graphs retain Vite's fallback.
export function reloadPages(modules,root,exists=existsSync){
 const seen=new Set(),pages=new Set();let unknown=false;
 function visit(module){if(seen.has(module))return;seen.add(module);const file=module.file||module.id?.split('?')[0];let page;
  if(file&&extname(file)==='.html')page=file;
  else if(file&&['.js','.mjs'].includes(extname(file))){const html=file.replace(/\.m?js$/,'.html');if(exists(html))page=html;}
  if(page)pages.add('/'+relative(root,page).replaceAll('\\','/'));
  const importers=[...(module.importers||[])];if(!importers.length&&!page)unknown=true;
  importers.forEach(visit);
 }
 modules.forEach(visit);
 // Vite intentionally treats /index.html as a global reload. Keep that fallback.
 return unknown||!pages.size||pages.has('/index.html')?null:[...pages].sort();
}
