const {test}=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const {PublicBlogStore,PublicCmsError,STALE_REVIEW_AFTER_MS,snapshotHash,validateSnapshot,CMS_ORIGIN}=require('../tmp/public-cms-tests/public-blog-store.js');
const original=JSON.parse(fs.readFileSync('server/data/public-blog-snapshot.json','utf8'));
const now=Date.parse(original.fetchedAt)+1000;
function setup(t,{articles=structuredClone(original.articles),at=now-1000,...options}={}){
 // Original contract cases exercise the list fallback when metadata discovery is unavailable.
 if(options.fetcher){const legacy=options.fetcher;options.fetcher=(url,settings)=>url===CMS_ORIGIN+'/sitemap.xml'?Promise.resolve(new Response('',{status:503})):legacy(url,settings);}
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'upforex-public-cms-'));t.after(()=>fs.rmSync(dir,{recursive:true,force:true}));
 const seed=path.join(dir,'seed.json'),cacheFile=path.join(dir,'cache','snapshot.json');
 const snapshot={schema:1,source:CMS_ORIGIN+'/api/v1/blogs/web',fetchedAt:new Date(at).toISOString(),articles,sha256:snapshotHash(articles)};
 fs.writeFileSync(seed,JSON.stringify(snapshot));return {store:new PublicBlogStore({seed,cacheFile,now:()=>now,...options}),seed,cacheFile,articles};
}
test('listing retains exact English cards and real 7-page pagination; omits article bodies/scripts',t=>{
 const {store,articles}=setup(t);const first=store.read('',new URLSearchParams('pageNum=1&pageLimit=10&search='));
 assert.equal(first.data.length,10);assert.equal(first.metaData.totalDocs,61);assert.equal(first.metaData.totalPage,7);
 for(let i=0;i<10;i++){for(const key of Object.keys(first.data[i]))assert.deepEqual(first.data[i][key],articles[i][key]);assert(!('content'in first.data[i]));assert(!('customScripts'in first.data[i]));}
 const seen=[];for(let page=1;page<=7;page++)seen.push(...store.read('',new URLSearchParams('pageNum='+page)).data.map(a=>a._id));
 assert.equal(new Set(seen).size,61);assert.deepEqual(seen,articles.map(a=>a._id));assert.equal(store.read('',new URLSearchParams('pageNum=8')).data.length,0);
 assert(Buffer.byteLength(JSON.stringify(first))<12000);
});
test('all 61 full detail bodies, CTA links, tags and stored IDs are unmodified',t=>{
 const {store,articles}=setup(t);for(const a of articles){const result=store.read('/'+encodeURIComponent(a.permaLink)).data;
 for(const field of Object.keys(result))assert.deepEqual(result[field],a[field]);assert.equal(result.content,a.content);assert.equal(result.permaLink,a.permaLink);}
});
test('recommended articles use the existing category-or-tag relationship, exclude self and limit six',t=>{
 const {store,articles}=setup(t);for(const a of articles){const related=store.read('/'+encodeURIComponent(a.permaLink)+'/recommended').data;
 assert(related.length<=6);for(const card of related){const source=articles.find(row=>row._id===card._id);assert.notEqual(card._id,a._id);assert(source.categories.some(c=>a.categories.some(x=>x._id===c._id))||source.tags.some(tag=>a.tags.includes(tag)));assert.deepEqual(Object.keys(card).sort(),['_id','description','permaLink','title']);}}
});
test('search is literal, case-insensitive title/textField search; malformed pagination returns 400',t=>{
 const {store,articles}=setup(t);const results=store.read('',new URLSearchParams('search=GOLD&pageLimit=100'));
 assert.deepEqual(results.data.map(a=>a._id),articles.filter(a=>[a.title,a.textField].some(v=>typeof v==='string'&&v.toLowerCase().includes('gold'))).map(a=>a._id));
 assert.equal(store.read('',new URLSearchParams('search=%28%3F%3D.*%29')).data.length,0);
 for(const q of ['pageNum=0','pageNum=-1','pageNum=NaN','pageNum=1.2','pageLimit=101','pageLimit=0','search='+('a'.repeat(201))])assert.throws(()=>store.read('',new URLSearchParams(q)),e=>e.status===400);
 assert.throws(()=>store.read('/%zz'),e=>e.status===400);
});
test('known obsolete and unknown slugs retain 404, never manufacture articles',t=>{
 const {store}=setup(t);for(const slug of ['real-time-forex-trading-platform','audit-missing-article','__proto__'])assert.throws(()=>store.read('/'+slug),e=>e.status===404);
});
test('snapshot provenance, duplicate IDs, incomplete body and tampering are rejected',t=>{
 for(const mutate of [x=>x.articles[0].content='',x=>x.articles[1]._id=x.articles[0]._id,x=>x.articles[0].title='altered',x=>x.source='https://evil.invalid',x=>x.fetchedAt='2099-01-01']){
 const value=structuredClone(original);mutate(value);assert.throws(()=>validateSnapshot(value,now));}
 const {seed}=setup(t);fs.writeFileSync(seed,'not JSON');const store=new PublicBlogStore({seed,now:()=>now});assert.equal(store.status().usable,false);assert.throws(()=>store.read(''),e=>e.status===503);
});
test('old valid content stays readable during an outage, with explicit freshness attention status',t=>{
 const {store}=setup(t,{at:now-STALE_REVIEW_AFTER_MS-1});assert.equal(store.status().usable,true);assert.equal(store.status().stale,true);assert.equal(store.status().needsCmsAttention,true);assert.equal(store.read('').data.length,10);assert.equal(STALE_REVIEW_AFTER_MS,7*86400000);
});
test('background refresh coalesces callers, returns cached body immediately and atomically persists real old-contract data',async t=>{
 let calls=0,unblock;const deferred=new Promise(resolve=>unblock=resolve);const articles=structuredClone(original.articles);articles[0].title='Existing CMS title updated by its owner';
 const {store,cacheFile}=setup(t,{at:now-600001,fetcher:async(url,options)=>{calls++;assert.equal(url,CMS_ORIGIN+'/api/v1/blogs/web?pageNum=1&pageLimit=100&search=');assert(!options.headers.authorization);await deferred;return Response.json({status:true,data:articles,metaData:{totalPage:61}});}});
 for(let i=0;i<100;i++)store.refreshInBackground();assert.equal(store.read('').data[0].title,original.articles[0].title);
 await new Promise(resolve=>setImmediate(resolve));assert.equal(calls,1);
 unblock();await store.waitForRefresh();assert.equal(store.read('').data[0].title,articles[0].title);assert.equal(store.status().stale,false);assert.equal(store.status().persisted,true);
 assert.equal(JSON.parse(fs.readFileSync(cacheFile)).articles[0].title,articles[0].title);assert.equal(store.status().lastError,undefined);
 store.refreshInBackground();assert.equal(calls,1);
});
test('522, failed status, invalid JSON and incomplete content never replace the last valid cache',async t=>{
 for(const response of [()=>new Response('',{status:522}),()=>Response.json({status:false,data:[]}),()=>new Response('{'),()=>Response.json({status:true,data:[{title:'partial'}]})]){
 let calls=0;const {store}=setup(t,{at:now-600001,fetcher:async()=>{calls++;return response();}});const hash=store.status().sourceSha256;
 store.refreshInBackground();await store.waitForRefresh();assert.equal(store.status().sourceSha256,hash);assert.equal(store.status().usable,true);assert(store.status().lastError);store.refreshInBackground();assert.equal(calls,1);
 }
});
test('real refresh success replaces removed articles, preserves no stale deletion after successful inventory',async t=>{
 const remaining=original.articles.slice(1);const {store}=setup(t,{at:now-600001,fetcher:async()=>Response.json({status:true,data:remaining,metaData:{totalPage:60}})});
 store.refreshInBackground();await store.waitForRefresh();assert.equal(store.read('').metaData.totalDocs,60);assert.throws(()=>store.read('/'+encodeURIComponent(original.articles[0].permaLink)),e=>e.status===404);
});
test('multiple old-contract pages stop on short batch rather than incorrect totalPage document count',async t=>{
 const articles=Array.from({length:105},(_,i)=>({...structuredClone(original.articles[0]),_id:(i+1).toString(16).padStart(24,'0'),permaLink:'article-'+i}));let calls=0;
 const {store}=setup(t,{at:now-600001,fetcher:async url=>{const page=Number(new URL(url).searchParams.get('pageNum'));calls++;return Response.json({status:true,data:articles.slice((page-1)*100,page*100),metaData:{totalPage:105}});}});
 store.refreshInBackground();await store.waitForRefresh();assert.equal(calls,2);assert.equal(store.read('').metaData.totalDocs,105);assert.equal(store.read('').metaData.totalPage,11);
});
test('compiled CMS store is server-only, never imported into public browser AppModule',()=>{
 const app=fs.readFileSync('src/app/app.module.ts','utf8');assert(!app.includes('public-blog-store'));assert(!app.includes('ServerPublicBlogInterceptor'));assert(!fs.existsSync('src/assets/public-blog-snapshot.json'));
});

// Primary production discovery: real sitemap versions plus existing public detail reads.
const {cmsArticleVersions}=require('../tmp/public-cms-tests/public-cms-sitemap.js');
const xmlEscape=value=>String(value).replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;');
const cmsXml=articles=>'<?xml version="1.0"?><urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">'+articles.map(a=>'<url><loc>'+xmlEscape('https://www.upforex.com/blogs/'+a.permaLink)+'</loc><lastmod>'+a.updatedAt+'</lastmod></url>').join('')+'</urlset>';
function primaryStore(t,{cached=structuredClone(original.articles.slice(0,2)),source=structuredClone(cached),fetcher,clock=()=>now,at=now-600001}={}){
 const fixture=setup(t,{articles:cached,at});const calls=[];
 const transport=fetcher||async function(url,options){calls.push(url);assert(!options.headers.authorization);assert.equal(options.redirect,'error');if(url===CMS_ORIGIN+'/sitemap.xml')return new Response(cmsXml(source));
  if(url.includes('/api/v1/blogs/web/')){const slug=decodeURIComponent(url.split('/api/v1/blogs/web/')[1]);const a=source.find(a=>a.permaLink===slug);return Response.json({status:!!a,data:a});}
  throw Error('Bulk listing must not be needed for sitemap discovery');};
 return {...fixture,store:new PublicBlogStore({seed:fixture.seed,cacheFile:fixture.cacheFile,now:clock,fetcher:transport}),calls,source};
}
test('published sitemap versions add real new posts and update edits without the stalled bulk endpoint',async t=>{
 const cached=structuredClone(original.articles.slice(0,2)),source=structuredClone(original.articles.slice(0,3));source[1].title='Owner edited this existing article';source[1].updatedAt=new Date(now-20).toISOString();source[2].createdAt=new Date(now-10).toISOString();source[2].updatedAt=new Date(now-10).toISOString();
 const {store,calls,cacheFile}=primaryStore(t,{cached,source});store.refreshInBackground();await store.waitForRefresh();assert.equal(store.status().refreshSource,'sitemap-and-details');assert.equal(store.status().articles,3);assert.equal(calls.length,3);assert(calls[0].endsWith('/sitemap.xml'));assert(!calls.some(x=>x.includes('?pageNum=')));assert.equal(store.read('').data[0]._id,source[2]._id);assert.equal(store.read('/'+encodeURIComponent(source[1].permaLink)).data.title,source[1].title);assert.equal(JSON.parse(fs.readFileSync(cacheFile)).articles.length,3);
});
test('unchanged public bodies are reused by exact updatedAt, and revalidation occurs at one minute',async t=>{
 let tick=now;const {store,calls}=primaryStore(t,{clock:()=>tick});store.refreshInBackground();await store.waitForRefresh();assert.equal(calls.length,1);assert.equal(store.status().stale,false);tick+=59999;store.refreshInBackground();await store.waitForRefresh();assert.equal(calls.length,1);tick+=2;store.refreshInBackground();await store.waitForRefresh();assert.equal(calls.length,2);assert(calls.every(x=>x.endsWith('/sitemap.xml')));
});
test('complete sitemap discovery removes deleted records, while incomplete discovery never replaces a valid cache',async t=>{
 const cached=structuredClone(original.articles.slice(0,2));const good=primaryStore(t,{cached,source:[cached[1]]});good.store.refreshInBackground();await good.store.waitForRefresh();assert.equal(good.store.status().articles,1);assert.throws(()=>good.store.read('/'+encodeURIComponent(cached[0].permaLink)),e=>e.status===404);
 const bad=primaryStore(t,{fetcher:async url=>url.endsWith('/sitemap.xml')?new Response(cmsXml(cached).replace('</urlset>','')):new Response('',{status:522})});const hash=bad.store.status().sourceSha256;bad.store.refreshInBackground();await bad.store.waitForRefresh();assert.equal(bad.store.status().sourceSha256,hash);assert(bad.store.status().lastError);
});
test('sitemap parser preserves stored slash and punctuation and rejects unsafe/incomplete inventories',()=>{
 const articles=structuredClone(original.articles.slice(0,2));articles[0].permaLink='/opaque:slug,&-name';assert.equal(cmsArticleVersions(cmsXml(articles))[0].slug,articles[0].permaLink);
 for(const xml of [cmsXml([]),cmsXml([articles[0],articles[0]]),cmsXml(articles).replace('</urlset>',''),cmsXml(articles).replace('https://www.upforex.com','https://foreign.invalid'),cmsXml(articles).replace(/<lastmod>[^<]*<\/lastmod>/,''),'<!DOCTYPE x [<!ENTITY bad SYSTEM "file:///etc/passwd">]>'+cmsXml(articles)])assert.throws(()=>cmsArticleVersions(xml));
});
test('cache-missing new detail URL joins a real refresh before being incorrectly returned as 404',async t=>{
 const cached=structuredClone(original.articles.slice(0,2)),source=structuredClone(original.articles.slice(0,3));const {store,calls}=primaryStore(t,{cached,source,at:now-1000});const value=await store.readWithRefresh('/'+encodeURIComponent(source[2].permaLink));assert.equal(value.data.content,source[2].content);assert.equal(calls.length,2);await assert.rejects(store.readWithRefresh('/still-not-a-real-article'),e=>e.status===404);assert.equal(calls.length,2);
});
test('incomplete or mismatched detail data cannot publish a partial new inventory',async t=>{
 const source=structuredClone(original.articles.slice(0,3));for(const change of [a=>a.content='',a=>a.permaLink='incorrect-source-identity',a=>a.updatedAt='2000-01-01T00:00:00.000Z']){
 const detail=structuredClone(source[2]);change(detail);const {store}=primaryStore(t,{fetcher:async url=>url.endsWith('/sitemap.xml')?new Response(cmsXml(source)):url.includes('?pageNum=')?new Response('',{status:522}):Response.json({status:true,data:detail})});const old=store.status().sourceSha256;store.refreshInBackground();await store.waitForRefresh();assert.equal(store.status().sourceSha256,old);assert.equal(store.status().articles,2);assert(store.status().lastError);
 }
});
test('detail fetch concurrency is capped at three and concurrent refresh requests coalesce',async t=>{
 const cached=structuredClone(original.articles.slice(0,7)),source=structuredClone(cached);for(const a of source)a.updatedAt=new Date(now-1).toISOString();let active=0,peak=0,metadataCalls=0,detailCalls=0;
 const {store}=primaryStore(t,{cached,source,fetcher:async url=>{if(url.endsWith('/sitemap.xml')){metadataCalls++;return new Response(cmsXml(source));}assert(!url.includes('?pageNum='));active++;peak=Math.max(peak,active);detailCalls++;await new Promise(r=>setTimeout(r,10));active--;const slug=decodeURIComponent(url.split('/api/v1/blogs/web/')[1]);return Response.json({status:true,data:source.find(a=>a.permaLink===slug)});}});
 for(let n=0;n<100;n++)store.refreshInBackground();await store.waitForRefresh();assert.equal(metadataCalls,1);assert.equal(detailCalls,7);assert.equal(peak,3);assert.equal(store.status().articles,7);
});
test('cached listing stays immediate during a slow refresh and cold missing data can recover',async t=>{
 let release;const barrier=new Promise(r=>release=r);const source=structuredClone(original.articles.slice(0,2));const {store}=primaryStore(t,{source,fetcher:async url=>{assert(url.endsWith('/sitemap.xml'));await barrier;return new Response(cmsXml(source));}});store.refreshInBackground();const page=await Promise.race([store.readWithRefresh(''),new Promise((_,reject)=>setTimeout(()=>reject(Error('Cached page blocked on refresh')),100))]);assert.equal(page.data.length,2);release();await store.waitForRefresh();
 const fixture=setup(t,{articles:source});fs.unlinkSync(fixture.seed);const cold=new PublicBlogStore({seed:fixture.seed,now:()=>now,fetcher:async url=>url.endsWith('/sitemap.xml')?new Response(cmsXml(source)):Response.json({status:true,data:source.find(a=>encodeURIComponent(a.permaLink)===url.split('/api/v1/blogs/web/')[1])})});assert.equal((await cold.readWithRefresh('')).data.length,2);assert.equal(cold.status().usable,true);
});
