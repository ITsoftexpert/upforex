const assert=require('node:assert/strict');
const origin='https://www.upforex.com';
function decode(value){return value.replace(/&(?:#x([0-9a-f]+)|#([0-9]+)|([a-z]+));/gi,(all,hex,num,name)=>{if(hex||num){const n=parseInt(hex||num,hex?16:10);return n>0&&n<=0x10ffff?String.fromCodePoint(n):all;}return ({amp:'&',lt:'<',gt:'>',quot:'"',apos:"'",nbsp:' ',rsquo:'\u2019',lsquo:'\u2018',rdquo:'\u201d',ldquo:'\u201c',ndash:'\u2013',mdash:'\u2014',hellip:'\u2026',bull:'\u2022',copy:'\u00a9',reg:'\u00ae'})[name.toLowerCase()]??all;});}
function text(html){return decode(html.replace(/<script\b[^>]*>[\s\S]*?<\/script>/gi,' ').replace(/<style\b[^>]*>[\s\S]*?<\/style>/gi,' ').replace(/<[^>]*>/g,' ')).replace(/\s+/g,' ').trim();}
function attr(tag,name){return decode(new RegExp('\\b'+name+'\\s*=\\s*(?:"([^"]*)"|\x27([^\x27]*)\x27)','i').exec(tag)?.slice(1).find(x=>x!==undefined)||'');}
// Compare the article body itself; titles, descriptions and footers are not body proof.
function divInner(html,className){
 const tags=/<\/?div\b(?:"[^"]*"|'[^']*'|[^'">])*>/gi;
 let match;
 while((match=tags.exec(html))){
  if(/^<\//.test(match[0])||!attr(match[0],'class').split(/\s+/).includes(className))continue;
  const start=tags.lastIndex;let depth=1,nested;
  while((nested=tags.exec(html))){
   if(/^<\//.test(nested[0]))depth--;else if(!/\/\s*>$/.test(nested[0]))depth++;
   if(depth===0)return html.slice(start,nested.index);
  }
  return '';
 }
 return '';
}

async function verifyPublicSitemap(base,expected,request=fetch){
 assert(Array.isArray(expected)&&expected.length&&new Set(expected).size===expected.length,'Unique expected canonical URL inventory required');
 const get=route=>request(base+route,{redirect:'manual',signal:AbortSignal.timeout(20000),headers:{'User-Agent':'Upforex-Jenkins-Release-Check/1.0'}});
 const response=await get('/sitemap.xml');assert.equal(response.status,200,'Public sitemap HTTP');assert.match(response.headers.get('content-type')||'',/^application\/xml\b/);
 const xml=await response.text();assert.match(xml,/<urlset\b[^>]*xmlns="http:\/\/www.sitemaps.org\/schemas\/sitemap\/0.9"/);assert(!/<!DOCTYPE|<!ENTITY/i.test(xml));
 const locations=[...xml.matchAll(/<loc\b[^>]*>([^<]+)<\/loc\s*>/gi)].map(m=>decode(m[1].trim()));
 assert.equal(new Set(locations).size,locations.length,'Duplicate public sitemap URLs');const actual=new Set(locations),approved=new Set(expected);
 for(const url of expected)assert(actual.has(url),'Missing approved sitemap canonical URL: '+url);
 const additions=locations.filter(url=>!approved.has(url)),newEnglishCmsPages=[];
 for(const url of additions){
  const target=new URL(url);assert.equal(target.origin,origin,'Unapproved sitemap origin');assert(!target.search&&!target.hash&&/^\/blogs\/[^/?#]+$/.test(target.pathname),'Only actual new English CMS articles may extend the versioned sitemap');assert.equal(target.href,url,'Normalized new CMS URL required');
  let proof,lastError;
  for(let attempt=0;attempt<3;attempt++)try{
   const [page,source]=await Promise.all([get(target.pathname),get('/api/public/blogs/'+target.pathname.slice('/blogs/'.length))]);assert.equal(page.status,200,'New English CMS page HTTP');assert.equal(source.status,200,'New article must exist in the real frontend CMS gateway');
   const data=await source.json();assert.equal(data.status,true);const article=data.data;assert(article&&/^[a-f0-9]{24}$/i.test(article._id)&&article.permaLink===decodeURIComponent(target.pathname.slice('/blogs/'.length)),'Real CMS article identity required');
   const html=await page.text();assert.equal(attr(html.match(/<html\b[^>]*>/i)?.[0]||'','lang'),'en','New CMS page English language');
   const links=[...html.matchAll(/<link\b[^>]*>/gi)].map(m=>m[0]),canonical=links.filter(t=>attr(t,'rel')==='canonical');assert.equal(canonical.length,1);assert.equal(attr(canonical[0],'href'),url,'New CMS self canonical');
   assert(!links.some(t=>attr(t,'hreflang')),'Untranslated new CMS page must not advertise completed language alternates');
   assert(![...html.matchAll(/<meta\b[^>]*>/gi)].some(m=>['robots','googlebot'].includes(attr(m[0],'name').toLowerCase())&&/\bnoindex\b/i.test(attr(m[0],'content'))),'New CMS sitemap article must be indexable');
   assert.equal(text(html.match(/<h1\b[^>]*>([\s\S]*?)<\/h1>/i)?.[1]||''),text(article.title),'Real CMS title must render in initial HTML');
   const body=text(article.content||'');assert(body.length>0&&text(divInner(divInner(html,'blog-content'),'mt-4')).includes(body),'Full real English CMS content must render in initial HTML: '+target.pathname);
   proof={url,initialEnglishBodyVerified:true,sourceBodyCharacters:body.length,selfCanonical:true,translatedCompletionClaimed:false,pendingTranslationLanguages:10};break;
  }catch(error){lastError=error;if(attempt<2)await new Promise(r=>setTimeout(r,1000));}
  if(!proof)throw lastError;newEnglishCmsPages.push(proof);
 }
 return {passed:true,approvedCanonicalUrls:expected.length,actualCanonicalUrls:locations.length,newEnglishCmsPages};
}
module.exports={verifyPublicSitemap};
