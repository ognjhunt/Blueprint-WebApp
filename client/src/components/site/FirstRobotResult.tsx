import { useEffect, useRef, useState, type ReactNode } from "react";
import { withAppCheckHeader } from "@/lib/appCheck";
import { withCsrfHeader } from "@/lib/csrf";
import { checkEmail } from "@/lib/emailAddress";
import { firstNumbers, firstReading, outside, outcomeText, FIRST_ROBOT_VERSION, REVIEW_AGREEMENT, WATCH_AGREEMENT, SHARE_NUMBERS, type FirstRequest } from "@/lib/firstRobot";
import type { JobAdvice } from "@/lib/jobAdvice";
import { missingWork, workLabels, type Answer, type Economics, type PublicRun, type Work } from "@/lib/managedContract";
import type { UpdateTask } from "@/lib/taskUpdates";
import { useMeasuredView } from "@/lib/useMeasuredView";
import { costError, Quantity, RobotEconomics } from "./RobotEconomics";
import "./first-robot.css";

async function post(path:"check"|"clip"|"code"|"confirm",body:object,signal?:AbortSignal) {
  const headers=await withAppCheckHeader(await withCsrfHeader({"Content-Type":"application/json"},{refresh:true}));
  return fetch("/api/task-updates/robot/"+path,{
    method:"POST",headers,referrerPolicy:"no-referrer",cache:"no-store",body:JSON.stringify(body),signal,
  });
}

function Evidence({run,work}:{run:PublicRun;work:Work}) {
  const [selected,choose]=useState(0);
  const [url,setUrl]=useState("");
  const [error,fail]=useState(false);
  const [load,retry]=useState(0);
  const clip=run.clips[selected];
  useEffect(()=>{
    if(!clip)return;
    const controller=new AbortController();
    let object="";
    setUrl("");fail(false);
    void post("clip",{work,id:clip.id},controller.signal).then(async res=>{
      if(!res.ok)throw new Error();
      const blob=await res.blob();
      if(blob.type!==clip.format)throw new Error();
      if(controller.signal.aborted)return;
      object=URL.createObjectURL(blob);
      setUrl(object);
    }).catch(()=>{if(!controller.signal.aborted)fail(true);});
    return ()=>{controller.abort();if(object)URL.revokeObjectURL(object);};
  },[clip,work,load]);
  const [playGif,play]=useState(false);
  const sameArms=run.arms.length===2 && run.arms[0]===run.arms[1];
  return <section className="fr-evidence" aria-label="Benchmark evidence">
    {clip && <figure>
      {run.clips.length>1 && <div className="fr-chips">{run.clips.map((c,i)=><button key={c.id} type="button" aria-pressed={i===selected} onClick={()=>{setUrl("");play(false);choose(i);}} disabled={i===selected}>Run {i+1}</button>)}</div>}
      {error ? <p role="status">The clip is unavailable. <button className="bare-inline-link" type="button" onClick={()=>retry(n=>n+1)}>Try again</button></p>
        : !url ? <div role="status" className="fr-media">Loading the benchmark run…</div>
        : clip.format==="image/gif" ? <div>
          {playGif && <img className="fr-media" src={url} alt={clip.title} onError={()=>fail(true)}/>}
          <button type="button" className="dj-chip" onClick={()=>play(!playGif)}>{playGif?"Stop animation":"Watch a successful run"}</button>
        </div>
        : <video className="fr-media" aria-label={clip.title} controls playsInline muted preload="metadata" src={url} onError={()=>fail(true)}/>}
      <figcaption><strong>{clip.title}</strong> · <a target="_blank" rel="noreferrer" href={clip.href}>{clip.source}</a>
        <p>What to check on your job · {clip.difference}</p>
      </figcaption>
    </figure>}
    <h2>{clip?"Equipment in this run":"Equipment in the benchmark"}</h2>
    <ul>
      <li>{sameArms?"Two "+run.arms[0]+" arms":run.arms.join(" + ")}</li>
      <li>{run.gripper}</li><li>{run.cameras}</li>
    </ul>
    <details className="fr-expand">
      <summary>Why this setup qualifies</summary>
      <p>{run.successes} of {run.attempts} attempts succeeded independently. The run averaged {Math.floor(run.successes*36000/run.elapsedSeconds)/10} good {work.unit && workLabels.unit[work.unit].toLowerCase()} per hour, including misses.</p>
      <p><a href={run.href} target="_blank" rel="noreferrer">View evidence at {run.source}</a></p>
      <p>One benchmark supports this recommendation. Your own production shifts determine acceptance.</p>
    </details>
  </section>;
}

function Requirements({work:w,onChange}:{work:Work;onChange:(w:Work)=>void}) {
  const choose=(key:"task"|"item"|"feed"|"unit",label:string)=><label className="fr-field">
    <span>{label}</span>
    <select value={w[key]??""} onChange={e=>onChange({...w,[key]:e.target.value||null})}>
      <option value="">I don’t know</option>
      {Object.entries(workLabels[key]).map(([value,text])=><option key={value} value={value}>{text}</option>)}
    </select>
  </label>;
  const many=(key:"finish"|"variation",label:string)=>{
    const values:string[]=w[key];
    return <fieldset><legend>{label}</legend><div className="fr-chips">
      {Object.entries(workLabels[key]).map(([value,text])=>
        <button key={value} type="button" aria-pressed={values.includes(value)} onClick={()=>onChange({...w,
          [key]:values.includes(value)?values.filter(v=>v!==value):[...values,value]})}>{text}</button>)}
      <button type="button" aria-pressed={!values.length} onClick={()=>onChange({...w,[key]:[]})}>I don’t know</button>
    </div></fieldset>;
  };
  return <div className="fr-work">
    <div className="fr-grid">
      {choose("task","Task")}{choose("item","Items")}{choose("feed","How they arrive")}{choose("unit","What counts toward your goal?")}
    </div>
    {many("variation","What changes from one item to the next?")}
    {many("finish","What makes a good result? Select all that apply.")}
    <div className="fr-grid">
      <Quantity value={w.units} set={n=>onChange({...w,units:n})} min={1} integer label="Good units needed"/>
      <Quantity value={w.windowHours} set={n=>onChange({...w,windowHours:n})} min={0.01} max={744} label="Hours to finish" help="Include breaks and stops."/>
      <Quantity value={w.minimumSuccess} set={n=>onChange({...w,minimumSuccess:n})} min={0.01} max={100} label="Minimum success (%)" help="We screen at 95% or higher."/>
    </div>
  </div>;
}

function Request({intent,work,task,prices,payment}:{intent:FirstRequest["intent"];work:Work;task:UpdateTask;prices:Economics;payment?:string}) {
  const review=intent==="review";
  const [open,expand]=useState(false);
  const [email,address]=useState("");
  const [share,setShare]=useState(false);
  const [agree,consent]=useState(false);
  const [buy,prefer]=useState<FirstRequest["payment"]>(payment==="buy"||payment==="finance"?payment:"unknown");
  const [pending,challenge]=useState<FirstRequest>();
  const [code,setCode]=useState("");
  const [done,finish]=useState(false);
  const [busy,sending]=useState(false);
  const [message,say]=useState("");
  const request:FirstRequest={...task,work,email:email.trim(),intent,consent:FIRST_ROBOT_VERSION,firstRobot:true,
    payment:review?buy:"unknown",...(review&&share?{shareNumbers:true,economics:prices}:{})};
  const unchanged=pending && JSON.stringify(pending)===JSON.stringify(request);
  async function submit(confirm:boolean) {
    if(!agree || busy)return;
    if(!checkEmail(request.email).ok)return say("Check your email address.");
    if(share && costError(prices))return say("Check your cost inputs before sharing them.");
    if(confirm && !(unchanged && /^\d{6}$/.test(code)))return say("Enter the six digits we emailed you.");
    say("");sending(true);
    try{
      const res=await post(confirm?"confirm":"code",confirm?{request,code}:{request});
      if(!res.ok){
        say(res.status===400?(confirm?"Check the code or request a fresh one.":"Remove contact details or pay from the job text and check your answers."):"We couldn’t save that request. Please try again.");
      } else if(confirm)finish(true);
      else {challenge(request);setCode("");say("Check your inbox. If your address can receive these messages, your code is valid for ten minutes.");}
    }catch {say("Connection interrupted. Please try again.");}finally{sending(false);}
  }
  if(done)return <section className="fr-section" role="status">
    <h2>{review?"Review requested":"Job saved privately"}</h2>
    <p>{review?"Fullshift will review the work and reply about this job. No purchase or trial has been authorized.":"We’ll email you once if the evidence changes. You can decide then whether to request a review."}</p>
    <a href="/post#stop-updates">Manage with the stop code in your email</a>
  </section>;
  return <section className="fr-section">
    <h2>{review?"Want Fullshift to review your job?":"Want to know when this changes?"}</h2>
    <p>{review?"We’ll compare the measured work with your actual site and check the numbers with you.":"Save this job to hear when a setup can meet your requirements."}</p>
    {!open?<button type="button" className="dj-chip dj-chip-solid fr-action" onClick={()=>expand(true)}>{review?"Request a review":"Tell me when it’s possible"}</button>:
    <form onSubmit={e=>{e.preventDefault();void submit(!!unchanged);}} method="post" className="fr-work">
      <details className="fr-expand"><summary>What Fullshift will see</summary><p>{task.task} {task.context}</p>
        <p>Your checked task details, work target and email{share?" and the calculator inputs above":""}. The video and equipment quote stay out of this request.</p>
      </details>
      <label className="fr-field"><span>Work email</span>
        <input required autoComplete="email" type="email" value={email} onChange={e=>address(e.target.value)}/></label>
      {review && <>
        <label className="fr-field"><span>Equipment preference · optional</span>
          <select value={buy} onChange={e=>prefer(e.target.value as FirstRequest["payment"])}>
            <option value="unknown">I don’t know yet</option><option value="buy">Buy outright</option><option value="finance">Finance the equipment</option>
          </select></label>
        <label className="fr-check"><input type="checkbox" checked={share} onChange={e=>setShare(e.target.checked)}/>{SHARE_NUMBERS}</label>
      </>}
      <label className="fr-check"><input type="checkbox" required checked={agree} onChange={e=>consent(e.target.checked)}/>
        <span>My business wants its first managed AI robot. {review?REVIEW_AGREEMENT:WATCH_AGREEMENT} I agree to the <a target="_blank" rel="noreferrer" href="/terms#first-robot">terms</a> and <a target="_blank" rel="noreferrer" href="/privacy#first-robot">privacy notice</a>.</span>
      </label>
      {unchanged && <label className="fr-field"><span>Email code</span><input type="text" inputMode="numeric" autoComplete="one-time-code" required maxLength={6} value={code} onChange={e=>setCode(e.target.value)}/></label>}
      <p role="status">{message}</p>
      <button type="submit" disabled={busy||!agree} className="dj-chip dj-chip-solid fr-action">{busy?"Working…":!unchanged?"Send me a code":review?"Confirm review request":"Confirm setup alert"}</button>
      {unchanged && <button type="button" disabled={busy} className="dj-skip" onClick={()=>void submit(false)}>Send a new code</button>}
      <small>You can stop and delete this request at any time. No public listing or supplier contact.</small>
    </form>}
  </section>;
}

// The agent suggests facts. A current, server-checked configuration is the only
// way onto the positive path. Keep a previous answer off screen as soon as any
// condition changes, even before an in-flight lookup finishes.
export function FirstRobotResult({task,advice,extra,capacityBlocked=false}:{task:UpdateTask;advice?:JobAdvice;extra?:ReactNode;capacityBlocked?:boolean}) {
  const [work,edit]=useState(()=>firstReading(task.task,advice));
  const [prices,costs]=useState(()=>firstNumbers(advice));
  const [attempt,retry]=useState(0);
  const [received,set]=useState<{forWork:Work;answer:Answer}>();
  const [expanded,toggle]=useState(()=>!!missingWork(work).length);
  const declined=outside(task.task,advice);
  const error=work.units!==null && (!Number.isInteger(work.units) || work.units<1 || work.units>1e9) ||
    work.windowHours!==null && (work.windowHours<=0 || work.windowHours>744) ||
    work.minimumSuccess!==null && (work.minimumSuccess<=0 || work.minimumSuccess>100);
  const missing=missingWork(work);
  const lookup=!declined && !error && !missing.length && !capacityBlocked;
  const result=useRef<HTMLHeadingElement>(null);
  useMeasuredView(result,"result_visible",true);
  useEffect(()=>{
    if(!lookup)return;
    const c=new AbortController();
    const timer=setTimeout(()=>{
      void post("check",{work},c.signal).then(async response=>{
        if(!response.ok)throw new Error();
        const answer:Answer=await response.json();
        if(!Object.hasOwn(outcomeText,answer.reason) || (answer.reason==="matched" && !answer.run))throw new Error();
        if(!c.signal.aborted)set({forWork:work,answer});
      }).catch(()=>{if(!c.signal.aborted)set({forWork:work,answer:{reason:"offline"}});});
    },320);
    return ()=>{clearTimeout(timer);c.abort();};
  },[work,lookup,attempt]);
  const answer=lookup && received?.forWork===work ? received.answer : undefined;
  const checking=lookup&&!answer;
  const reason=answer?.reason??"missing";
  const heading=declined?"Not something we do":checking?"Checking measured runs…":reason==="offline"?"Benchmark check unavailable":reason==="matched"?"Yes, this is possible now":"Not yet";
  const pace=work.units&&work.windowHours && !error?work.units/work.windowHours:null;
  return <div className="fr-result">
    <div aria-live="polite">
      <span className="fr-kicker">First robot assessment</span>
      <h1 ref={result}>{heading}</h1>
      <p className="fr-lede">{declined?"Fullshift sets up and manages a business’s first AI robot for repetitive physical work. We don’t offer software-only upgrades, conventional automation or general consulting.":
        checking?"Comparing your requirements with complete setups tested on real robots.":error?"Check the quantities and hours below.":capacityBlocked?"The process itself limits your output. Confirm the cycle time and deadline before planning a robot.":outcomeText[reason]}</p>
      {reason==="offline" && <button type="button" className="dj-chip" onClick={()=>{set(undefined);retry(a=>a+1);}}>Check again</button>}
    </div>
    {!declined && <>
      {advice?.approach && <p>{advice.approach} {advice.limitation}</p>}
      {advice?.facts?.retained && <p>Work your team keeps · {advice.facts.retained}</p>}
      {answer?.run && <Evidence run={answer.run} work={work}/>}
      <section className="fr-section">
        <h2>What the robot needs to do</h2>
        <p className="fr-quote">{task.task} {task.context}</p>
        {pace!==null && <p><strong>{(Math.ceil(pace*100)/100).toLocaleString("en-US",{maximumFractionDigits:2})} good {work.unit?workLabels.unit[work.unit].toLowerCase():"units"} per hour</strong> on average to finish {work.units} in {work.windowHours} hours.</p>}
        {!expanded && <>
          <p>What varies · {work.variation.map(v=>workLabels.variation[v]).join(", ")}</p>
          <p>Finish · {work.finish.map(v=>workLabels.finish[v]).join(", ")}</p>
        </>}
        {extra}
        <button type="button" className="bare-inline-link" aria-expanded={expanded} aria-controls="fr-facts" onClick={()=>toggle(!expanded)}>{expanded?"Hide job details":"Check or change job details"}</button>
        <div id="fr-facts" hidden={!expanded}><Requirements work={work} onChange={edit}/></div>
        {!error && !!missing.length && <small>Still needed · {missing.join(", ")}. Leave unknowns blank if you’d like help measuring them.</small>}
      </section>
      <RobotEconomics value={prices} onChange={costs}/>
      {!checking && !error && <Request key={reason} intent={capacityBlocked || ["no_evidence","pace","quality"].includes(reason)?"watch":"review"}
        work={work} task={task} prices={prices} payment={advice?.preferences?.payment}/>}
    </>}
  </div>;
}
