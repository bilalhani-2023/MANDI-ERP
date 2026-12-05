'use strict';
const fs=require('fs'),path=require('path'),https=require('https');
const work=process.argv[2];
if(process.env.GITHUB_ACTIONS!=='true')throw Error('CI only');
https.createServer({key:fs.readFileSync(path.join(work,'tls-private.pem')),cert:fs.readFileSync(path.join(work,'server.pem'))},(req,res)=>{
 const m=/^\/stable\/(index\.json|[a-f0-9]{64}\.mandiupdate)$/.exec(req.url);
 if(req.method!=='GET'||!m){res.writeHead(404);res.end();return;}
 const file=path.join(work,'publication','stable',m[1]);if(!fs.existsSync(file)){res.writeHead(404);res.end();return;}
 const size=fs.statSync(file).size;let start=0,status=200;
 const headers={'Content-Length':size,'Accept-Ranges':'bytes','Content-Type':'application/octet-stream'};
 if(req.headers.range){const r=/^bytes=(\d+)-$/.exec(req.headers.range);if(!r||Number(r[1])>=size){res.writeHead(416);res.end();return;}start=Number(r[1]);status=206;headers['Content-Range']='bytes '+start+'-'+(size-1)+'/'+size;headers['Content-Length']=size-start;}
 res.writeHead(status,headers);res.on('finish',()=>fs.appendFileSync(path.join(work,'https-requests.jsonl'),JSON.stringify({path:req.url,status,bytes:size-start})+'\n'));fs.createReadStream(file,{start}).pipe(res);
}).listen(18443,'localhost');
