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
