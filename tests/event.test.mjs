import test from "node:test";
import assert from "node:assert/strict";
import {createEvent} from "../server/event.mjs";
import {mkdtempSync,rmSync} from "node:fs";
import {tmpdir} from "node:os";
import {join} from "node:path";
const config={secret:"test-secret-"+"x".repeat(32),adminToken:"test-admin-"+"y".repeat(32)};
function setup(t,options={}){
  const api=createEvent({...config,...options});t.after(()=>api.close());
  const admin="Bearer "+config.adminToken;
  const initial=api.respond("GET",admin).body;
  const guest=i=>"Bearer "+initial.invites[i].token;
  const post=(token,action,params={})=>api.respond("POST",token,{action,...params});
  return {api,admin,guest,post};
}
test("auth rejects missing and invalid tokens",t=>{const {api}=setup(t);assert.equal(api.respond("GET").status,401);assert.equal(api.respond("GET","Bearer nope").status,401);});
test("distinct invitations and isolated guest data",t=>{const {api,admin,guest}=setup(t);const a=api.respond("GET",admin).body;assert.equal(new Set(a.invites.map(x=>x.token)).size,10);const g=api.respond("GET",guest(0)).body;assert.equal(g.person,0);assert.equal(g.missions.length,2);assert.equal(g.invites,undefined);assert.equal(g.voteCount,undefined);assert.equal(g.missionResults,undefined);});
test("guest cannot close voting or change scores",t=>{const {guest,post}=setup(t);assert.equal(post(guest(0),"closeAwards").status,403);assert.equal(post(guest(0),"score",{person:0,cm:1}).status,403);});
test("one vote per category, update replaces it, no self-voting",t=>{const {api,guest,post,admin}=setup(t);assert.equal(post(guest(0),"vote",{category:0,nominee:0}).status,400);post(guest(0),"vote",{category:0,nominee:1});post(guest(0),"vote",{category:0,nominee:2});assert.equal(api.respond("GET",admin).body.voteCount[0],1);assert.deepEqual(api.respond("GET",guest(0)).body.myVotes,{0:2});assert.deepEqual(api.respond("GET",guest(1)).body.myVotes,{});});
test("no results before closure; ties are preserved; votes lock",t=>{const {api,guest,post,admin}=setup(t);post(guest(0),"vote",{category:0,nominee:1});post(guest(1),"vote",{category:0,nominee:2});assert.equal(api.respond("GET",guest(0)).body.awardResults,undefined);post(admin,"closeAwards");const r=api.respond("GET",guest(0)).body.awardResults[0];assert.deepEqual(r.winners,["Participante 02","Participante 03"]);assert.equal(r.total,2);assert.equal(post(guest(0),"vote",{category:0,nominee:3}).status,409);});
test("mission completion is idempotent and locked after reveal",t=>{const {api,guest,admin,post}=setup(t);post(guest(0),"complete",{slot:1,done:true});post(guest(0),"complete",{slot:1,done:true});assert.equal(api.respond("GET",admin).body.doneCount,1);post(admin,"reveal");assert.equal(api.respond("GET",guest(1)).body.missionResults[0].points,2);assert.equal(post(guest(0),"complete",{slot:1,done:false}).status,409);});
test("questions do not repeat across guests and coin result is stable",t=>{const {post,guest}=setup(t);const a=post(guest(0),"draw").body,b=post(guest(1),"draw").body;assert.notEqual(a.question,b.question);assert.equal(post(guest(1),"flipCoin",{question:a.question}).status,409);const x=post(guest(0),"flipCoin",{question:a.question}).body.coin;assert.equal(post(guest(0),"flipCoin",{question:a.question}).body.coin,x);});
test("deck exhaustion is explicit and cards do not repeat",t=>{const {post,guest}=setup(t);const seen=new Set();for(let i=0;i<10;i++){const r=post(guest(i),"truthOrDare",{mode:"truth"});assert.equal(r.status,200);seen.add(r.body.prompt);}assert.equal(seen.size,10);assert.equal(post(guest(0),"truthOrDare",{mode:"truth"}).status,409);});
test("scores sort by distance and reject invalid input",t=>{const {post,admin}=setup(t);assert.equal(post(admin,"score",{person:0,cm:-2}).status,400);post(admin,"score",{person:0,cm:12});const s=post(admin,"score",{person:1,cm:4}).body.scores;assert.deepEqual(s.map(x=>x.person),[1,0]);});
test("SQLite persists across restarts",t=>{const dir=mkdtempSync(join(tmpdir(),"eventhub-"));t.after(()=>rmSync(dir,{recursive:true,force:true}));const database=join(dir,"test.sqlite");const a=createEvent({...config,database});const admin="Bearer "+config.adminToken;const token="Bearer "+a.respond("GET",admin).body.invites[0].token;a.respond("POST",token,{action:"vote",category:0,nominee:1});a.close();const b=createEvent({...config,database});assert.deepEqual(b.respond("GET",token).body.myVotes,{0:1});b.close();});
