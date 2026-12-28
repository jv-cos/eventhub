import {createHmac, randomInt, timingSafeEqual} from "node:crypto";
import {DatabaseSync} from "node:sqlite";
import {readFileSync} from "node:fs";
import {names,easy,hard,categories,questions,truthCards,dareCards} from "./content.mjs";

const validInt=(x,min,max)=>Number.isInteger(x)&&x>=min&&x<=max;
const secureEqual=(a,b)=>{const x=Buffer.from(a),y=Buffer.from(b);return x.length===y.length&&timingSafeEqual(x,y);};
export function createEvent({database=":memory:",secret,adminToken}) {
  if(typeof secret!=="string"||typeof adminToken!=="string"||secret.length<32||adminToken.length<32||secret===adminToken)throw Error("Configure dois segredos distintos com pelo menos 32 caracteres.");
  const db=new DatabaseSync(database);
  db.exec(readFileSync(new URL("./schema.sql",import.meta.url),"utf8"));
  const hash=t=>createHmac("sha256",secret).update(t).digest("hex");
  const tokens=names.map((_,i)=>hash("invite:"+i));
  const shuffled=(list,key)=>list.map((m,i)=>({m,h:hash(key+":"+i)})).sort((a,b)=>a.h.localeCompare(b.h)).map(x=>x.m);
  const e=shuffled(easy,"easy"),h=shuffled(hard,"hard"),missions=names.map((_,i)=>[e[i],h[i]]);
  const all=(sql,...args)=>db.prepare(sql).all(...args),get=(sql,...args)=>db.prepare(sql).get(...args),run=(sql,...args)=>db.prepare(sql).run(...args);
  const flag=k=>get("SELECT value FROM settings WHERE key=?",k)?.value==="1";
  const setFlag=k=>run("INSERT INTO settings(key,value) VALUES(?,'1') ON CONFLICT(key) DO UPDATE SET value='1'",k);
  const identity=header=>{const t=header?.startsWith("Bearer ")?header.slice(7):"";if(secureEqual(t,adminToken))return {admin:true,p:-1};const p=tokens.findIndex(x=>secureEqual(t,x));return {admin:false,p};};
  const fail=(status,error)=>({status,body:{error}}),ok=body=>({status:200,body});
  function state(admin,p){
    const revealed=flag("missions"),awardsClosed=flag("awards");
    const votes=all("SELECT person,category,nominee FROM votes"),done=all("SELECT person,slot FROM completions");
    const data={admin,person:p,name:admin?"Organização":names[p],names,categories,revealed,awardsClosed,scores:all("SELECT person,cm FROM scores ORDER BY cm,person"),questionCount:questions.length};
    if(admin){
      data.invites=tokens.map((token,i)=>({name:names[i],token}));
      data.voteCount=names.map((_,i)=>votes.filter(v=>v.person===i).length);
      data.doneCount=done.length;data.drawCount=get("SELECT COUNT(*) AS count FROM draws").count;
    }else{
      data.missions=missions[p].map((text,slot)=>({text,done:done.some(d=>d.person===p&&d.slot===slot),points:slot+1}));
      data.myVotes=Object.fromEntries(votes.filter(v=>v.person===p).map(v=>[v.category,v.nominee]));
      const last=get("SELECT q FROM draws WHERE person=? ORDER BY created DESC,q DESC LIMIT 1",p);
      data.lastQuestion=last?questions[last.q]:null;
      data.lastCoin=last?get("SELECT value FROM settings WHERE key=?","coin_"+last.q)?.value??"":"";
    }
    if(revealed)data.missionResults=names.map((name,i)=>({name,points:done.filter(x=>x.person===i).reduce((s,x)=>s+x.slot+1,0),missions:missions[i].map((text,slot)=>({text,done:done.some(x=>x.person===i&&x.slot===slot)}))})).sort((a,b)=>b.points-a.points);
    if(awardsClosed)data.awardResults=categories.map(([title],i)=>{
      const counts=names.map((_,j)=>votes.filter(v=>v.category===i&&v.nominee===j).length),max=Math.max(...counts);
      return {title,winners:max?names.filter((_,j)=>counts[j]===max):[],votes:max,total:counts.reduce((a,b)=>a+b,0)};
    });
    return data;
  }
  function respond(method,authorization,b={}){
    const {admin,p}=identity(authorization);
    if(!admin&&p<0)return fail(401,"Acesso inválido.");
    if(method==="GET")return ok(state(admin,p));
    if(method!=="POST")return fail(405,"Método inválido.");
    if(!b||typeof b!=="object"||Array.isArray(b))return fail(400,"Ação inválida.");
    if(b.action==="truthOrDare"){
      const mode=b.mode;if(mode!=="truth"&&mode!=="dare")return fail(400,"Escolha verdade ou desafio.");
      const cards=mode==="truth"?truthCards:dareCards,prefix="tod_"+mode+"_";
      const pool=cards.map((_,i)=>i).filter(i=>!get("SELECT 1 FROM settings WHERE key=?",prefix+i));
      if(!pool.length)return fail(409,"Acabaram as cartas desse tipo.");
      const i=pool[randomInt(pool.length)];run("INSERT INTO settings(key,value) VALUES(?,?)",prefix+i,"1");
      return ok({prompt:cards[i],mode,remaining:pool.length-1});
    }
    if(admin){
      if(b.action==="reveal")setFlag("missions");
      else if(b.action==="closeAwards")setFlag("awards");
      else if(b.action==="score"&&validInt(b.person,0,9)&&validInt(b.cm,0,10000))run("INSERT INTO scores(person,cm) VALUES(?,?) ON CONFLICT(person) DO UPDATE SET cm=excluded.cm",b.person,b.cm);
      else if(b.action==="clearScore"&&validInt(b.person,0,9))run("DELETE FROM scores WHERE person=?",b.person);
      else return fail(400,"Ação inválida.");
    }else{
      if(b.action==="complete"&&validInt(b.slot,0,1)&&typeof b.done==="boolean"){
        if(flag("missions"))return fail(409,"Missões encerradas.");
        if(b.done)run("INSERT OR IGNORE INTO completions(person,slot) VALUES(?,?)",p,b.slot);
        else run("DELETE FROM completions WHERE person=? AND slot=?",p,b.slot);
      }else if(b.action==="vote"&&validInt(b.category,0,categories.length-1)&&validInt(b.nominee,0,9)&&b.nominee!==p){
        if(flag("awards"))return fail(409,"Votação encerrada.");
        run("INSERT INTO votes(person,category,nominee) VALUES(?,?,?) ON CONFLICT(person,category) DO UPDATE SET nominee=excluded.nominee",p,b.category,b.nominee);
      }else if(b.action==="flipCoin"){
        const last=get("SELECT q FROM draws WHERE person=? ORDER BY created DESC,q DESC LIMIT 1",p);
        if(!last||questions[last.q]!==b.question)return fail(409,"Sorteie uma pergunta primeiro.");
        const result=randomInt(2)===0?"CARA — Revele a pergunta.":"COROA — Guarde o segredo.";
        run("INSERT OR IGNORE INTO settings(key,value) VALUES(?,?)","coin_"+last.q,result);
        return ok({coin:get("SELECT value FROM settings WHERE key=?","coin_"+last.q).value});
      }else if(b.action==="draw"){
        const used=new Set(all("SELECT q FROM draws").map(x=>x.q)),pool=questions.map((_,i)=>i).filter(i=>!used.has(i));
        if(!pool.length)return fail(409,"Todas as perguntas já foram sorteadas!");
        const q=pool[randomInt(pool.length)];run("INSERT INTO draws(q,person,created) VALUES(?,?,?)",q,p,Date.now());
        return ok({question:questions[q],remaining:pool.length-1});
      }else if(["reveal","closeAwards","score","clearScore"].includes(b.action))return fail(403,"Ação exclusiva da organização.");
      else return fail(400,"Ação inválida.");
    }
    return ok(state(admin,p));
  }
  return {respond,close:()=>db.close()};
}
