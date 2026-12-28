import {createServer} from "node:http";
import {randomBytes} from "node:crypto";
import {mkdirSync,readFileSync,writeFileSync,existsSync,statSync,createReadStream} from "node:fs";
import {resolve,extname,sep} from "node:path";
import {createEvent} from "./event.mjs";
const dev=process.argv.includes("--dev");
const dir=resolve("data");mkdirSync(dir,{recursive:true,mode:0o700});
const secretsPath=resolve(dir,"local-secrets.json");
let local={};if(existsSync(secretsPath))local=JSON.parse(readFileSync(secretsPath,"utf8"));
if(!process.env.EVENT_SECRET||!process.env.ADMIN_TOKEN){
  local.secret??=randomBytes(32).toString("hex");local.adminToken??=randomBytes(32).toString("hex");
  writeFileSync(secretsPath,JSON.stringify(local),{mode:0o600});
}
const secret=process.env.EVENT_SECRET||local.secret,adminToken=process.env.ADMIN_TOKEN||local.adminToken;
const event=createEvent({database:resolve(dir,"event.sqlite"),secret,adminToken});
const root=resolve("dist");
if(!dev&&!existsSync(resolve(root,"index.html")))throw Error("Execute npm run build antes de npm start.");
const types={".html":"text/html; charset=utf-8",".js":"application/javascript; charset=utf-8",".css":"text/css; charset=utf-8",".svg":"image/svg+xml",".png":"image/png"};
let vite;
const server=createServer(async(req,res)=>{
  res.setHeader("Referrer-Policy","no-referrer");res.setHeader("X-Content-Type-Options","nosniff");res.setHeader("X-Frame-Options","DENY");res.setHeader("Cache-Control","no-store");
  try{
    const url=new URL(req.url,"http://localhost");
    if(url.pathname==="/api/event"){
      let body={};
      if(req.method==="POST"){
        if(!req.headers["content-type"]?.startsWith("application/json")){res.writeHead(415,{"Content-Type":"application/json"});return res.end(JSON.stringify({error:"Envie JSON."}));}
        let chunks=[],size=0;for await(const chunk of req){size+=chunk.length;if(size>8192){res.writeHead(413);return res.end();}chunks.push(chunk);}
        try{body=JSON.parse(Buffer.concat(chunks).toString());}catch{res.writeHead(400,{"Content-Type":"application/json"});return res.end(JSON.stringify({error:"JSON inválido."}));}
      }
      const result=event.respond(req.method,req.headers.authorization,body);res.writeHead(result.status,{"Content-Type":"application/json; charset=utf-8"});return res.end(JSON.stringify(result.body));
    }
    if(dev)return vite.middlewares(req,res,()=>{res.writeHead(404);res.end();});
    if(!["GET","HEAD"].includes(req.method)){res.writeHead(405);return res.end();}
    const path=resolve(root,"."+decodeURIComponent(url.pathname==="/"?"/index.html":url.pathname));
    if(!path.startsWith(root+sep)||!existsSync(path)||!statSync(path).isFile()){res.writeHead(404);return res.end();}
    res.writeHead(200,{"Content-Type":types[extname(path)]||"application/octet-stream"});if(req.method==="HEAD")return res.end();createReadStream(path).pipe(res);
  }catch(e){console.error("Request failed:",e.message);if(!res.headersSent)res.writeHead(500,{"Content-Type":"application/json"});res.end(JSON.stringify({error:"Erro interno."}));}
});
if(dev){const {createServer:createVite}=await import("vite");vite=await createVite({server:{middlewareMode:true,hmr:{server}},appType:"spa"});}
const port=Number(process.env.PORT||3000),host=process.env.HOST||"127.0.0.1";
server.listen(port,host,()=>{console.log("EventHub: http://localhost:"+port);if(host==="127.0.0.1"&&!process.env.ADMIN_TOKEN)console.log("Acesso administrativo (ambiente local): http://localhost:"+port+"/#acesso="+adminToken);});
