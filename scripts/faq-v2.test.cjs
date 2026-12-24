const assert=require('node:assert/strict'),test=require('node:test'),fs=require('node:fs'),ts=require('typescript'),u=require('./i18n-release-utils.cjs');
const data={},rich={};for(const [file,target]of [['src/app/components/resources/faq/faq.data.ts',data],['src/app/core/config/rich-content.ts',rich]])new Function('exports',ts.transpileModule(fs.readFileSync(file,'utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS}}).outputText)(target);
const version=u.coverage().NATIVE_I18N_VERSION,inventory=new Map(u.read('tmp/native-content-inventory.json',{entries:[]}).entries.map(e=>[e.key,e]));
test('approved FAQ has 25 unique questions across seven complete categories',()=>{
 assert.equal(data.FAQ_ITEMS.length,25);assert.equal(new Set(data.FAQ_ITEMS.map(f=>f.id)).size,25);
 assert.equal(data.FAQ_CATEGORIES.length,7);assert.deepEqual(data.FAQ_CATEGORIES.map(c=>data.FAQ_ITEMS.filter(f=>f.category===c.id).length),[5,3,4,4,3,2,4]);
});
for(const language of u.languages)test(language+': every approved question/answer has a structurally valid translation with unchanged figures, emails and links',()=>{
 const catalog=JSON.parse(fs.readFileSync('src/assets/i18n/native/'+version+'/'+language+'/'+u.contentKey('/resources/faq')+'.json','utf8'));
 const input=JSON.parse(fs.readFileSync('scripts/data/faq-v2-translations/'+language+'.json','utf8'));
 assert.equal(input.labels.length,32);assert.equal(input.pairs.length,25);
 for(const faq of data.FAQ_ITEMS)for(const source of [faq.question,/<\/?[a-z]/i.test(faq.answer)?rich.richContentUnits(u.parseFragment(faq.answer))[0].message:faq.answer]){
  const key=u.contentKey(source);assert(catalog.__nativeSourceKeys.includes(key));assert(inventory.has(key));
  assert.deepEqual(u.validate(inventory.get(key),catalog.COPY[key],language),[],faq.id);
  assert(!/\?{2,}|\ufffd/.test(catalog.COPY[key]));
 }
});
