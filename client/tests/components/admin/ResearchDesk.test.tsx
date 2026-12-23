import {render,screen,fireEvent} from "@testing-library/react";
import {it,expect,vi} from "vitest";
import {ResearchDesk} from "@/components/admin/ResearchDesk";

it("only loads on demand and keeps disabled drafts preview-only",async()=>{
  const desk={signals:[],metrics:{},issue:[],groups:[],delivery:"off",failures:[],
    drafts:[{label:"Pack orders",id:"one",reason:"Test run",choice:{channel:"progress",finding:"id"}}]};
  const call=vi.fn(async (action:string)=>new Response(JSON.stringify(action==="research"?desk:
    {subject:"A new result",text:"Look at the demonstration",preview:"key"})));
  render(<ResearchDesk call={call} />);
  expect(call).not.toHaveBeenCalled();
  fireEvent.click(screen.getByText("Open research"));
  fireEvent.click(await screen.findByText("Drafts"));
  fireEvent.click(screen.getByText("Pack orders"));
  expect(await screen.findByText("A new result")).toBeVisible();
  expect(call).toHaveBeenLastCalledWith("research-preview",{id:"one",choice:desk.drafts[0].choice});
  expect(screen.queryByText(/approve and send/i)).toBeNull();
});

it("accepts fenced JSON, preserves rejected input and never sends or approves on import",async()=>{
  const desk={signals:[],metrics:{},issue:[],groups:[],delivery:"live",failures:[],drafts:[]};
  const row={company:"Example Robotics",kind:"packing_kitting",summary:"A mixed carton.",published:"2026-12-10",url:"https://demo.fixture.org/"};
  let failed=true;
  const call=vi.fn(async(action:string)=>action==="research"?new Response(JSON.stringify(desk)):
    failed?new Response(JSON.stringify({error:"invalid",row:1,field:"url"}),{status:400}):
      new Response(JSON.stringify({added:1,duplicates:0})));
  render(<ResearchDesk call={call} />);
  fireEvent.click(screen.getByText("Open research"));
  fireEvent.click(await screen.findByText("Add research"));
  fireEvent.click(screen.getByText("Paste JSON"));
  fireEvent.change(screen.getByLabelText("Research by"),{target:{value:"Claude Code"}});
  const input=screen.getByLabelText("Findings in JSON");
  const save=screen.getByText("Save for review");
  fireEvent.change(input,{target:{value:"not json"}});
  expect(save).toBeDisabled();
  const text="```json\n"+JSON.stringify([row])+"\n```";
  fireEvent.change(input,{target:{value:text}});
  fireEvent.click(save);
  expect(await screen.findByText(/Row 1. Use a direct/)).toBeVisible();
  expect(input).toHaveValue(text);
  failed=false;
  fireEvent.click(save);
  expect(await screen.findByText(/1 added for review/)).toBeVisible();
  expect(call).toHaveBeenCalledWith("research-import",{origin:"Claude Code",rows:[row]});
  expect(call.mock.calls.map(c=>c[0])).toEqual(["research","research-import","research-import","research"]);
});
