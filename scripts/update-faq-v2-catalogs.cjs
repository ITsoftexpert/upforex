// Regenerate only approved FAQ dictionaries. Refresh the English SSR audit after a content change.
const fs = require('node:fs'), path = require('node:path'), crypto = require('node:crypto'), ts = require('typescript');
const u = require('./i18n-release-utils.cjs'), rich = {}, data = {};
new Function('exports', ts.transpileModule(fs.readFileSync('src/app/core/config/rich-content.ts','utf8'), { compilerOptions:{module:ts.ModuleKind.CommonJS}}).outputText)(rich);
new Function('exports', ts.transpileModule(fs.readFileSync('src/app/components/resources/faq/faq.data.ts','utf8'), { compilerOptions:{module:ts.ModuleKind.CommonJS}}).outputText)(data);
const page='/resources/faq', source='src/app/components/resources/faq/faq.data.ts', version=u.coverage().NATIVE_I18N_VERSION;
const labels=[...data.FAQ_CATEGORIES.map(c=>c.name),'Help Centre','How can we','help you?','Answers about accounts, funding, trading conditions and support, in one place.','Search e.g. withdrawal, leverage, verification','Search FAQs','FAQ categories','{0} question','{0} questions','Collapse all','Expand all','Link to this answer','No matching questions. Try another word, or','ask our team','Email us','Call us','Mon\u2013Sat, 9 AM\u20135 PM','Live chat','Chat with our team now','Ready to start trading?','Open an account in minutes, or practise first on a free demo.','Open live account','Try a free demo','Risk warning:','CFDs are complex instruments and come with a high risk of losing money rapidly due to leverage. Consider whether you understand how CFDs work and whether you can afford to take the high risk of losing your money.'];
const message=html=>rich.richContentUnits(u.parseFragment(html))[0]?.message || u.normalizeContent(html);
const entry=(english,kind='text')=>({key:u.contentKey(english),english:u.normalizeContent(english),kind,sources:[source]});
const englishEntries=[...labels.map(t=>entry(t)),...data.FAQ_ITEMS.flatMap(faq=>[entry(faq.question),entry(/<\/?[a-z]/i.test(faq.answer)?message(faq.answer):faq.answer,/<\/?[a-z]/i.test(faq.answer)?'html':'text')])].filter(e=>u.needsContentTranslation(e.english));
if(data.FAQ_ITEMS.length!==25||labels.length!==32)throw Error('Invalid FAQ input');
const languageCopies={};
for(const language of u.languages){
 const input=JSON.parse(fs.readFileSync('scripts/data/faq-v2-translations/'+language+'.json','utf8'));
 if(input.labels.length!==labels.length||input.pairs.length!==25)throw Error(language+': incomplete translation');
 const copy=Object.fromEntries(labels.map((label,index)=>[u.contentKey(label),input.labels[index]]));
 data.FAQ_ITEMS.forEach((faq,index)=>{
  copy[u.contentKey(faq.question)]=input.pairs[index][0];
  let answer=input.pairs[index][1];
  if(/<\/?[a-z]/i.test(faq.answer)){
   const anchors=u.elements(u.parseFragment(faq.answer),'a');
   for(const anchor of anchors){
    const label=u.text(anchor);
    if(!answer.includes(label))throw Error(language+': link label missing at '+faq.id);
    answer=answer.replace(label,u.serialize({nodeName:'#document-fragment',childNodes:[anchor]}));
   }
   answer=message(answer);
  }
  copy[u.contentKey(/<\/?[a-z]/i.test(faq.answer)?message(faq.answer):faq.answer)]=answer;
 });
 const problems=[];
 for(const e of englishEntries)for(const problem of u.validate(e,copy[e.key],language))problems.push({language,english:e.english,problem});
 if(problems.length){console.error(JSON.stringify(problems,null,2));process.exitCode=1;}
 languageCopies[language]=copy;
}
if(process.exitCode)process.exit(process.exitCode);
for(const file of ['tmp/native-content-inventory.json','scripts/data/release-source/native-content-inventory.json']){
 const inventory=JSON.parse(fs.readFileSync(file,'utf8'));
 for(const e of englishEntries){const existing=inventory.entries.find(item=>item.key===e.key);if(existing){if(existing.english!==e.english)throw Error('Key collision');if(!existing.sources.includes(source))existing.sources.push(source);}else inventory.entries.push(e);}
 fs.writeFileSync(file,JSON.stringify(inventory,null,2)+'\n');
}
for(const language of ['en',...u.languages]){
 const file='src/assets/i18n/native/'+version+'/'+language+'/'+u.contentKey(page)+'.json',catalog=JSON.parse(fs.readFileSync(file,'utf8'));
 catalog.__nativeSourceKeys=[...new Set([...catalog.__nativeSourceKeys,...englishEntries.map(e=>e.key)])];
 if(language!=='en')Object.assign(catalog.COPY,languageCopies[language]);
 fs.writeFileSync(file,JSON.stringify(catalog,null,2)+'\n');
}
// Refresh English SSR coverage separately; a source manifest is not render evidence.
const manifestFile='scripts/data/release-source/manifest.json',manifest=JSON.parse(fs.readFileSync(manifestFile,'utf8'));
for(const file of Object.keys(manifest.files))manifest.files[file]=crypto.createHash('sha256').update(fs.readFileSync(path.join('scripts/data/release-source',file))).digest('hex');
manifest.recordedAt=new Date().toISOString();
fs.writeFileSync(manifestFile,JSON.stringify(manifest,null,2)+'\n');
console.log(JSON.stringify({questions:25,languages:u.languages.length,sourceMessages:englishEntries.length,catalogsUpdated:11,unicodeSafe:true}));
