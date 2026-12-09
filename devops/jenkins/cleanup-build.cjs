const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
const full=path.resolve(process.argv[2]),base='/var/lib/jenkins/workspace/Upforex-Frontend-CI/ci-runs/';
assert(full.startsWith(base)&&/^\d+$/.test(full.slice(base.length)),'Refusing cleanup outside this job numbered CI folder');
assert(!(process.argv.includes('--angular-only')&&process.argv.includes('--all')),'Conflicting cleanup modes');
const disposable=process.argv.includes('--angular-only')?['.angular/cache']:['node_modules','.angular/cache'];
if(fs.existsSync(full)){assert.equal(fs.realpathSync(full),full,'Refusing symlinked cleanup target');for(const name of disposable)fs.rmSync(path.join(full,name),{recursive:true,force:true});}
if(process.argv.includes('--all')&&fs.existsSync(full))fs.rmSync(full,{recursive:true,force:true});
console.log('Only the validated isolated build folder was cleaned.');
