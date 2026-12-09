const fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto'),assert=require('node:assert/strict');
const hash=buffer=>crypto.createHash('sha256').update(buffer).digest('hex');
function restoreApprovedSnapshot(file,expected){
 assert(/^[a-f0-9]{64}$/.test(expected),'Approved snapshot SHA256 is required');const original=fs.readFileSync(file);if(hash(original)===expected)return {alreadyApproved:true,sha256:expected,byteChanges:false};
 const lf=original.toString('utf8').replace(/\r\n/g,'\n');const candidates=[Buffer.from(lf,'utf8'),Buffer.from(lf.replace(/\n/g,'\r\n'),'utf8')];const approved=candidates.find(bytes=>hash(bytes)===expected);
 assert(approved,'CSV differs from the approved snapshot beyond checkout line endings; refusing to change it');fs.writeFileSync(file,approved);assert.equal(hash(fs.readFileSync(file)),expected);return {alreadyApproved:false,sha256:expected,onlyLineEndingsChanged:true};
}
module.exports={restoreApprovedSnapshot};
if(require.main===module){const root=process.cwd(),metadata=JSON.parse(fs.readFileSync(path.join(root,'scripts/data/seo-metadata.json'),'utf8'));assert.equal(metadata.source.snapshot,'scripts/data/seo-metadata-sheet.csv');console.log(JSON.stringify(restoreApprovedSnapshot(path.join(root,metadata.source.snapshot),metadata.source.sha256)));}
