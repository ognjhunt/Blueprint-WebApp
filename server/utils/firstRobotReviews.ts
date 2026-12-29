import { randomBytes, timingSafeEqual } from "node:crypto";
import { dbAdmin } from "../../client/src/lib/firebaseAdmin";
import { FIRST_ROBOT_VERSION, type FirstRequest, type ReviewItem } from "../../client/src/lib/firstRobot";
import { contractVersion, type Referral } from "../../client/src/lib/managedContract";
import { appOrigin } from "./appOrigin";
import { dailyCapSubjectKey } from "./dailyCapSubjectKey";
import { appendCommercialEmailFooter, commercialUnsubscribeUrl, isEmailSuppressed } from "./email-suppression";
import { sendEmail } from "./email";
import { CUSTOMER_JOB_EMAIL_IDENTITY, renderBrandedEmailHtml } from "./emailLayout";
import { decryptBoundFieldValue, encryptBoundFieldValue } from "./field-encryption";
import { checkSetups, handoff, withdrawReferral } from "./managedOffice";
import { newPosterEmailCode, POSTER_EMAIL_CODE_MAX_WRONG } from "./posterEmailCode";
import { posterEmailCodeHash } from "./sitePoster";
import { digest } from "./taskUpdateChanges";
import { firstRequest } from "./taskUpdateInput";
import { demoUpdatesEnabled, productionUpdatesEnabled, taskMailPaused } from "./taskUpdateRuntime";
import { mailBudget } from "./taskUpdates";

const YEAR=365*86400_000, TEN_MINUTES=600_000;
const codes="privateRobotReviewCodes", reviews="privateRobotReviews", testMail="privateTaskUpdateTestMail";
const db=()=>{if(!dbAdmin)throw new Error("Private storage unavailable");return dbAdmin;};
const identifier=(r:FirstRequest)=>dailyCapSubjectKey("first_robot",JSON.stringify([r.email,r.task.toLowerCase().replace(/\s+/g," ").replace(/[.!?]+$/,"").trim()]));
const equal=(a:string,b:string)=>a.length===b.length && timingSafeEqual(Buffer.from(a),Buffer.from(b));
type Row={
  version:string; sealed:Awaited<ReturnType<typeof encryptBoundFieldValue>>; business:string; confirmedAt:number;
  revision:number; nonce:string; test:boolean; approval?:{by:string;at:number}; transferred?:string;
  notice?:{state:"sending"|"sent";at:number;by:string}; expires_at:Date;
};
type Code={at:number;tries:number;proof:string;nonce:string;test:boolean};
const active=(row?:Row):row is Row=>!!row && row.version===FIRST_ROBOT_VERSION && Date.now()<row.confirmedAt+YEAR;
const proof=(r:FirstRequest,code:string,nonce:string)=>posterEmailCodeHash("first-"+nonce, digest(r),code);
const stopCode=(id:string,nonce:string)=>id+"."+posterEmailCodeHash("first-stop",id,nonce);
const stopLine=(id:string,nonce:string)=>"Delete this request at "+appOrigin()+"/post#stop-updates with this stop code:\n"+stopCode(id,nonce);
const open=async (id:string,row:Row):Promise<FirstRequest>=>firstRequest.parse(JSON.parse(await decryptBoundFieldValue(row.sealed,reviews+"/"+id)));
const fresh=()=>randomBytes(24).toString("hex");

async function mail(id:string,email:string,subject:string,text:string,key:string,allowed:()=>Promise<boolean>) {
  const message=appendCommercialEmailFooter({email,scope:"optional_updates",text});
  const canSend=async()=>!taskMailPaused() && !await isEmailSuppressed(email,"optional_updates") && await allowed();
  if(!await canSend())return false;
  if(demoUpdatesEnabled()){
    await db().collection(testMail).doc(id).set({to:email,subject,text:message,expires_at:new Date(Date.now()+TEN_MINUTES)});
    return true;
  }
  if(!productionUpdatesEnabled())return false;
  const sent=await sendEmail({to:email,subject,text:message,...CUSTOMER_JOB_EMAIL_IDENTITY,
    html:renderBrandedEmailHtml({subject,text:message,unsubscribeUrl:commercialUnsubscribeUrl(message)}),
    privateRecipient:async()=>productionUpdatesEnabled() && await canSend(), idempotencyKey:"robot-"+key});
  return !!sent.sent;
}

// No submitted details persist before inbox confirmation. The keyed proof binds
// the exact request, including calculator consent, to this one-time code.
export async function askForCode(r:FirstRequest,ip:string,test:boolean) {
  if(taskMailPaused())throw new Error("Private mail paused");
  if(!(await mailBudget(r.email,ip)).allowed || await isEmailSuppressed(r.email,"optional_updates"))return;
  const id=identifier(r),code=newPosterEmailCode(),store=db();
  const ref=store.collection(codes).doc(id);
  const nonce=await store.runTransaction(async tx=>{
    const prior=(await tx.get(ref)).data() as Code|undefined;
    const saved=(await tx.get(store.collection(reviews).doc(id))).data() as Row|undefined;
    const at=Date.now();
    if(prior && at-prior.at<60_000 || (active(saved) && saved.test!==test))return;
    const nonce=active(saved)?saved.nonce:fresh();
    tx.set(ref,{proof:proof(r,code,nonce),at,tries:0,nonce,test,expires_at:new Date(at+TEN_MINUTES)});
    return nonce;
  });
  if(!nonce)return;
  const type=r.intent==="watch"?"setup alert":"deployment review";
  const hash=proof(r,code,nonce);
  await mail(id,r.email,"Confirm your Fullshift "+type,
    "Enter "+code+" where you requested a "+type+". This code expires in ten minutes. If you didn’t ask, ignore it. No order has been placed.\n\n"+stopLine(id,nonce),
    hash,async()=>(await ref.get()).data()?.proof===hash);
}

export async function confirmReview(r:FirstRequest,code:string,test:boolean) {
  const id=identifier(r),store=db(),ref=store.collection(reviews).doc(id),challenge=store.collection(codes).doc(id);
  const result=await store.runTransaction(async tx=>{
    const pending=(await tx.get(challenge)).data() as Code|undefined;
    const prior=(await tx.get(ref)).data() as Row|undefined;
    const now=Date.now();
    if(!pending || now>=pending.at+TEN_MINUTES || pending.tries>=POSTER_EMAIL_CODE_MAX_WRONG
      || await isEmailSuppressed(r.email,"optional_updates",tx))return;
    if(!equal(proof(r,code,pending.nonce),pending.proof)){
      tx.update(challenge,{tries:pending.tries+1});
      return;
    }
    if(active(prior) && (prior.nonce!==pending.nonce || prior.test!==(pending.test||test)))return;
    const sealed=await encryptBoundFieldValue(JSON.stringify(r),reviews+"/"+id);
    const revision=Math.max(now,(prior?.revision??0)+1);
    const row:Row={version:r.consent,sealed,nonce:pending.nonce,business:dailyCapSubjectKey("robot_site",r.email),
      revision,confirmedAt:now,test:test||pending.test,expires_at:new Date(now+YEAR)};
    tx.delete(challenge);
    tx.set(ref,row);
    return {id,revision,previous:prior?.approval?prior.revision:undefined};
  });
  if(result?.previous)await withdrawReferral("FR-"+id,result.previous).catch(()=>undefined);
  return !!result;
}

export async function manageReview(token:string,remove=false) {
  const id=token.split(".")[0],store=db(),ref=store.collection(reviews).doc(id);
  const result=await store.runTransaction(async tx=>{
    const row=(await tx.get(ref)).data() as Row|undefined;
    if(!row || !equal(stopCode(id,row.nonce),token))return;
    if(remove){
      tx.delete(ref);
      tx.delete(store.collection(codes).doc(id));
      if(demoUpdatesEnabled())tx.delete(store.collection(testMail).doc(id));
    }
    return {revision:row.revision,approved:!!row.approval,until:row.confirmedAt+YEAR};
  });
  if(!result)return;
  if(remove && result.approved)await withdrawReferral("FR-"+id,result.revision).catch(()=>undefined);
  // Never reveal the job, email, or calculator with a stop code.
  return {waitlisted:true,managed:true,verified:false,until:result.until};
}

async function current(id:string,revision:number) {
  const row=(await db().collection(reviews).doc(id).get()).data() as Row|undefined;
  if(!active(row) || row.revision!==revision)return;
  const request=await open(id,row);
  if(await isEmailSuppressed(request.email,"optional_updates"))return;
  return {row,request};
}

export async function allowedReview(id:string,revision:number) {
  const data=await current(id,revision);
  return !!data && data.request.intent==="review" && !data.row.test && !!data.row.approval && productionUpdatesEnabled();
}

export async function reviewQueue(cursor?:string) {
  const query=db().collection(reviews).orderBy("__name__").limit(51);
  const docs=(await (cursor?query.startAfter(cursor):query).get()).docs;
  const raw=await Promise.all(docs.slice(0,50).map(async doc=>{
    const row=doc.data() as Row;
    if(!active(row))return;
    const request=await open(doc.id,row);
    if(await isEmailSuppressed(request.email,"optional_updates"))return;
    return {request,row,id:doc.id};
  }));
  const rows=raw.filter(r=>!!r);
  const checks=await checkSetups(rows.map(r=>r.request.work));
  const items=rows.map(({request,row,id},i):ReviewItem=>{
    const outcome=checks[i].reason;
    const stage=row.test?"test":row.transferred?"transferred":row.notice?.state==="sent"?"notified":
      row.notice?.state==="sending"?"paused":request.intent;
    return {id,revision:row.revision,business:row.business,at:row.confirmedAt,stage,request,outcome,
      ready:outcome==="matched" && (stage==="review" || stage==="watch")};
  });
  return {items,...(docs.length>50?{cursor:docs[49].id}:{})};
}

function packet(request:FirstRequest,id:string,row:Row):Referral {
  const facts=request.requirements;
  const requirements=facts?[...new Set([...(facts.acceptance??[]),...facts.constraints,...(facts.presentation??[]),
    ...(facts.items??[]),...facts.steps,...facts.exceptions,...facts.quantities,...(facts.retained?[facts.retained]:[])])]:[];
  return {version:contractVersion,reference:"FR-"+id,revision:row.revision,confirmedAt:row.confirmedAt,
    approvedAt:row.approval!.at,approvedBy:row.approval!.by,task:[request.task,request.context].filter(Boolean).join(" "),
    requirements,work:request.work,payment:request.payment,...(request.shareNumbers?{economics:request.economics}:{})};
}

export async function actOnReview(id:string,revision:number,op:"transfer"|"notify",uid:string) {
  const data=await current(id,revision);
  if(!data || data.row.test || !productionUpdatesEnabled())return false;
  const {request}=data;
  if((op==="transfer")!==(request.intent==="review") || (await checkSetups([request.work]))[0].reason!=="matched")return false;
  const store=db(),ref=store.collection(reviews).doc(id);
  const reviewed=await store.runTransaction(async tx=>{
    const row=(await tx.get(ref)).data() as Row|undefined;
    if(!active(row)||row.revision!==revision||row.test||row.transferred || row.notice || await isEmailSuppressed(request.email,"optional_updates",tx))return;
    const approval={by:digest(uid),at:Date.now()};
    const next=op==="notify"?{...row,notice:{...approval,state:"sending" as const}}:{...row,approval:row.approval??approval};
    tx.set(ref,next);
    return next;
  });
  if(!reviewed)return false;
  let caseId:string|undefined;
  if(op==="transfer"){
    const result=await handoff(packet(request,id,reviewed));
    caseId=result.caseId;
  }else{
    const sent=await mail(id,request.email,"A setup now fits your Fullshift job",
      "A reviewed robot setup now covers the work and pace you saved. Check your task again to see the evidence and decide whether to request a review.\n\n"+appOrigin()+"/post\n\n"+stopLine(id,reviewed.nonce),
      digest(["covered",id,revision]),async()=>{
        const latest=await current(id,revision);
        return latest?.row.notice?.state==="sending" && (await checkSetups([request.work]))[0].reason==="matched";
      });
    if(!sent)return false; // uncertain delivery stays on hold instead of sending twice
  }
  return store.runTransaction(async tx=>{
    const row=(await tx.get(ref)).data() as Row|undefined;
    if(!active(row)||row.revision!==revision)return false;
    tx.update(ref,caseId?{transferred:caseId}:{notice:{...reviewed.notice,state:"sent"}});
    return true;
  });
}
