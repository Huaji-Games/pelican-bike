const {spawn}=require('node:child_process');
const path=require('node:path');
const root=process.cwd();
const env={...process.env,PORT:'3168',HOST:'127.0.0.1',SMOKE_URL:'http://127.0.0.1:3168'};
const server=spawn(process.execPath,['src/backend/dist/index.js'],{cwd:root,env,windowsHide:true,stdio:['ignore','pipe','pipe']});
const timeout=setTimeout(()=>{console.error('verification timed out');server.kill();process.exitCode=1},105000);
let started=false;
server.stdout.on('data',async buf=>{if(started || !String(buf).includes('server ready'))return; started=true;
 try {
  const fs=require('node:fs/promises');const assert=require('node:assert/strict');
  for(const [route,file] of [['/','index.html'],['/lobby','lobby.html'],['/game','game.html'],['/result','result.html']]){
    const res=await fetch('http://127.0.0.1:3168'+route);
    assert.equal(res.status,200);assert.match(res.headers.get('content-type'),/text\/html/);
    assert.equal(await res.text(),await fs.readFile(path.join(root,'src/frontend/dist',file),'utf8'));
  }
  assert.equal((await fetch('http://127.0.0.1:3168/api/maps/missing')).status,404);
  console.log('STATIC_ROUTES_PASS');
  const smoke=spawn(process.execPath,['scripts/smoke.mjs'],{cwd:root,env,windowsHide:true,stdio:'inherit'});
  const code=await new Promise(r=>smoke.on('exit',r));
  if(code!==0)throw new Error('Smoke failed '+code);
  console.log('SMOKE_PASS');
 }catch(e){console.error(e);process.exitCode=1}finally{clearTimeout(timeout);server.kill()}
});
server.stderr.on('data',b=>console.error(String(b)));

