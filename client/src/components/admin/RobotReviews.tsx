import { useEffect, useState } from "react";
import { businessCase, missingWork, workLabels } from "@/lib/managedContract";
import { outcomeText, type ReviewItem } from "@/lib/firstRobot";
import { useStaffRecords } from "./useStaffRecords";

const status={transferred:"In Office",test:"Internal test",notified:"Alert sent",review:"Review",watch:"Saved for later",paused:"Check delivery"};
const dollars=(n:number)=>n.toLocaleString("en-US",{style:"currency",currency:"USD",maximumFractionDigits:0});
function suggestion(item:ReviewItem) {
  const {request:r}=item;
  if(item.stage==="paused")return "Check the email record before considering any further contact.";
  if(item.stage==="transferred")return "Continue in Office. Check permission before contact.";
  if(item.stage==="notified")return "One-time alert completed. Wait for a separate review request.";
  if(item.stage==="test")return "Test only. No outbound actions.";
  const missing=missingWork(r.work);
  if(missing.length)return "Clarify "+missing[0]+(item.stage==="watch"?". Alert permission only.":".");
  if(!item.ready)return outcomeText[item.outcome];
  if(item.stage==="watch")return "A setup now fits. Review the evidence before sending the one-time alert.";
  const estimate=r.economics && businessCase(r.economics);
  if(estimate?.monthly==null)return "Confirm avoidable paid hours, activity and upkeep in the review.";
  return estimate.monthly<=0?"No net operating benefit. Check the baseline before quoting.":
    "Estimated monthly benefit before equipment is "+dollars(estimate.monthly)+(estimate.ceiling!==null?". Installed target up to "+dollars(estimate.ceiling):"")+".";
}

export function RobotReviews() {
  const post=useStaffRecords();
  const [items,list]=useState<ReviewItem[]>([]);
  const [busy,loading]=useState(true);
  const [notice,say]=useState("");
  const [focus,select]=useState("action");
  const [version,refresh]=useState(0);
  const [decision,review]=useState("");
  useEffect(()=>{
    let active=true;
    loading(true);
    async function read() {
      const all:ReviewItem[]=[];
      let cursor:string|undefined;
      do{
        const next:{items:ReviewItem[];cursor?:string}=await post("robot-reviews",cursor?{cursor}:{});
        if(!active)return;
        all.push(...next.items);
        cursor=next.cursor;
      }while(cursor);
      if(active)list(all.sort((a,b)=>Number(b.ready)-Number(a.ready) || a.at-b.at));
    }
    void read().catch(()=>{if(active){list([]);say("Private reviews unavailable. Try again.");}}).finally(()=>{if(active)loading(false);});
    return ()=>{active=false;};
  },[version]);
  async function act({id,revision,stage}:ReviewItem) {
    if(busy || decision!==id)return;
    loading(true);say("");
    try{
      await post("robot-decision",{id,revision,op:stage==="watch"?"notify":"transfer",reviewed:true});
      say(stage==="watch"?"Alert sent.":"Office received the private review.");
    }catch{say("Action unconfirmed. Check the refreshed record, permissions and connection before retrying.");}
    finally{review("");refresh(n=>n+1);}
  }
  const qualified=new Set(items.filter(i=>i.stage==="transferred" || i.ready && i.stage==="review").map(i=>i.business));
  const shown=items.filter(i=>focus==="all" || (focus==="action"?i.ready || i.stage==="review" || i.stage==="paused":i.stage===focus));
  return <section className="fr-desk" aria-labelledby="fr-desk-title">
    <div><h2 id="fr-desk-title">Deployment reviews</h2>
      <p>{qualified.size} qualified requesting contacts · {items.filter(i=>i.ready&&i.stage==="watch").length} newly eligible alerts · {items.filter(i=>i.stage==="transferred").length} handed off</p>
      <small>Unique verified emails with a matching review or a prior handoff among active requests. Several people can represent one business.</small></div>
    <div className="fr-commands">
      <select aria-label="Review filter" value={focus} onChange={e=>{select(e.target.value);review("");}}>
        <option value="action">Needs attention</option><option value="watch">Saved jobs</option><option value="transferred">Handed off</option><option value="all">All active</option>
      </select>
      <button type="button" disabled={busy} onClick={()=>{say("");review("");refresh(n=>n+1);}}>Recheck setups</button>
    </div>
    <p role="status">{busy?"Checking permissions and benchmarks…":notice||(!shown.length?"No matching requests.":"")}</p>
    {!busy&&shown.map(item=>{
      const {request:r,id,stage}=item,w=r.work;
      const ready=item.ready && (stage==="review" || stage==="watch");
      return <details key={id+"-"+item.revision}>
        <summary><strong>{status[stage]} · {workLabels.task[w.task??"other"]}</strong> · {new Date(item.at).toLocaleDateString()} · {suggestion(item)}</summary>
        <p>{r.task} {r.context}</p>
        <p>{w.item && workLabels.item[w.item]} · {w.feed&&workLabels.feed[w.feed]} · {w.variation.map(k=>workLabels.variation[k]).join(", ")}</p>
        <p>{w.finish.map(k=>workLabels.finish[k]).join(", ")} · {w.units??"?"} {w.unit?workLabels.unit[w.unit]:"units"} / {w.windowHours??"?"} h · {w.minimumSuccess??95}% minimum</p>
        <p>{outcomeText[item.outcome]}</p>
        <p>Reference FR-{id} · Revision {item.revision} · Equipment {r.payment}</p>
        {r.economics&&<details><summary>Shared estimates</summary><dl>{Object.entries(r.economics).map(([key,value])=><div key={key}><dt>{key.replace(/([A-Z])/g," $1")}</dt><dd>{value??"Unknown"}</dd></div>)}</dl></details>}
        {r.intent==="review"&&<p>Private reply address · {r.email}</p>}
        {ready&&<>
          <p>{stage==="review"?"Office receives the reviewed wording, requirements, source reference and permitted estimates. Email and videos stay here.":
            "One email tells this contact that a setup now fits and invites a new check. No review is opened."}</p>
          <label><input type="checkbox" checked={decision===id} onChange={e=>review(e.target.checked?id:"")}/>
            I verified the task, material, finish and measured pace. The wording contains no contact details or private site identifiers.</label>
          <button type="button" disabled={decision!==id} onClick={()=>void act(item)}>{stage==="watch"?"Send one setup alert":"Send reviewed job to Office"}</button>
        </>}
      </details>;
    })}
  </section>;
}
