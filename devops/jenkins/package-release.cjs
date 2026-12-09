const fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto'),cp=require('node:child_process'),assert=require('node:assert/strict');
const root=process.cwd(),bundle=path.join(root,'release-bundle'),source=path.join(root,'dist/upforex_Frontend');
const commit=cp.execFileSync('git',['rev-parse','HEAD'],{encoding:'utf8'}).trim();assert(/^[a-f0-9]{40}$/.test(commit));
assert.equal(process.version,'v24.18.0');const files=[];
function walk(folder){for(const item of fs.readdirSync(folder,{withFileTypes:true})){const full=path.join(folder,item.name);assert(!item.isSymbolicLink(),'Unexpected artifact symlink');if(item.isDirectory())walk(full);else if(item.isFile()){const b=fs.readFileSync(full);files.push({path:path.relative(root,full).replace(/\\/g,'/'),bytes:b.length,sha256:crypto.createHash('sha256').update(b).digest('hex')});}}}
walk(source);assert(files.length>1000);fs.mkdirSync(bundle,{recursive:true});
const seo=JSON.parse(fs.readFileSync(path.join(root,'tmp/seo-verification.json'))),ssr=JSON.parse(fs.readFileSync(path.join(root,'tmp/ssr-i18n-verification.json')));
for(const report of [seo,ssr]){assert(report.passed&&report.requireComplete&&report.translatedBodyCoverageChecked);assert.equal(report.verifiedCompletedCombinations,report.declaredCompletedCombinations);assert.equal(report.missingCombinations.length,0);assert.equal(report.failures.length,0);}
const verifiedUrls=report=>report.results.filter(row=>row.metadataVerified&&(row.language==='en'||row.foreignNativeBodyVerified)).map(row=>'https://www.upforex.com'+row.route).sort();
const sitemapCanonicalUrls=verifiedUrls(seo);assert.deepEqual(sitemapCanonicalUrls,verifiedUrls(ssr),'Independent strict audits must agree on verified canonical routes');assert.equal(new Set(sitemapCanonicalUrls).size,sitemapCanonicalUrls.length);assert.equal(sitemapCanonicalUrls.length,seo.publicPages+seo.verifiedCompletedCombinations);assert.equal(sitemapCanonicalUrls.length,seo.results.find(row=>row.sitemapVerified)?.canonicalUrls);
const {cleanupAuditHtml}=require(path.join(process.env.UPFOREX_CI_TOOLS,'cleanup-audit-html.cjs'));for(const kind of ['seo','ssr-i18n'])cleanupAuditHtml(root,kind);
const initialHtmlEvidence={};for(const kind of ['seo','ssr-i18n']){const proof=JSON.parse(fs.readFileSync(path.join(root,'tmp',kind+'-initial-html-sha256.json')));assert(proof.completeAuditPassed&&proof.verifiedCompletedCombinations===seo.verifiedCompletedCombinations);initialHtmlEvidence[kind]=proof;}
const manifest={sourceCommit:commit,builtWithNode:'24.18.0',completeBrowserAndServer:true,initialHtmlEvidence,verificationScope:'Versioned English public CMS seed and all declared completed translations; live CMS additions are checked separately and never certified as translated.',sitemapCanonicalUrls,files};fs.writeFileSync(path.join(root,'RECOVERY_MANIFEST.json'),JSON.stringify(manifest,null,2)+'\n');
fs.writeFileSync(path.join(bundle,'source-commit.txt'),commit+'\n');
cp.execFileSync('tar',['-czf',path.join(bundle,'upforex-frontend-release.tar.gz'),'dist/upforex_Frontend','RECOVERY_MANIFEST.json'],{stdio:'inherit'});
const tools=process.env.UPFOREX_CI_TOOLS;assert(tools&&path.isAbsolute(tools));
for(const file of ['release-helper.cjs','verify-public-sitemap.cjs','deploy-release.sh'])fs.copyFileSync(path.join(tools,file),path.join(bundle,file));
fs.copyFileSync(path.join(root,'RECOVERY_MANIFEST.json'),path.join(bundle,'RECOVERY_MANIFEST.json'));
const sums=fs.readdirSync(bundle).sort().map(file=>crypto.createHash('sha256').update(fs.readFileSync(path.join(bundle,file))).digest('hex')+'  '+file).join('\n');
fs.writeFileSync(path.join(bundle,'SHA256SUMS'),sums+'\n');console.log(JSON.stringify({sourceCommit:commit,files:files.length,package:path.join(bundle,'upforex-frontend-release.tar.gz')}));
