const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict'),crypto=require('node:crypto'),cp=require('node:child_process');
const [mode,...args]=process.argv.slice(2),name='Upforex-Portal';
const read=f=>JSON.parse(fs.readFileSync(f,'utf8'));
const write=(f,v)=>fs.writeFileSync(f,JSON.stringify(v,null,2)+'\n',{mode:0o600});
const digest=b=>crypto.createHash('sha256').update(b).digest('hex');
function other(list){return list.filter(p=>p.name!==name).map(p=>({name:p.name,id:p.pm_id,pid:p.pid,script:p.pm2_env.pm_exec_path,cwd:p.pm2_env.pm_cwd,interpreter:p.pm2_env.exec_interpreter})).sort((a,b)=>a.id-b.id);}
function attr(tag){return Object.fromEntries([...tag.matchAll(/([\w:-]+)\s*=\s*(?:"([^"]*)"|'([^']*)')/g)].map(m=>[m[1].toLowerCase(),m[2]??m[3]]));}
function assets(html){return [...new Set([...html.matchAll(/<(?:script|link)\b[^>]*>/gi)].map(m=>attr(m[0])).map(a=>a.src||a.href||'').map(s=>s.replace(/^\//,'')).filter(s=>/^(?:main|runtime|polyfills|scripts|styles)\.[a-f0-9]+\.(?:js|css)$/.test(s)))].sort();}
async function health(base,release){
 const browser=path.join(release,'dist/upforex_Frontend/browser');
 const expected=assets(fs.readFileSync(path.join(browser,'index.html'),'utf8'));assert(expected.length>=4);
 const locales=[['','en','en'],['hi','hi','hi'],['ar','ar','ar'],['fr','fr','fr'],['es','es','es'],['de','de','de'],['zh-cn','zh-CN','zh-Hans'],['zh-tw','zh-TW','zh-Hant'],['ja','ja','ja'],['pt','pt','pt-BR'],['ru','ru','ru']];
 const rows=[],headings=new Map();
 for(const inner of ['', '/partnerships/ib-programs']) for(const [prefix,lang] of locales){
  const url=(prefix?'/'+prefix:'')+inner||'/';
  const response=await fetch(base+url,{redirect:'manual',signal:AbortSignal.timeout(20000)});assert.equal(response.status,200,url+' HTTP');
  const html=await response.text(),ht=attr(html.match(/<html\b[^>]*>/i)?.[0]||'');
  assert.equal(ht.lang,lang,url+' lang');assert.equal(ht['data-native-page-ready'],'true',url+' translated SSR ready');
  const links=[...html.matchAll(/<link\b[^>]*>/gi)].map(m=>attr(m[0]));
  const canon=links.filter(a=>a.rel==='canonical');assert.equal(canon.length,1,url+' canonical count');assert.equal(canon[0].href,'https://www.upforex.com'+url,url+' canonical');
  const alternates=links.filter(a=>a.rel==='alternate'&&a.hreflang);
  for(const [pre,,hl] of locales){const target=(pre?'/'+pre:'')+inner||'/';const matches=alternates.filter(a=>a.hreflang===hl);assert.equal(matches.length,1,url+' alternate '+hl);assert.equal(matches[0].href,'https://www.upforex.com'+target);}
  assert.equal(alternates.find(a=>a.hreflang==='x-default')?.href,'https://www.upforex.com'+(inner||'/'));
  assert.deepEqual(assets(html),expected,url+' current browser bundles');
  const h1=(html.match(/<h1\b[^>]*>([\s\S]*?)<\/h1>/i)?.[1]||'').replace(/<[^>]*>/g,'').replace(/\s+/g,' ').trim();assert(h1,url+' SSR H1');
  if(!prefix)headings.set(inner,h1);else assert.notEqual(h1,headings.get(inner),url+' translated H1 must differ from English');
  rows.push({url,lang,status:200,canonical:true,hreflang:true,translatedH1:true});
 }
 for(const prefix of ['hi','ar']){const r=await fetch(base+'/'+prefix+'/',{redirect:'manual',signal:AbortSignal.timeout(10000)});assert.equal(r.status,301,'homepage slash redirect');assert.equal(new URL(r.headers.get('location'),base).pathname,'/'+prefix);}
 for(const file of expected){const r=await fetch(base+'/'+file,{signal:AbortSignal.timeout(20000)});assert.equal(r.status,200,file);assert.equal(digest(Buffer.from(await r.arrayBuffer())),digest(fs.readFileSync(path.join(browser,file))),file+' bytes');}
 const fonts=read(path.join(browser,'assets/fonts/subsets/manifest.json'));
 for(const font of fonts.fonts){const file=font.file.replace(/^src\//,'');const r=await fetch(base+'/'+file,{signal:AbortSignal.timeout(20000)});assert.equal(r.status,200,file);assert.equal(digest(Buffer.from(await r.arrayBuffer())),font.sha256,file+' bytes');}
 const manifest=read(path.join(release,'RECOVERY_MANIFEST.json'));const sitemap=manifest.sitemapCanonicalUrls?await require('./verify-public-sitemap.cjs').verifyPublicSitemap(base,manifest.sitemapCanonicalUrls):{checked:false,reason:'Historical release has no versioned sitemap inventory'};
 console.log(JSON.stringify({passed:true,sitemap,initialSSRPages:rows.length,pages:rows,currentAssets:expected,fontBytesVerified:true}));
}

function shareStaticAssets(release,oldRelease){
 const targetRoot=fs.realpathSync(release),oldRoot=fs.realpathSync(oldRelease);assert.notEqual(targetRoot,oldRoot,'New and current release must differ');
 const oldManifest=path.join(oldRoot,'RECOVERY_MANIFEST.json');if(!fs.existsSync(oldManifest))return {sharedAssets:0,sharedBytes:0};
 const previous=new Map(read(oldManifest).files.map(f=>[f.path,f]));let sharedAssets=0,sharedBytes=0;
 for(const file of read(path.join(targetRoot,'RECOVERY_MANIFEST.json')).files){
  if(!file.path.startsWith('dist/upforex_Frontend/browser/assets/'))continue;
  assert(!file.path.includes('..')&&!path.isAbsolute(file.path));const prior=previous.get(file.path);if(!prior||prior.sha256!==file.sha256)continue;
  const source=path.join(oldRoot,file.path),target=path.join(targetRoot,file.path);if(!fs.existsSync(source)||!fs.lstatSync(source).isFile())continue;
  assert.equal(fs.realpathSync(source),path.resolve(source));assert.equal(fs.realpathSync(target),path.resolve(target));
  if(digest(fs.readFileSync(source))!==file.sha256)continue;
  const temporary=target+'.share-'+process.pid;try{fs.linkSync(source,temporary);fs.renameSync(temporary,target);sharedAssets++;sharedBytes+=file.bytes;}catch(e){if(fs.existsSync(temporary))fs.unlinkSync(temporary);if(!['EXDEV','EPERM','EACCES'].includes(e.code))throw e;}
 }
 let retainedHashedAssets=0;
 for(const file of read(oldManifest).files){
  const relative=file.path.replace('dist/upforex_Frontend/browser/','');
  if(!/^(?:[a-z0-9_-]+\.)?[a-f0-9]{8,}\.(?:js|css)(?:\.(?:br|gz))?$/.test(relative))continue;
  const source=path.join(oldRoot,file.path),target=path.join(targetRoot,file.path);if(fs.existsSync(target)||!fs.existsSync(source))continue;
  assert.equal(fs.realpathSync(source),path.resolve(source));if(digest(fs.readFileSync(source))!==file.sha256)continue;
  try{fs.linkSync(source,target);retainedHashedAssets++;}catch(e){if(!['EXDEV','EPERM','EACCES'].includes(e.code))throw e;}
 }
 return {sharedAssets,sharedBytes,retainedHashedAssets};
}
module.exports={shareStaticAssets};

if(require.main===module)(async()=>{
 if(mode==='seed-cache'){
  const [release,config]=args,old=read(config).apps[0],cache=path.join(old.env?.PUBLIC_CMS_CACHE_DIR||path.join(old.cwd,'var/public-cms'),'snapshot.json');
  assert(path.resolve(release).startsWith('/var/www/Upforex/releases/'));if(!fs.existsSync(cache)){console.log('No previous runtime CMS cache to carry forward.');return;}
  const b=fs.readFileSync(cache),snapshot=JSON.parse(b);assert.equal(snapshot.schema,1);assert.equal(snapshot.source,'https://api.upforex.com/api/v1/blogs/web');assert(Array.isArray(snapshot.articles)&&snapshot.articles.length&&snapshot.articles.length<=1000);assert.equal(digest(JSON.stringify(snapshot.articles)),snapshot.sha256);assert(Number.isFinite(Date.parse(snapshot.fetchedAt))&&Date.parse(snapshot.fetchedAt)<=Date.now()+60000);
  const ids=new Set();for(const a of snapshot.articles){assert(/^[a-f0-9]{24}$/i.test(a._id)&&!ids.has(a._id));ids.add(a._id);for(const key of ['permaLink','title','metaTitle','description','content'])assert(typeof a[key]==='string'&&a[key].trim());}
  if(old.env?.PUBLIC_CMS_CACHE_DIR){console.log('Existing shared frontend CMS cache path is preserved.');return;}
  const target=path.join(release,'var/public-cms');fs.mkdirSync(target,{recursive:true});fs.writeFileSync(path.join(target,'snapshot.json'),b,{mode:0o600});console.log(JSON.stringify({preservedRealPublicCmsCache:true,articles:snapshot.articles.length,fetchedAt:snapshot.fetchedAt,sha256:snapshot.sha256}));
 }else if(mode==='dedup'){
  const old=read(args[1]).apps[0].cwd;assert(path.resolve(old).startsWith('/var/www/Upforex/releases/'));console.log(JSON.stringify(shareStaticAssets(args[0],old)));
 }else if(mode==='manifest'){
  const [release]=args,m=read(path.join(release,'RECOVERY_MANIFEST.json'));assert(/^[a-f0-9]{40}$/.test(m.sourceCommit));if(process.env.EXPECTED_SOURCE_COMMIT)assert.equal(m.sourceCommit,process.env.EXPECTED_SOURCE_COMMIT);assert(m.files.length>1000);
  for(const f of m.files){assert(!f.path.includes('..')&&!path.isAbsolute(f.path));const full=path.resolve(release,f.path);assert(full.startsWith(path.resolve(release)+path.sep));const b=fs.readFileSync(full);assert.equal(b.length,f.bytes,f.path+' size');assert.equal(digest(b),f.sha256,f.path+' SHA256');}console.log('PASS: '+m.files.length+' current-build manifest files match SHA256.');
 }else if(mode==='snapshot'){
  const [listFile,ops,release,runtime,systemNode]=args,list=read(listFile),matches=list.filter(p=>p.name===name);assert.equal(matches.length,1,'Exactly one frontend PM2 app required');
  const p=matches[0].pm2_env;assert.equal(p.exec_mode,'fork_mode','Fork mode required');assert.equal(p.status,'online','Existing backup frontend must be online');assert(fs.existsSync(p.pm_exec_path),'Existing frontend entry must remain available for rollback');assert(fs.existsSync(p.pm_cwd));
  const old={name,script:p.pm_exec_path,cwd:p.pm_cwd,interpreter:(!p.exec_interpreter||p.exec_interpreter==='node')?systemNode:p.exec_interpreter,exec_mode:'fork',instances:1,env:{...p.env},autorestart:p.autorestart!==false,watch:false};
  for(const key of ['args','node_args','kill_timeout','listen_timeout','min_uptime','max_restarts','restart_delay','exp_backoff_restart_delay','max_memory_restart','merge_logs','log_date_format'])if(p[key]!==undefined)old[key]=p[key];
  if(p.pm_out_log_path)old.out_file=p.pm_out_log_path;if(p.pm_err_log_path)old.error_file=p.pm_err_log_path;
  write(path.join(ops,'old.config.json'),{apps:[old]});write(path.join(ops,'new.config.json'),{apps:[{...old,script:path.join(release,'dist/upforex_Frontend/server/main.js'),cwd:release,interpreter:runtime,env:{...old.env,PORT:'4000'}}]});
  write(path.join(ops,'other-processes.json'),other(list));console.log('PASS: private frontend rollback config saved; other PM2 apps recorded.');
 }else if(mode==='guard'){
  const [listFile,ops,release,runtime]=args,list=read(listFile);assert.deepEqual(other(list),read(path.join(ops,'other-processes.json')),'Other PM2 app PID/config changed; inspect before continuing');
  if(release){const f=list.find(p=>p.name===name);assert(f&&f.pid>0);assert.equal(f.pm2_env.pm_exec_path,path.join(release,'dist/upforex_Frontend/server/main.js'));assert.equal(f.pm2_env.pm_cwd,release);assert.equal(f.pm2_env.exec_interpreter,runtime);assert.equal(f.pm2_env.status,'online');}
  console.log('PASS: other PM2 process PIDs and paths unchanged.');
 }else if(mode==='candidate'){
  const [confFile,pidFile,logFile,port]=args,c=read(confFile).apps[0],fd=fs.openSync(logFile,'a',0o600);
  const array=v=>{assert(!v||Array.isArray(v),'Non-array legacy arguments need manual review');return v||[];};
  const proc=cp.spawn(c.interpreter,[...array(c.node_args),c.script,...array(c.args)],{cwd:c.cwd,env:{...process.env,...c.env,PORT:port},stdio:['ignore',fd,fd],detached:true});proc.on('error',err=>{console.error(err.message);process.exitCode=1});assert(proc.pid);fs.writeFileSync(pidFile,String(proc.pid),{mode:0o600});proc.unref();fs.closeSync(fd);
 }else if(mode==='port'){
  const net=require('node:net'),s=net.createServer();s.listen(0,'127.0.0.1',()=>{console.log(s.address().port);s.close()});
 }else if(mode==='health'){await health(args[0].replace(/\/$/,''),args[1]);}
 else throw Error('Unknown release helper mode');
})().catch(e=>{console.error('RELEASE CHECK FAILED: '+e.message);process.exitCode=1});
