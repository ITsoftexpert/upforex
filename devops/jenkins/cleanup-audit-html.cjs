const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict'),crypto=require('node:crypto');
function cleanupAuditHtml(root,kind){
 assert(['seo','ssr-i18n'].includes(kind));const base='/var/lib/jenkins/workspace/Upforex-Frontend-CI/ci-runs/';root=path.resolve(root);assert(root.startsWith(base)&&/^\d+$/.test(root.slice(base.length)));assert.equal(fs.realpathSync(root),root);
 const report=JSON.parse(fs.readFileSync(path.join(root,'tmp',kind+'-verification.json')));assert(report.passed&&report.requireComplete&&report.translatedBodyCoverageChecked,'Only a complete passing audit may have temporary HTML cleaned');assert.equal(report.failures.length,0);assert.equal(report.missingCombinations.length,0);assert.equal(report.verifiedCompletedCombinations,report.declaredCompletedCombinations);
 const folders=kind==='seo'?['verified-initial-html','audited-initial-html']:['ssr-i18n-verified-initial-html','ssr-i18n-audited-initial-html'];const entries=[];
 function walk(folder){for(const item of fs.readdirSync(folder,{withFileTypes:true})){const full=path.join(folder,item.name);assert(!item.isSymbolicLink(),'Symlinked audit evidence is not a cleanup target');if(item.isDirectory())walk(full);else if(item.isFile()){assert(full.endsWith('.html'));const bytes=fs.readFileSync(full);entries.push({file:path.relative(root,full),bytes:bytes.length,sha256:crypto.createHash('sha256').update(bytes).digest('hex')});}}}
 const index=path.join(root,'tmp',kind+'-initial-html-sha256.json');for(const name of folders){const folder=path.join(root,'tmp',name);if(fs.existsSync(folder)){assert.equal(fs.realpathSync(folder),folder);walk(folder);}}
 if(!entries.length){assert(fs.existsSync(index),'Missing HTML proof and checksum index');return;}
 assert.equal(entries.length,report.publicPages+2*report.verifiedCompletedCombinations,'Every successful initial HTML response must have its checksum preserved before cleanup');
 fs.writeFileSync(index,JSON.stringify({kind,version:report.version,completeAuditPassed:true,verifiedCompletedCombinations:report.verifiedCompletedCombinations,entries},null,2)+'\n');
 for(const name of folders){const folder=path.join(root,'tmp',name);assert.equal(fs.realpathSync(folder),folder);fs.rmSync(folder,{recursive:true});}
 console.log(JSON.stringify({kind,passedAuditPreserved:true,htmlFilesHashed:entries.length,temporaryHtmlBytesReclaimed:entries.reduce((n,e)=>n+e.bytes,0),reportUntouched:true}));
}
module.exports={cleanupAuditHtml};if(require.main===module)cleanupAuditHtml(process.argv[2],process.argv[3]);
